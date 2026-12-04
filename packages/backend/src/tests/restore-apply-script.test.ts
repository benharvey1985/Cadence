import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defaultMigrationsFolder } from '../db/migration-files';

// packages/backend/migrations -> repo root, independent of the test runner's cwd.
const REPO_ROOT = resolve(dirname(defaultMigrationsFolder()), '..', '..');
const SCRIPT = resolve(REPO_ROOT, 'scripts/restore-apply.sh');
const FILENAME = 'cadence-backup-2026-12-03T00-00-00-000Z.sql';

const HEADER = '--\n-- PostgreSQL database dump\n--\n\n';
const FOOTER = '--\n-- PostgreSQL database dump complete\n--\n\n';
const USERS = (rows: number): string => {
  const lines = ['COPY public.users (id, email) FROM stdin;'];
  for (let i = 1; i <= rows; i += 1) lines.push(`${i}\tuser${i}@example.com`);
  lines.push('\\.', '');
  return `${lines.join('\n')}\n`;
};

// Fake `psql` and `pg_dump`: the script must run with no docker, no compose and
// no network client of its own, so only these two ever appear on PATH.
const FAKE_PSQL = `#!/bin/sh
printf '%s\\n' "$*" >> "$ARGV_LOG"
case "$*" in
  *--single-transaction*)
    exit "\${FAKE_APPLY_EXIT:-0}"
    ;;
  *terminate-backends.sql*)
    exit "\${FAKE_TERMINATE_EXIT:-0}"
    ;;
  *"SELECT count(*)"*)
    printf '%s\\n' "\${FAKE_ROW_COUNT:-2}"
    exit "\${FAKE_COUNT_EXIT:-0}"
    ;;
esac
exit 0
`;

const FAKE_PG_DUMP = `#!/bin/sh
printf 'pg_dump %s\\n' "$*" >> "$ARGV_LOG"
if [ "\${FAKE_DUMP_EMPTY:-0}" = "1" ]; then
  exit "\${FAKE_DUMP_EXIT:-0}"
fi
printf 'snapshot\\n'
exit "\${FAKE_DUMP_EXIT:-0}"
`;

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  argv: string;
  backupDir: string;
}

interface Harness {
  backupDir: string;
  writeBackup(content: string | null): Promise<void>;
  run(options?: {
    args?: string[];
    confirm?: string | null;
    env?: Record<string, string>;
  }): Promise<RunResult>;
}

