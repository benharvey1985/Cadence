import { open, stat } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

/**
 * The apply implementation, as it exists inside the production image (OPS-04).
 * The prepared command runs it in a one-off container, so it works from any
 * directory with a docker-compose.yml — no repository checkout required.
 */
export const RESTORE_APPLY_SCRIPT = '/app/scripts/restore-apply.sh';

/** Every name createBackup() produces, and nothing a shell could interpret. */
const FILENAME_PATTERN = /^[A-Za-z0-9._-]+$/;

/**
 * Single-quote a value for a POSIX shell. The prepared command is the product's
 * primary UX and is pasted into an operator shell, so the filename must be
 * inert even if it somehow reached this point with shell syntax (CR-03).
 */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/**
 * The copyable host command (D-03): stop the only client, apply from the image
 * in a separate container, restart on every outcome, and exit with the apply's
 * status. The filename is quoted in both places; RESTORE_CONFIRM is an
 * environment value, never shell syntax interpolated from the name (T-14-18).
 */
export function restoreCommand(filename: string): string {
  const quoted = shellQuote(filename);
  return [
    'docker compose stop backend',
    `docker compose run --rm --no-deps -T -e RESTORE_CONFIRM=${quoted} --entrypoint sh backend ${RESTORE_APPLY_SCRIPT} ${quoted}`,
    'status=$?',
    'docker compose up -d --no-deps backend',
    'exit $status',
  ].join('; ');
}

const HEAD_BYTES = 64;
const TAIL_BYTES = 256;
const PLAIN_HEADER = '--\n-- PostgreSQL database dump';
const COMPLETE_SENTINEL = 'PostgreSQL database dump complete';

export interface RestoreBackup {
  filename: string;
  filepath: string;
  sizeBytes: number;
  createdAt: string;
}

/**
 * Cheap, local validation of a backup in BACKUP_DIR (D-06 plus the RESEARCH
 * corrections: format discrimination and a truncation sentinel). No SQL, no
 * temporary database, no state change — callers flip maintenance only after
 * this resolves.
 */
export async function validateBackupForRestore(filename: string): Promise<RestoreBackup> {
  if (typeof filename !== 'string' || filename.length === 0) {
    throw new AppError(400, 'RESTORE_INVALID', 'A backup filename is required');
  }

  // `path.basename('a/b.sql') !== 'a/b.sql'` and `basename('..') === '..'`,
  // so the resolved-prefix check below is what rejects `.` and `..`.
  if (path.isAbsolute(filename) || path.basename(filename) !== filename) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup filename must be a plain file name inside the backup directory, not a path',
    );
  }

  if (!FILENAME_PATTERN.test(filename)) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup filename may only contain letters, digits, dots, underscores and hyphens',
    );
  }

  const backupRoot = path.resolve(env.BACKUP_DIR);
  const filepath = path.resolve(backupRoot, filename);
  if (!filepath.startsWith(backupRoot + path.sep)) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup filename must resolve inside the backup directory',
    );
  }

  let stats;
  try {
    stats = await stat(filepath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new AppError(
        404,
        'RESTORE_NOT_FOUND',
        `Backup "${filename}" was not found in the backup directory`,
      );
    }
    throw err;
  }

  if (stats.isDirectory()) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Directory-format dumps must be extracted to a plain SQL file before restoring',
    );
  }
  if (!stats.isFile()) {
    throw new AppError(400, 'RESTORE_INVALID', 'Backup must be a regular file');
  }
  if (stats.size === 0) {
    throw new AppError(400, 'RESTORE_INVALID', 'Backup file is empty');
  }

  const head = await readAt(filepath, Math.min(HEAD_BYTES, stats.size), 0);
  const tail = await readAt(
    filepath,
    Math.min(TAIL_BYTES, stats.size),
    Math.max(0, stats.size - TAIL_BYTES),
  );

  const headText = head.toString('utf8');

  if (headText.startsWith('PGDMP')) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup is a custom-format dump; restore needs a plain SQL dump',
    );
  }
  if (head[0] === 0x1f && head[1] === 0x8b) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup is gzip-compressed; decompress the dump first',
    );
  }
  // Banner-first, exactly like restore.sh's first-64-bytes check: pg_dump 17
  // writes the banner before \restrict, so there is no other accepted form.
  if (!headText.startsWith(PLAIN_HEADER)) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup is not a pg_dump plain-SQL file (missing "-- PostgreSQL database dump" header)',
    );
  }

  // The header survives truncation; the trailing sentinel does not (Pitfall 4).
  if (!tail.toString('utf8').includes(COMPLETE_SENTINEL)) {
    throw new AppError(
      400,
      'RESTORE_INVALID',
      'Backup is truncated (missing "PostgreSQL database dump complete" footer)',
    );
  }

  return {
    filename,
    filepath,
    sizeBytes: stats.size,
    createdAt: stats.birthtime.toISOString(),
  };
}

async function readAt(filepath: string, length: number, position: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const handle = await open(filepath, 'r');
  try {
    await handle.read(buffer, 0, length, position);
  } finally {
    await handle.close();
  }
  return buffer;
}
