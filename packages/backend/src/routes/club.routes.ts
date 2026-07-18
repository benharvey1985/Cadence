import { Router } from 'express';
import { ClubController } from '../controllers/club.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createClubSchema, updateClubSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);

router.post('/', validate(createClubSchema), ClubController.create);
router.get('/', ClubController.list);
router.get('/:id', ClubController.getById);
router.put('/:id', validate(updateClubSchema), ClubController.update);
router.delete('/:id', ClubController.remove);
router.post('/:id/members', ClubController.join);
router.delete('/:id/members/:userId', ClubController.removeMember);
router.get('/:id/leaderboard', ClubController.leaderboard);

export default router;
