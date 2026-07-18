import { Router } from 'express';
import { FeedController } from '../controllers/feed.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

router.get('/', FeedController.getFeed);

export default router;
