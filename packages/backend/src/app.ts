import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { httpLogger } from './lib/logger';
import { env } from './config/env';
import routes from './routes';
import { errorHandler } from './middleware/error.middleware';

const app = express();

// Security headers
app.use(helmet());

// CORS (credentials: true needed for cookie-based auth)
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));

// Request logging
app.use(httpLogger);

// Cookie parsing
app.use(cookieParser());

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
