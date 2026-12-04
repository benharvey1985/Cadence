import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { env } from '../config/env';
import { logger } from '../lib/logger';

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  // Bound the readiness probe: without this a blackholed/overloaded Postgres
  // leaves /api/health pending forever instead of returning 503.
  connectionTimeoutMillis: 5000,
});

// Without this listener an idle client error (e.g. Postgres restart) is an
// unhandled 'error' event and terminates the process before a 503 can be served.
pool.on('error', (err) => {
  logger.error({ err }, 'idle database client error');
});

export const db = drizzle({ client: pool, schema });

export { pool };
