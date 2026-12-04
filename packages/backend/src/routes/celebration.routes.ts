import { Router } from 'express';
import { CelebrationController } from '../controllers/celebration.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);
router.get('/', CelebrationController.list);
router.post('/:id/seen', CelebrationController.markSeen);

export default router;
