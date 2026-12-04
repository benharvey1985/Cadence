import type { Request, Response } from 'express';
import { SafetyLockService } from '../services/safety-lock.service';

export class SafetyLockController {
  static async getActive(req: Request, res: Response) {
    const result = await SafetyLockService.getActive(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async clear(req: Request, res: Response) {
    const { lockId, note } = req.body as { lockId: string; note?: string };
    const result = await SafetyLockService.clear(
      req.params.id as string,
      lockId,
      req.user!.id,
      note,
    );
    res.json({ data: result, error: null });
  }
}
