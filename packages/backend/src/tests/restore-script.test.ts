import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../db/migration-files';

// packages/backend/migrations -> repo root, independent of the test runner's cwd.
const REPO_ROOT = resolve(dirname(defaultMigrationsFolder()), '..', '..');
const SCRIPT = resolve(REPO_ROOT, 'scripts/restore.sh');
const FILENAME = 'cadence-backup-2026-12-03T00-00-00-000Z.sql';
const PORT = '3999';

// Fake `docker`: the host script orchestrates, so the only interesting calls are
// stop, the in-image apply and up. The apply is recognised by restore-apply.sh;
// nothing else may reach the destructive SQL (that lives in the image now).
const FAKE_DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >> "$ARGV_LOG"
# Real docker consumes the stdin it inherits; mimic that so the script must pass
# /dev/null to the one-off calls and leave stdin for the typed confirmation.
cat >/dev/null 2>&1 || true
last=""
for arg in "$@"; do last="$arg"; done
case "$*" in
  *restore-apply.sh*)
    if [ "\${FAKE_APPLY_EXIT:-0}" != "0" ]; then
      printf 'psql: error: connection to postgres://fake:secret@db:5432/cadence failed\\n' >&2
    fi
    exit "\${FAKE_APPLY_EXIT:-0}"
    ;;
  *"stop backend"*)
    exit "\${FAKE_STOP_EXIT:-0}"
    ;;
  *"up -d --no-deps"*)
    exit "\${FAKE_UP_EXIT:-0}"
    ;;
  *.cadence-backup-probe*)
    case "$*" in
      *"test -f"*) printf 'yes\\n' ;;
      *"rm -f"*) rm -f "$BACKUP_DIR/$last" ;;
      *) : > "$BACKUP_DIR/$last" ;;
    esac
    exit 0
    ;;
esac
exit 0
`;

// The health probe is a host-side curl, so the fake docker cannot cover it.
const FAKE_CURL = `#!/bin/sh
printf '%s\\n' "$*" >> "$HEALTH_LOG"
exit "\${FAKE_HEALTH_EXIT:-0}"
`;

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  argv: string;
  health: string;
}

interface Harness {
  backupDir: string;
  run(args: string[], options?: { stdin?: string; env?: Record<string, string> }): Promise<RunResult>;
}

async function withHarness<T>(operation: (harness: Harness) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'cadence-restore-'));
  const bin = join(root, 'bin');
  const backupDir = join(root, 'backups');
  const argvLog = join(root, 'argv.log');
  const healthLog = join(root, 'health.log');
  await mkdir(bin);
  await mkdir(backupDir);
  await writeFile(join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
  await writeFile(join(bin, 'curl'), FAKE_CURL, { mode: 0o755 });

  const readIfPresent = async (path: string): Promise<string> => {
    try {
      return await readFile(path, 'utf8');
    } catch {
      return '';
    }
  };

  const run: Harness['run'] = (args, options = {}) =>
    new Promise<RunResult>((resolvePromise, reject) => {
      const child = spawn('bash', [SCRIPT, ...args], {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ''}`,
          BACKUP_DIR: backupDir,
          PORT,
          HEALTH_ATTEMPTS: '2',
          HEALTH_INTERVAL: '0',
          ARGV_LOG: argvLog,
          HEALTH_LOG: healthLog,
          ...options.env,
        },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += String(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += String(chunk);
      });
      child.once('error', reject);
      child.once('close', (code) => {
        void Promise.all([readIfPresent(argvLog), readIfPresent(healthLog)]).then(
          ([argv, health]) => resolvePromise({ code, stdout, stderr, argv, health }),
          reject,
        );
      });
      child.stdin.end(options.stdin ?? '');
    });

  try {
    return await operation({ backupDir, run });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe('scripts/restore.sh', () => {
  it('stops the backend, delegates to the in-image apply, and restarts it', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], { stdin: `${FILENAME}\n` });

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);

      // The destructive work is the image's; the host never carries the SQL.
      expect(result.argv).toContain('restore-apply.sh');
      expect(result.argv).toContain(`RESTORE_CONFIRM=${FILENAME}`);
      expect(result.argv).not.toContain('--single-transaction');
      expect(result.argv).not.toContain('ON_ERROR_STOP=1');
      expect(result.argv).not.toContain('DROP SCHEMA');
      expect(result.argv).not.toContain('pg_terminate_backend');
      expect(result.argv).not.toContain('pg_dump');
      expect(result.argv).not.toContain('COPY public[.]users');

      // WR-04: stop before the apply, restart after it, so no pool read can
      // hold a lock through DROP and a failed apply never leaves it down.
      const argvLines = result.argv.trim().split('\n');
      const stopIndex = argvLines.findIndex((l) => l.includes('stop backend'));
      const applyIndex = argvLines.findIndex((l) => l.includes('restore-apply.sh'));
      const startIndex = argvLines.findIndex((l) => l.includes('up -d --no-deps'));
      expect(stopIndex).toBeGreaterThanOrEqual(0);
      expect(applyIndex).toBeGreaterThan(stopIndex);
      expect(startIndex).toBeGreaterThan(applyIndex);

      expect(result.health.trim().split('\n')).toHaveLength(1);
      expect(result.health).toContain(`http://localhost:${PORT}/api/health`);
    });
  });

  it('exits 2 without an argument', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([]);
      expect(result.code).toBe(2);
      expect(result.argv).toBe('');
    });
  });

  it('exits 2 for a traversal or nested filename', async () => {
    await withHarness(async ({ run }) => {
      expect((await run(['../evil.sql'])).code).toBe(2);
      expect((await run(['a/b.sql'])).code).toBe(2);
    });
  });

  it('exits 5, never stops and never applies when the typed filename does not match', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], { stdin: 'not-the-name\n' });
      expect(result.code).toBe(5);
      expect(result.argv).not.toContain('stop backend');
      expect(result.argv).not.toContain('restore-apply.sh');
    });
  });

  it('exits 6 and never applies when the backend cannot be stopped', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_STOP_EXIT: '1' },
      });
      expect(result.code).toBe(6);
      expect(result.argv).not.toContain('restore-apply.sh');
    });
  });

  it('propagates the apply exit code, restarts the backend and redacts the URL', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_APPLY_EXIT: '6' },
      });
      expect(result.code).toBe(6);
      expect(result.stderr).not.toContain('postgres://');
      expect(result.stderr).toContain('[redacted-url]');
      // A rolled-back restore must not leave the instance down (WR-04).
      expect(result.argv).toContain('up -d --no-deps');
    });
  });

  it('propagates a validation failure from the container unchanged', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_APPLY_EXIT: '3' },
      });
      expect(result.code).toBe(3);
      expect(result.argv).toContain('up -d --no-deps');
    });
  });

  it('exits 6 when the backend cannot be restarted after a successful apply', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_UP_EXIT: '1' },
      });
      expect(result.code).toBe(6);
      expect(result.stderr).toContain('could not be restarted');
    });
  });

  it('exits 7 when the health probe fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_HEALTH_EXIT: '22' },
      });
      expect(result.code).toBe(7);
      // The health probe is polled after the backend restart; two attempts here.
      expect(result.health.trim().split('\n').length).toBeGreaterThanOrEqual(2);
    });
  });
});
