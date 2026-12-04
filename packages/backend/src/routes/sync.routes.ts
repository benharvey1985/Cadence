import { Router } from 'express';
import { SyncController } from '../controllers/sync.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { syncRequestSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);
router.post('/', validate(syncRequestSchema), SyncController.sync);

export default router;
