import { Router } from 'express';
import { getMetrics } from '../lib/metrics';

const router = Router();

// Public by design (D-13): aggregate signals only, no authentication.
router.get('/', (_req, res) => {
  res.json({ data: getMetrics(), error: null });
});

export default router;
