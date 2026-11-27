import { Router } from 'express';
import healthRouter from './health.routes';
import authRouter from './auth.routes';
import templateRouter from './template.routes';
import planRouter from './plan.routes';
import recommendationRouter from './recommendation.routes';
import safetyLockRouter from './safety-lock.routes';
import workoutRouter from './workout-log.routes';
import dashboardRouter from './dashboard.routes';
import syncRouter from './sync.routes';
import clubRouter from './club.routes';
import friendRouter from './friend.routes';
import feedRouter from './feed.routes';
import commentRouter from './comment.routes';
import messageRouter from './message.routes';
import userRouter from './user.routes';
import adminRouter from './admin.routes';

const router = Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/templates', templateRouter);
router.use('/plans', recommendationRouter);
router.use('/plans', planRouter);
router.use('/plans', safetyLockRouter);
router.use('/workouts', workoutRouter);
router.use('/dashboard', dashboardRouter);
router.use('/sync', syncRouter);
router.use('/clubs', clubRouter);
router.use('/friends', friendRouter);
router.use('/feed', feedRouter);
router.use('/workouts/:workoutLogId/comments', commentRouter);
router.use('/messages', messageRouter);
router.use('/admin/users', userRouter);
router.use('/admin', adminRouter);

export default router;
