import { Router } from 'express';
import { FriendController } from '../controllers/friend.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { friendRequestSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);

router.post('/request', validate(friendRequestSchema), FriendController.request);
router.put('/:id/accept', FriendController.accept);
router.put('/:id/reject', FriendController.reject);
router.get('/', FriendController.list);
router.get('/pending', FriendController.listPending);
router.delete('/:id', FriendController.unfriend);

export default router;
