import { Router } from 'express';
import { CommentController } from '../controllers/comment.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createCommentSchema } from '../config/schemas';

const router = Router({ mergeParams: true });

router.use(authenticate);

router.get('/', CommentController.list);
router.post('/', validate(createCommentSchema), CommentController.create);
router.delete('/:id', CommentController.remove);

export default router;
