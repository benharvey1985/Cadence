import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import { adminAuth } from '../middleware/admin-auth';
import { AdminController } from '../controllers/admin.controller';

const router = Router();

// All admin routes require authentication + admin role
router.use(authenticate, adminAuth);

router.get('/health', AdminController.health);
router.post('/backup', AdminController.createBackup);
router.get('/backups', AdminController.listBackups);
router.get('/logs', AdminController.getLogs);

export default router;
