import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import templateRouter from './template.routes';
import planRouter from './plan.routes';
import workoutRouter from './workout-log.routes';
import dashboardRouter from './dashboard.routes';
import syncRouter from './sync.routes';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/templates', templateRouter);
router.use('/plans', planRouter);
router.use('/workouts', workoutRouter);
router.use('/dashboard', dashboardRouter);
router.use('/sync', syncRouter);

export default router;
