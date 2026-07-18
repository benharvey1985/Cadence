import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import { httpLogger } from './lib/logger';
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

// JSON body parsing
app.use(express.json());

// Routes
app.use('/api', routes);

// Serve SPA in production
if (env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../../web/dist')));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, '../../web/dist/index.html'));
  });
}

// Error handler — MUST be last
app.use(errorHandler);

export { app };
