import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../db/migration-files';

// packages/backend/migrations -> repo root, independent of the test runner's cwd.
const REPO_ROOT = resolve(dirname(defaultMigrationsFolder()), '..', '..');
const SCRIPT = resolve(REPO_ROOT, 'scripts/restore.sh');
const FILENAME = 'cadence-backup-2026-12-03T00-00-00-000Z.sql';
const PORT = '3999';

// Fake `docker`: distinguishes the script's one-off container calls by content.
// The apply call is recognised by --single-transaction; nothing else reaches it.
const FAKE_DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >> "$ARGV_LOG"
# Real docker consumes the stdin it inherits; mimic that so the script must pass
# /dev/null to the one-off calls and leave stdin for the typed confirmation.
cat >/dev/null 2>&1 || true
last=""
for arg in "$@"; do last="$arg"; done
case "$*" in
  *--single-transaction*)
    if [ "\${FAKE_APPLY_EXIT:-0}" != "0" ]; then
      printf 'psql: error: connection to postgres://fake:secret@db:5432/cadence failed\\n' >&2
    fi
    exit "\${FAKE_APPLY_EXIT:-0}"
    ;;
  *"PostgreSQL database dump"*)
    exit "\${FAKE_VALIDATE_EXIT:-0}"
    ;;
  *pg_dump*)
    : > "$BACKUP_DIR/$last"
    if [ "\${FAKE_DUMP_EMPTY:-0}" != "1" ]; then
      printf -- '--\\n-- PostgreSQL database dump\\n--\\n\\n' > "$BACKUP_DIR/$last"
      printf 'SELECT 1;\\n--\\n-- PostgreSQL database dump complete\\n--\\n\\n' >> "$BACKUP_DIR/$last"
    fi
    exit "\${FAKE_DUMP_EXIT:-0}"
    ;;
  *"test -s"*)
    [ -s "$BACKUP_DIR/$last" ] && exit 0
    exit 1
    ;;
  *"stat -c"*)
    printf 'size=1024\\n'
    printf 'mtime=1000\\n'
    printf '2026-01-01 00:00:00|0\\n'
    exit 0
    ;;
  *"SELECT count(*)"*)
    printf '%s\\n' "\${FAKE_ROW_COUNT:-1}"
    exit 0
    ;;
  *"COPY public[.]users"*)
    printf '%s\\n' "\${FAKE_DUMP_USERS:-1}"
    exit 0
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
    new Promise<RunResult>((resolve, reject) => {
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
          ([argv, health]) => resolve({ code, stdout, stderr, argv, health }),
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
  it('applies the documented argv and takes a snapshot on the happy path', async () => {
    await withHarness(async ({ backupDir, run }) => {
      const result = await run([FILENAME], { stdin: `${FILENAME}\n` });

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);
      expect(result.argv).toContain('--single-transaction');
      expect(result.argv).toContain('ON_ERROR_STOP=1');
      expect(result.argv).toContain('SET lock_timeout');
      expect(result.argv).toContain('pg_terminate_backend');
      expect(result.argv).toContain('DROP SCHEMA IF EXISTS public CASCADE');
      expect(result.argv).toContain('DROP SCHEMA IF EXISTS drizzle CASCADE');
      expect(result.argv).toContain("-f");
      expect(result.argv).toContain(FILENAME);
      // CR-02: no host-only BACKUP_DIR override; the mount target rules.
      expect(result.argv).not.toContain('-e BACKUP_DIR');

      // WR-04: the backend is stopped before the destructive transaction and
      // started again afterwards, so no pool read can hold a lock through DROP.
      const argvLines = result.argv.trim().split('\n');
      const stopIndex = argvLines.findIndex((l) => l.includes('stop backend'));
      const applyIndex = argvLines.findIndex((l) => l.includes('--single-transaction'));
      const startIndex = argvLines.findIndex((l) => l.includes('up -d --no-deps'));
      expect(stopIndex).toBeGreaterThanOrEqual(0);
      expect(applyIndex).toBeGreaterThan(stopIndex);
      expect(startIndex).toBeGreaterThan(applyIndex);

      const snapshots = await readdir(backupDir);
      expect(snapshots).toHaveLength(1);
      expect(snapshots[0]).toMatch(/^cadence-backup-prerestore-\d{8}T\d{6}Z\.sql$/);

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

  it('exits 3 and never applies when the validation container fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_VALIDATE_EXIT: '3' },
      });
      expect(result.code).toBe(3);
      expect(result.argv).not.toContain('--single-transaction');
    });
  });

  it('exits 4 and never applies when the snapshot dump fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_DUMP_EXIT: '1' },
      });
      expect(result.code).toBe(4);
      expect(result.argv).not.toContain('--single-transaction');
    });
  });

  it('exits 4 and never applies when the snapshot is empty', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_DUMP_EMPTY: '1' },
      });
      expect(result.code).toBe(4);
      expect(result.argv).not.toContain('--single-transaction');
    });
  });

  it('exits 5 and never applies when the typed filename does not match', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], { stdin: 'not-the-name\n' });
      expect(result.code).toBe(5);
      expect(result.argv).not.toContain('--single-transaction');
    });
  });

  it('exits 6 with redacted stderr when psql fails, and restarts the backend', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_APPLY_EXIT: '3' },
      });
      expect(result.code).toBe(6);
      expect(result.stderr).not.toContain('postgres://');
      expect(result.stderr).toContain('[redacted-url]');
      // A rolled-back restore must not leave the instance down (WR-04).
      expect(result.argv).toContain('up -d --no-deps');
    });
  });

  it('exits 7 when the restored users table is empty', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_ROW_COUNT: '0' },
      });
      expect(result.code).toBe(7);
      expect(result.argv).toContain('--single-transaction');
    });
  });

  it('accepts a legitimately empty dump and never reports it as a failed restore (WR-06)', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_DUMP_USERS: '0', FAKE_ROW_COUNT: '0' },
      });

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);
      expect(result.argv).toContain('--single-transaction');
    });
  });

  it('exits 7 when the restore loses rows the dump had (WR-06)', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_DUMP_USERS: '3', FAKE_ROW_COUNT: '1' },
      });

      expect(result.code).toBe(7);
      expect(result.stderr).toContain('users table has 1 rows, the dump contains 3');
    });
  });

  it('exits 7 when the health probe fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run([FILENAME], {
        stdin: `${FILENAME}\n`,
        env: { FAKE_ROW_COUNT: '1', FAKE_HEALTH_EXIT: '22' },
      });
      expect(result.code).toBe(7);
      expect(result.argv).toContain('--single-transaction');
      // The health probe is polled after the backend restart; two attempts here.
      expect(result.health.trim().split('\n').length).toBeGreaterThanOrEqual(2);
    });
  });
});
