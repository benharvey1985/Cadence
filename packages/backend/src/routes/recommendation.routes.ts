import { Router, type NextFunction, type Request, type Response } from 'express';
import { RecommendationController } from '../controllers/recommendation.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

router.get('/:id/recommendation', noStore, authenticate, RecommendationController.get);

export default router;
