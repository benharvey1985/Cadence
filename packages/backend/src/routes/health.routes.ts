import { Router } from 'express';
import { db } from '../db';
import { sql } from 'drizzle-orm';

const router = Router();

router.get('/health', async (_req, res) => {
  let dbStatus = 'connected';
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    dbStatus = 'error';
  }

  res.json({
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
      db: dbStatus,
      uptime: process.uptime(),
    },
    error: null,
  });
});

export default router;
