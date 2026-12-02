import type { Request, Response } from 'express';
import { CelebrationService } from '../services/celebration.service';

export class CelebrationController {
  static async list(req: Request, res: Response) {
    const pending = await CelebrationService.listPending(req.user!.id);
    res.json({ data: { pending }, error: null });
  }

  static async markSeen(req: Request, res: Response) {
    const data = await CelebrationService.markSeen(req.user!.id, req.params.id as string);
    res.json({ data, error: null });
  }
}
