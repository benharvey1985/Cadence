import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { adminAuth } from '../middleware/admin-auth';
import { UserController } from '../controllers/user.controller';

const router = Router();

// All routes require authentication + admin
router.use(authenticate, adminAuth);

router.get('/', UserController.list);
router.put('/:id/toggle-active', UserController.toggleActive);
router.delete('/:id', UserController.delete);

export default router;
