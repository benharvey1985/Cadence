import { readdir, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { env } from '../config/env';
import { AppError } from '../middleware/error.middleware';

const BACKUP_DIR = '/var/backups/cadence';
const LOG_DIR = process.env.LOG_DIR || '.';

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

  static async createBackup(): Promise<{ jobId: string }> {
    const jobId = randomUUID();
    const filename = `cadence-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`;
    const filepath = join(BACKUP_DIR, filename);

    // Run pg_dump in background (fire-and-forget)
    execSync(
      `pg_dump "${env.DATABASE_URL}" > "${filepath}" 2>/dev/null`,
      { timeout: 300_000, stdio: 'ignore' },
    );

    return { jobId };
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
