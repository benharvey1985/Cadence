import { readdir, stat, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

const BACKUP_DIR = env.BACKUP_DIR;
const LOG_DIR = process.env.LOG_DIR || '.';
const DUMP_TIMEOUT_MS = 300_000;
const STDERR_LIMIT = 8 * 1024;

interface BackupFile {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export class AdminService {
  static async getHealth() {
    let dbStatus = 'connected';
    try {
      await db.execute(sql`SELECT 1`);
    } catch {
      dbStatus = 'error';
    }

    const mem = process.memoryUsage();
    const uptime = process.uptime();

    // Get pool total count if available
    let poolTotalCount = 0;
    try {
      poolTotalCount = pool.totalCount;
    } catch {
      // pool might not expose totalCount in all pg versions
    }

    return {
      dbStatus,
      memory: {
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
        heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
        rss: Math.round(mem.rss / 1024 / 1024),
      },
      uptime: Math.floor(uptime),
      uptimeHuman: formatUptime(uptime),
      version: env.NODE_ENV === 'production' ? '1.0.0' : '0.1.0-dev',
      poolTotalCount,
      timestamp: new Date().toISOString(),
    };
  }

  static async createBackup(): Promise<{ jobId: string; filename: string }> {
    const jobId = randomUUID();
    const filename = `cadence-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`;
    const filepath = join(BACKUP_DIR, filename);
    const tempPath = `${filepath}.tmp`;

    try {
      // Dump to a temp file and publish with rename only on success, so a
      // failed dump never appears in listBackups() as a restorable backup.
      await dumpDatabase(tempPath);
      await rename(tempPath, filepath);
    } catch (err) {
      await unlink(tempPath).catch(() => {});
      throw err;
    }

    return { jobId, filename };
  }

  static async listBackups(): Promise<BackupFile[]> {
    let files: string[];
    try {
      files = await readdir(BACKUP_DIR);
    } catch {
      return [];
    }

    const backupFiles = files.filter((f) => f.startsWith('cadence-backup-') && f.endsWith('.sql'));

    const results: BackupFile[] = [];
    for (const filename of backupFiles.sort().reverse()) {
      try {
        const fileStat = await stat(join(BACKUP_DIR, filename));
        results.push({
          filename,
          sizeBytes: fileStat.size,
          createdAt: fileStat.birthtime.toISOString(),
        });
      } catch {
        // skip files that disappear between readdir and stat
      }
    }

    return results;
  }

  static async getLogs(level?: string, limit?: number): Promise<{ lines: string[] }> {
    const logLimit = Math.min(limit ?? 50, 500);
    const logFile = join(LOG_DIR, 'cadence.log');

    let content: string;
    try {
      content = await readFile(logFile, 'utf-8');
    } catch {
      return { lines: [] };
    }

    // Split into lines and filter by level
    let lines = content.split('\n').filter((l) => l.trim());

    if (level && level !== 'all') {
      const levelFilter = level.toUpperCase();
      lines = lines.filter((l) => {
        try {
          const parsed = JSON.parse(l);
          return parsed.level === levelFilter || parsed.level === level;
        } catch {
          // Non-JSON log lines (pino-pretty output)
          return l.includes(`"level":"${levelFilter}"`) || l.includes(`"level":"${level}"`);
        }
      });
    }

    // Return last N lines (recent first, then reverse back to chronological)
    const tail = lines.slice(-logLimit);

    return { lines: tail };
  }
}

async function dumpDatabase(destPath: string): Promise<void> {
  const out = createWriteStream(destPath, { mode: 0o600 });
  // DATABASE_URL is passed as an argv element, never interpolated into a
  // shell string: `$`, `"`, `$(...)` in a password cannot expand or execute.
  const child = spawn('pg_dump', ['--no-password', env.DATABASE_URL], {
    timeout: DUMP_TIMEOUT_MS,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer | string) => {
    if (stderr.length < STDERR_LIMIT) stderr += String(chunk);
  });

  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>(
    (resolve, reject) => {
      child.once('error', reject);
      child.once('close', (code, signal) => resolve({ code, signal }));
    },
  );

  if (!child.stdout) {
    out.destroy();
    throw new AppError(500, 'BACKUP_FAILED', 'pg_dump produced no output stream');
  }

  const [pipeResult, exitResult] = await Promise.allSettled([pipeline(child.stdout, out), exit]);

  if (exitResult.status === 'rejected') throw exitResult.reason;
  if (pipeResult.status === 'rejected') {
    child.kill();
    throw pipeResult.reason;
  }

  const { code, signal } = exitResult.value;
  if (code !== 0) {
    throw new AppError(500, 'BACKUP_FAILED', describeDumpFailure(stderr, code, signal));
  }
}

function describeDumpFailure(
  stderr: string,
  code: number | null,
  signal: NodeJS.Signals | null,
): string {
  const detail = stderr.trim().replaceAll(env.DATABASE_URL, '[redacted]');
  if (detail) return `pg_dump failed: ${detail}`;
  if (signal) return `pg_dump was terminated (${signal}) after ${DUMP_TIMEOUT_MS / 1000}s`;
  return `pg_dump exited with code ${code}`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0) parts.push('< 1m');

  return parts.join(' ');
}
