import { Router } from 'express';
import { db } from '../db';
import { sql } from 'drizzle-orm';
import { isMaintenance } from '../lib/maintenance';
import { recordDbProbe } from '../lib/metrics';

const router = Router();

router.get('/', async (_req, res) => {
  let dbStatus = 'connected';
  const started = performance.now();
  try {
    await db.execute(sql`SELECT 1`);
    recordDbProbe(true, performance.now() - started);
  } catch {
    recordDbProbe(false, performance.now() - started);
    dbStatus = 'error';
  }

  res.status(dbStatus === 'connected' ? 200 : 503).json({
    data: {
      status: dbStatus === 'connected' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      db: dbStatus,
      uptime: process.uptime(),
      // Always present so an omitted field can never be mistaken for "normal".
      mode: isMaintenance() ? 'maintenance' : 'normal',
    },
    error: null,
  });
});

export default router;
