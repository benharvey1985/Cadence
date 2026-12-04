import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { authRateLimit } from '../middleware/auth-rate-limit';
import { registerSchema, loginSchema, refreshSchema, logoutSchema } from '../config/schemas';

const router = Router();

router.get('/me', authenticate, AuthController.me);
router.post('/register', authRateLimit, validate(registerSchema), AuthController.register);
router.post('/login', authRateLimit, validate(loginSchema), AuthController.login);
router.post('/refresh', authRateLimit, validate(refreshSchema), AuthController.refresh);
router.post('/logout', validate(logoutSchema), AuthController.logout);

export default router;