async function withHarness<T>(operation: (harness: Harness) => Promise<T>): Promise<T> {
  const root = await mkdtemp(join(tmpdir(), 'cadence-restore-apply-'));
  const bin = join(root, 'bin');
  const backupDir = join(root, 'backups');
  const argvLog = join(root, 'argv.log');
  await mkdir(bin);
  await mkdir(backupDir);
  await writeFile(join(bin, 'psql'), FAKE_PSQL, { mode: 0o755 });
  await writeFile(join(bin, 'pg_dump'), FAKE_PG_DUMP, { mode: 0o755 });

  const readIfPresent = async (path: string): Promise<string> => {
    try {
      return await readFile(path, 'utf8');
    } catch {
      return '';
    }
  };

  const writeBackup: Harness['writeBackup'] = async (content) => {
    if (content === null) return;
    await writeFile(join(backupDir, FILENAME), content);
  };

  const run: Harness['run'] = (options = {}) =>
    new Promise<RunResult>((resolvePromise, reject) => {
      const args = options.args ?? [FILENAME];
      const confirm = options.confirm === undefined ? FILENAME : options.confirm;
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        BACKUP_DIR: backupDir,
        DATABASE_URL: 'postgres://fake:secret@db:5432/cadence',
        ARGV_LOG: argvLog,
        ...options.env,
      };
      // Unset, not empty: a missing confirmation is a distinct case.
      if (confirm === null) delete env.RESTORE_CONFIRM;
      else env.RESTORE_CONFIRM = confirm;

      const child = spawn('sh', [SCRIPT, ...args], {
        env,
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
        void readIfPresent(argvLog).then(
          (argv) => resolvePromise({ code, stdout, stderr, argv, backupDir }),
          reject,
        );
      });
    });

  try {
    return await operation({ backupDir, writeBackup, run });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe('scripts/restore-apply.sh', () => {
  it('exits 5 when RESTORE_CONFIRM is missing', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run({ confirm: null });

      expect(result.code).toBe(5);
      expect(result.argv).toBe('');
      expect(result.stderr).toContain('database unchanged');
    });
  });

  it('exits 5 when RESTORE_CONFIRM does not match the filename exactly', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run({ confirm: 'other.sql' });

      expect(result.code).toBe(5);
      expect(result.argv).toBe('');
    });
  });

  it('exits 2 and rejects dot, dot-dot, a slash and a missing argument', async () => {
    await withHarness(async ({ run }) => {
      for (const args of [[], ['..'], ['a/b.sql']]) {
        const result = await run({ args });
        expect(result.code, `args: ${JSON.stringify(args)}`).toBe(2);
        expect(result.argv).toBe('');
      }
    });
  });

  it('exits 3 when the backup file is missing', async () => {
    await withHarness(async ({ run }) => {
      const result = await run();

      expect(result.code).toBe(3);
      expect(result.argv).toBe('');
      expect(result.stderr).toContain('not found');
    });
  });

  it('exits 3 when the backup file is empty', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup('');

      const result = await run();

      expect(result.code).toBe(3);
      expect(result.argv).toBe('');
    });
  });

  it('exits 3 when the dump has no pg_dump header', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup('--\n-- mysql dump\n--\n\nSELECT 1;\n');

      const result = await run();

      expect(result.code).toBe(3);
      expect(result.argv).toBe('');
    });
  });

  it('exits 3 when the dump is truncated (header present, sentinel gone)', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2));

      const result = await run();

      expect(result.code).toBe(3);
      expect(result.argv).toBe('');
      expect(result.stderr).toContain('truncated');
    });
  });

  it('exits 4 when the pre-restore snapshot is empty', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run({ env: { FAKE_DUMP_EMPTY: '1' } });

      expect(result.code).toBe(4);
      expect(result.argv).toContain('pg_dump');
      expect(result.argv).not.toContain('--single-transaction');
    });
  });

  it('exits 6 when psql fails, after the snapshot was written', async () => {
    await withHarness(async ({ backupDir, writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run({ env: { FAKE_APPLY_EXIT: '3' } });

      expect(result.code).toBe(6);
      const snapshots = (await readdir(backupDir)).filter((name) =>
        name.startsWith('cadence-backup-prerestore-'),
      );
      expect(snapshots).toHaveLength(1);
    });
  });

  it('exits 7 when the restored users table has fewer rows than the dump', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run({ env: { FAKE_ROW_COUNT: '1' } });

      expect(result.code).toBe(7);
      expect(result.stderr).toContain('users table has 1 rows, the dump contains 2');
    });
  });

  it('accepts a legitimately empty dump with a zero row count (WR-06)', async () => {
    await withHarness(async ({ writeBackup, run }) => {
      await writeBackup(HEADER + USERS(0) + FOOTER);

      const result = await run({ env: { FAKE_ROW_COUNT: '0' } });

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);
      expect(result.stdout).toContain('Restore complete');
    });
  });

  it('evicts other backends before the single-transaction apply, with a snapshot first', async () => {
    await withHarness(async ({ backupDir, writeBackup, run }) => {
      await writeBackup(HEADER + USERS(2) + FOOTER);

      const result = await run();

      expect(result.stderr).toBe('');
      expect(result.code).toBe(0);

      const lines = result.argv.trim().split('\n');
      const dumpIndex = lines.findIndex((line) => line.includes('pg_dump'));
      const terminateIndex = lines.findIndex((line) => line.includes('terminate-backends.sql'));
      const applyIndex = lines.findIndex((line) => line.includes('--single-transaction'));
      const countIndex = lines.findIndex((line) => line.includes('SELECT count(*)'));

      expect(dumpIndex).toBeGreaterThanOrEqual(0);
      expect(terminateIndex).toBeGreaterThan(dumpIndex);
      expect(applyIndex).toBeGreaterThan(terminateIndex);
      expect(countIndex).toBeGreaterThan(applyIndex);

      // Both SQL files come from the script's own directory, and the dump is
      // replayed with -f inside the one transaction.
      const applyLine = lines[applyIndex] ?? '';
      expect(applyLine).toContain('SET lock_timeout = 30000');
      expect(applyLine).toContain(resolve(REPO_ROOT, 'scripts/sql/restore-apply.sql'));
      expect(applyLine).toContain(join(backupDir, FILENAME));

      const snapshots = (await readdir(backupDir)).filter((name) =>
        name.startsWith('cadence-backup-prerestore-'),
      );
      expect(snapshots).toHaveLength(1);
      expect(result.stdout).toContain(snapshots[0] ?? '');
    });
  });
});
