import { app } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { pool } from './db';
import { pruneTombstones } from './services/sync-tombstone.service';

const server = app.listen(env.PORT, env.HOST, () => {
  logger.info({ port: env.PORT, host: env.HOST }, 'Server started');

  // Age-only maintenance: never block startup, never run inside a request.
  pruneTombstones()
    .then((removed) => logger.info({ removed }, 'Pruned expired sync tombstones'))
    .catch((error) => logger.warn({ err: error }, 'Sync tombstone prune failed'));
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received — shutting down gracefully');
  server.close(() => {
    logger.info('HTTP server closed');
    pool.end().then(() => {
      logger.info('Database pool closed');
      process.exit(0);
    });
  });
});

export { server };
