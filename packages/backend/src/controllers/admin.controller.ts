import type { Request, Response } from 'express';
import { AdminService } from '../services/admin.service';

export class AdminController {
  static async health(_req: Request, res: Response) {
    const data = await AdminService.getHealth();
    res.json({ data, error: null });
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
