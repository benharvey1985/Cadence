import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { app } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { db, pool } from './db';

let server: ReturnType<typeof app.listen>;

async function start() {
  logger.info('Running database migrations...');
  try {
    await migrate(db, { migrationsFolder: path.resolve(__dirname, '..', 'migrations') });
    logger.info('Database migrations complete');
  } catch (err) {
    logger.error({ err }, 'Database migration failed');
    throw err;
  }

  server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ port: env.PORT, host: env.HOST }, 'Server started');
  });
}

start();

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received — shutting down gracefully');
  if (server) {
    server.close(() => {
      logger.info('HTTP server closed');
      pool.end().then(() => {
        logger.info('Database pool closed');
        process.exit(0);
      });
    });
  } else {
    logger.info('Server not yet started — exiting immediately');
    pool.end().then(() => process.exit(0));
  }
});

export { server };
