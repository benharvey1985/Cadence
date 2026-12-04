import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../db/migration-files';

// packages/backend/migrations -> repo root, independent of the test runner's cwd.
const REPO_ROOT = resolve(dirname(defaultMigrationsFolder()), '..', '..');
const SCRIPT = resolve(REPO_ROOT, 'scripts/upgrade.sh');
const PORT = '3998';
const DIGEST = 'sha256:0123456789abcdef';

// Fake `docker`: every call is logged so the tests can assert ordering, and each
// phase is recognised by content. Real docker consumes inherited stdin, so the
// fake drains it too — the script must pass /dev/null to every one-off call.
const FAKE_DOCKER = `#!/bin/sh
printf '%s\\n' "$*" >> "$ARGV_LOG"
cat >/dev/null 2>&1 || true
last=""
for arg in "$@"; do last="$arg"; done
case "$*" in
  *db:migrate:prod*)
    if [ "\${FAKE_MIGRATE_EXIT:-0}" != "0" ]; then
      printf 'drizzle-kit: error: migration failed against postgres://fake:secret@db:5432/cadence\\n' >&2
    fi
    exit "\${FAKE_MIGRATE_EXIT:-0}"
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
  *"image inspect"*)
    printf '%s\\n' "${DIGEST}"
    exit "\${FAKE_INSPECT_EXIT:-0}"
    ;;
  *"ps -q backend"*)
    # The running container the script must ask, never the Compose model.
    printf '0123456789ab\\n'
    exit "\${FAKE_PS_EXIT:-0}"
    ;;
  *"inspect --format {{.Image}}"*)
    printf 'sha256:containerimage\\n'
    exit "\${FAKE_INSPECT_EXIT:-0}"
    ;;
  *"up -d --no-deps"*)
    exit "\${FAKE_UP_EXIT:-0}"
    ;;
  *.cadence-backup-probe*)
    # The script proves BACKUP_DIR survives --rm by writing a probe in one
    # container and reading it in a second.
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
  stateFile: string;
}

interface Harness {
  backupDir: string;
  stateFile: string;
  run(env?: Record<string, string>): Promise<RunResult>;
}

async function withHarness<T>(operation: (harness: Harness) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'cadence-upgrade-'));
  const bin = join(root, 'bin');
  const backupDir = join(root, 'backups');
  const argvLog = join(root, 'argv.log');
  const healthLog = join(root, 'health.log');
  const stateFile = join(root, '.upgrade-state.json');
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

  const run: Harness['run'] = (env = {}) =>
    new Promise<RunResult>((resolvePromise, reject) => {
      const child = spawn('bash', [SCRIPT], {
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH ?? ''}`,
          BACKUP_DIR: backupDir,
          UPGRADE_STATE_FILE: stateFile,
          PORT,
          HEALTH_ATTEMPTS: '2',
          HEALTH_INTERVAL: '0',
          ARGV_LOG: argvLog,
          HEALTH_LOG: healthLog,
          ...env,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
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
        void Promise.all([
          readIfPresent(argvLog),
          readIfPresent(healthLog),
          readIfPresent(stateFile),
        ]).then(
          ([argv, health, stateFileContent]) =>
            resolvePromise({ code, stdout, stderr, argv, health, stateFile: stateFileContent }),
          reject,
        );
      });
    });

  try {
    return await operation({ backupDir, stateFile, run });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe('scripts/lib/common.sh load_compose_env (CR-02)', () => {
  const COMMON = resolve(REPO_ROOT, 'scripts/lib/common.sh');

  // Compose precedence: an exported value beats .env, so the tests must start
  // from an environment where these keys are genuinely absent.
  const withoutComposeVars = (): NodeJS.ProcessEnv => {
    const env = { ...process.env };
    for (const key of ['BACKUP_DIR', 'PORT', 'LOG_DIR']) delete env[key];
    return env;
  };

  const probe = (root: string) => `set -euo pipefail
source ${JSON.stringify(COMMON)}
ROOT=${JSON.stringify(root)}
load_compose_env
printf '%s|%s|%s\\n' "\${BACKUP_DIR:-}" "\${PORT:-}" "\${LOG_DIR:-}"`;

  const runShell = (script: string, env: NodeJS.ProcessEnv): Promise<RunResult> =>
    new Promise((resolvePromise, reject) => {
      const child = spawn('bash', ['-c', script], { env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += String(chunk);
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += String(chunk);
      });
      child.once('error', reject);
      child.once('close', (code) =>
        resolvePromise({ code, stdout, stderr, argv: '', health: '', stateFile: '' }),
      );
    });

  it('loads BACKUP_DIR, PORT and LOG_DIR from .env', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cadence-env-'));
    try {
      await writeFile(
        join(root, '.env'),
        '# operator config\nBACKUP_DIR=/data/backups\nPORT=8080\nexport LOG_DIR="/var/log/cadence"\n',
      );

      const result = await runShell(probe(root), withoutComposeVars());

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe('/data/backups|8080|/var/log/cadence');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps an exported value over .env, matching Compose precedence', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cadence-env-'));
    try {
      await writeFile(join(root, '.env'), 'BACKUP_DIR=/data/backups\nPORT=8080\n');

      const result = await runShell(probe(root), {
        ...withoutComposeVars(),
        BACKUP_DIR: '/shell/backups',
      });

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe('/shell/backups|8080|');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('is a no-op when .env is absent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cadence-env-'));
    try {
      const result = await runShell(probe(root), withoutComposeVars());

      expect(result.code).toBe(0);
      expect(result.stdout.trim()).toBe('||');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('scripts/upgrade.sh', () => {
  it('backs up before migrating, recreates the backend, and writes the state file', async () => {
    await withHarness(async ({ backupDir, run }) => {
      const result = await run();

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);

      const lines = result.argv.trim().split('\n');
      const dumpIndex = lines.findIndex((line) => line.includes('pg_dump'));
      const migrateIndex = lines.findIndex((line) => line.includes('db:migrate:prod'));
      const upIndex = lines.findIndex((line) => line.includes('up -d --no-deps'));
      expect(dumpIndex).toBeGreaterThanOrEqual(0);
      expect(migrateIndex).toBeGreaterThan(dumpIndex);
      expect(upIndex).toBeGreaterThan(migrateIndex);

      // D-10: never build or pull.
      expect(result.argv).not.toMatch(/(^|\s)build(\s|$)/);
      expect(result.argv).not.toContain('git pull');

      // T-14-17: the image id comes from the running container, not the
      // Compose model's rendering order (which ignores the service filter).
      expect(result.argv).toContain('ps -q backend');
      expect(result.argv).not.toContain('config --images');

      // CR-02: BACKUP_DIR comes from the Compose environment (mount target),
      // never a host-only `-e` override that can diverge from the volume.
      expect(result.argv).not.toContain('-e BACKUP_DIR');

      const backups = await readdir(backupDir);
      expect(backups).toHaveLength(1);
      expect(backups[0]).toMatch(/^cadence-backup-preupgrade-\d{8}T\d{6}Z\.sql$/);

      expect(result.health).toContain(`http://localhost:${PORT}/api/health`);

      const state = JSON.parse(result.stateFile) as Record<string, string>;
      expect(Object.keys(state).sort()).toEqual(['image', 'preUpgradeBackup', 'timestamp']);
      expect(state.image).toBe(DIGEST);
      expect(state.preUpgradeBackup).toBe(backups[0]);
      expect(state.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

      // D-11: rollback steps name the backup and the container-only apply.
      expect(result.stdout).toContain('/app/scripts/restore-apply.sh');
      expect(result.stdout).toContain(`RESTORE_CONFIRM='${backups[0]}'`);
      expect(result.stdout).not.toContain('./scripts/restore.sh');
    });
  });

  it('exits 4 before migrating when the backup dump fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run({ FAKE_DUMP_EXIT: '1' });

      expect(result.code).toBe(4);
      expect(result.argv).toContain('pg_dump');
      expect(result.argv).not.toContain('db:migrate:prod');
      expect(result.stderr).toContain('cadence-backup-preupgrade-');
      expect(result.stderr).not.toContain('postgres://');
      expect(result.stateFile).toBe('');
    });
  });

  it('exits 4 before migrating when the backup is empty', async () => {
    await withHarness(async ({ run }) => {
      const result = await run({ FAKE_DUMP_EMPTY: '1' });

      expect(result.code).toBe(4);
      expect(result.argv).toContain('pg_dump');
      expect(result.argv).not.toContain('db:migrate:prod');
      expect(result.stderr).toContain('empty');
    });
  });

  it('exits non-zero and names the backup when migration fails', async () => {
    await withHarness(async ({ run }) => {
      const result = await run({ FAKE_MIGRATE_EXIT: '1' });

      expect(result.code).toBe(5);
      expect(result.argv).not.toContain('up -d --no-deps');
      expect(result.stderr).toContain('cadence-backup-preupgrade-');
      expect(result.stderr).not.toContain('postgres://');
      expect(result.stateFile).toBe('');
    });
  });

  it('exits non-zero and names the backup when health never turns 200', async () => {
    await withHarness(async ({ run }) => {
      const result = await run({ FAKE_HEALTH_EXIT: '22' });

      expect(result.code).toBe(7);
      expect(result.stderr).toContain('cadence-backup-preupgrade-');
      expect(result.stderr).toContain('last health body');
      expect(result.stateFile).toBe('');
    });
  });
});
