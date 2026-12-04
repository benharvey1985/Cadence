import { Router, type NextFunction, type Request, type Response } from 'express';
import { applyRecommendationSchema } from '../config/schemas';
import { RecommendationApplyController } from '../controllers/recommendation-apply.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';

const router = Router();

function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

router.post(
  '/:id/recommendation/apply',
  noStore,
  authenticate,
  validate(applyRecommendationSchema),
  RecommendationApplyController.apply,
);

router.get('/:id/revisions', noStore, authenticate, RecommendationApplyController.history);

export default router;
