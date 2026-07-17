import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import templateRouter from './template.routes';
import planRouter from './plan.routes';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/templates', templateRouter);
router.use('/plans', planRouter);

export default router;
