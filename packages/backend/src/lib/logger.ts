import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from '../config/env';

const isDev = env.NODE_ENV === 'development';

export const logger = pino({
  level: env.LOG_LEVEL,
  ...(isDev && {
    transport: {
      target: 'pino-pretty',
      options: { colorize: true },
    },
  }),
});

export const httpLogger = pinoHttp({
  logger,
  autoLogging: true,
});
