import { Router } from 'express';
import { MessageController } from '../controllers/message.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { sendMessageSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);

router.get('/conversations', MessageController.getConversations);
router.get('/:userId', MessageController.getThread);
router.post('/', validate(sendMessageSchema), MessageController.send);
router.put('/:id/read', MessageController.markRead);

export default router;
