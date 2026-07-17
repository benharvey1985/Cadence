import { Router } from 'express';
import { TemplateController } from '../controllers/template.controller';

const router = Router();

router.get('/', TemplateController.list);
router.get('/:id', TemplateController.getById);

export default router;
