import { Router } from 'express';
import { PlanController } from '../controllers/plan.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createPlanSchema, updatePlanSchema, sharePlanSchema } from '../config/schemas';

const router = Router();

router.use(authenticate); // All plan routes require auth
router.post('/', validate(createPlanSchema), PlanController.create);
router.get('/', PlanController.list);
router.get('/:id/progress', PlanController.progress);
router.get('/:id/projection', PlanController.projection);
router.get('/:id', PlanController.getById);
router.put('/:id', validate(updatePlanSchema), PlanController.update);
router.delete('/:id', PlanController.remove);
router.post('/:id/duplicate', PlanController.duplicate);
router.post('/:id/share', validate(sharePlanSchema), PlanController.share);

export default router;
