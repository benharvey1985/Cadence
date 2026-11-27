import type { Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import { RecommendationService } from '../services/recommendation.service';

export class RecommendationController {
  static async get(req: Request, res: Response) {
    const requestedAsOf = req.query.asOf;
    if (requestedAsOf !== undefined && typeof requestedAsOf !== 'string') {
      throw new AppError(400, 'INVALID_AS_OF_DATE', 'asOf must be a single UTC date (YYYY-MM-DD)');
    }
    const asOfDate = requestedAsOf ?? new Date().toISOString().slice(0, 10);
    const recommendation = await RecommendationService.getRecommendation(
      req.params.id as string,
      req.user!.id,
      asOfDate,
    );
    res.json({ data: recommendation, error: null });
  }
}
