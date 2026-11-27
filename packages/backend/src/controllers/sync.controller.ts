import type { Request, Response } from 'express';
import type { SyncRequestInput } from '../config/schemas';
import { SyncService } from '../services/sync.service';

export class SyncController {
  static async sync(req: Request, res: Response) {
    const { lastPulledAt, changes } = req.body as SyncRequestInput;

    const result = await SyncService.sync(lastPulledAt, changes ?? null, req.user!.id);
    res.json({ data: result, error: null });
  }
}
