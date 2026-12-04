import type { Request, Response } from 'express';
import { AdminService } from '../services/admin.service';
import {
  RESTORE_SCRIPT,
  shellQuote,
  validateBackupForRestore,
} from '../services/restore.service';
import { setMaintenance } from '../lib/maintenance';
import { logger } from '../lib/logger';
import { AppError } from '../middleware/error.middleware';

export class AdminController {
  static async health(_req: Request, res: Response) {
    const data = await AdminService.getHealth();
    res.json({ data, error: null });
  }

  /** Prepare (never apply) a restore: validate the backup, flip maintenance. */
  static async prepareRestore(req: Request, res: Response) {
    const filename = (req.body as { filename?: unknown } | undefined)?.filename;
    if (typeof filename !== 'string') {
      throw new AppError(400, 'RESTORE_INVALID', 'Request body must include a filename string');
    }

    const backup = await validateBackupForRestore(filename);

    setMaintenance(true);
    logger.info({ filename: backup.filename }, 'restore.prepare');

    res.json({
      data: {
        command: `${RESTORE_SCRIPT} ${shellQuote(backup.filename)}`,
        filename: backup.filename,
        backup: { sizeBytes: backup.sizeBytes, createdAt: backup.createdAt },
        mode: 'maintenance',
      },
      error: null,
    });
  }

  static async createBackup(_req: Request, res: Response) {
    const result = await AdminService.createBackup();
    res.json({ data: result, error: null });
  }

  static async listBackups(_req: Request, res: Response) {
    const backups = await AdminService.listBackups();
    res.json({ data: backups, error: null });
  }

  static async getLogs(req: Request, res: Response) {
    const { level, limit } = req.query;
    const result = await AdminService.getLogs(
      level as string | undefined,
      limit ? Number(limit) : undefined,
    );
    res.json({ data: result, error: null });
  }
}
