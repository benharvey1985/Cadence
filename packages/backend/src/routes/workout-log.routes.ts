import { Router } from 'express';
import { WorkoutLogController } from '../controllers/workout-log.controller';
import { validate } from '../middleware/validate.middleware';
import { authenticate } from '../middleware/auth.middleware';
import { createWorkoutLogSchema, updateWorkoutLogSchema } from '../config/schemas';

const router = Router();

router.use(authenticate);
router.post('/', validate(createWorkoutLogSchema), WorkoutLogController.create);
router.get('/weekly', WorkoutLogController.getWeekly);
router.get('/:id', WorkoutLogController.getById);
router.put('/:id', validate(updateWorkoutLogSchema), WorkoutLogController.update);
router.delete('/:id', WorkoutLogController.remove);

export default router;
