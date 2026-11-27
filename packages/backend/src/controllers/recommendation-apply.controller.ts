import type { Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import { RecommendationApplyService } from '../services/recommendation-apply.service';

function idempotencyKey(req: Request): string {
  const value = req.get('Idempotency-Key');
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 200) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Idempotency-Key header is required and must contain 1 to 200 characters',
      { idempotencyKey: 'Expected a nonempty header with at most 200 characters' },
    );
  }
  return value.trim();
}

export class RecommendationApplyController {
  static async apply(req: Request, res: Response) {
    const revision = await RecommendationApplyService.apply(
      req.params.id as string,
      req.user!.id,
      req.body,
      idempotencyKey(req),
    );
    res.json({ data: revision, error: null });
  }

  static async history(req: Request, res: Response) {
    const revisions = await RecommendationApplyService.listRevisions(
      req.params.id as string,
      req.user!.id,
    );
    res.json({ data: revisions, error: null });
  }
}
