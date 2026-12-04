import { Router } from 'express';
import { SafetyLockController } from '../controllers/safety-lock.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { clearSafetyLockSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);
router.get('/:id/safety-lock', SafetyLockController.getActive);
router.post('/:id/safety-lock/clear', validate(clearSafetyLockSchema), SafetyLockController.clear);

export default router;
