import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { httpLogger } from './lib/logger';
import { maintenanceGuard } from './lib/maintenance';
import { normalizePath, recordHttp } from './lib/metrics';
import { env } from './config/env';
import routes from './routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();

// Security headers
app.use(helmet());

// CORS
app.use(cors({ origin: env.CORS_ORIGIN }));

// Request logging
app.use(httpLogger);

// HTTP metrics: record on finish so the middleware can never alter a response.
// Mounted before the guard so maintenance 503s are counted too. The class is
// captured pre-routing: Express rewrites req.url inside a mounted router, and
// 'finish' can fire before it restores the original path.
app.use((req, res, next) => {
  const path = req.path;
  if (path === '/api/metrics') {
    next();
    return;
  }
  const started = performance.now();
  res.on('finish', () => {
    recordHttp(normalizePath(path), res.statusCode, performance.now() - started);
  });
  next();
});


// Maintenance mode: after logging so 503s are visible, before body parsing so
// an oversized/malformed body is never read during a restore.
app.use(maintenanceGuard);

// JSON body parsing
app.use(express.json());

// Routes
app.use('/api', routes);

// Serve SPA in production (if web dist exists — e.g., may be absent in Docker dev)
const webDistPath = path.join(__dirname, '../../web/dist');
if (env.NODE_ENV === 'production' && fs.existsSync(webDistPath)) {
  app.use(express.static(webDistPath));
  app.get('/{*path}', (_req, res) => {
    res.sendFile(path.join(webDistPath, 'index.html'));
  });
}

// Error handler — MUST be last
app.use(errorHandler);

export { app };
