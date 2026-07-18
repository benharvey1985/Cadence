import type { Request, Response } from 'express';
import { SyncService } from '../services/sync.service';

export class SyncController {
  static async sync(req: Request, res: Response) {
    const { lastPulledAt, changes } = req.body as {
      lastPulledAt: string | null;
      changes: Record<string, { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] }> | null;
    };

    const result = await SyncService.sync(lastPulledAt, changes ?? null, req.user!.id);
    res.json({ data: result, error: null });
  }
}
