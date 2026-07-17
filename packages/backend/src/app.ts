import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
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

// Error handler — MUST be last
app.use(errorHandler);

export { app };
