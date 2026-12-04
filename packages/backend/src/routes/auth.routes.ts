import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { authRateLimit } from '../middleware/auth-rate-limit';
import { sameSiteRequest } from '../middleware/csrf.middleware';
import { registerSchema, loginSchema, refreshSchema, logoutSchema } from '../config/schemas';

const router = Router();

router.get('/me', authenticate, AuthController.me);
router.post('/register', authRateLimit, validate(registerSchema), AuthController.register);
router.post('/login', authRateLimit, validate(loginSchema), AuthController.login);
// No authRateLimit: this is the web bootstrap call, so a reload must not log out.
router.post('/refresh', sameSiteRequest, validate(refreshSchema.optional()), AuthController.refresh);
router.post('/logout', sameSiteRequest, validate(logoutSchema.optional()), AuthController.logout);

export default router;
