import { join } from 'node:path';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from '../config/env';
import { createRotatingFileStream } from './rotating-file-stream';

const isDev = env.NODE_ENV === 'development';
const LOG_ROTATE_BYTES = 10 * 1024 * 1024;

// The rotating file sink makes request logs durable, so secrets that pino-http
// serializes into `req`/`res` must be censored before they reach disk.
export const LOG_REDACT = {
  paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  censor: '[redacted]',
};

function buildLogger(): pino.Logger {
  // pino throws when `transport` and `stream` are both set (RESEARCH Pitfall 5),
  // so development keeps the pretty transport and production gets the streams.
  if (isDev) {
    return pino({
      level: env.LOG_LEVEL,
      redact: LOG_REDACT,
      transport: {
        target: 'pino-pretty',
        options: { colorize: true },
      },
    });
  }

  if (env.NODE_ENV === 'production') {
    const rotating = createRotatingFileStream(join(env.LOG_DIR, 'cadence.log'), LOG_ROTATE_BYTES);
    if (rotating) {
      // pino.multistream never listens for 'error' on a user-supplied stream, so
      // an unhandled 'error' event aborts the process (CR-01). The stream itself
      // swallows write failures; this listener is the last-resort guard.
      rotating.on('error', (err: Error) => {
        process.stdout.write(
          `${JSON.stringify({ level: 'warn', msg: `log file stream error: ${err.message}` })}\n`,
        );
      });

      // pino 10 only accepts a destination as the second argument; a `stream`
      // key inside the options object is ignored and logs silently go to
      // stdout alone (verified against pino 10.3.1).
      return pino(
        { level: env.LOG_LEVEL, redact: LOG_REDACT },
        pino.multistream([
          { level: env.LOG_LEVEL, stream: process.stdout },
          { level: env.LOG_LEVEL, stream: rotating },
        ]),
      );
    }

    // Not writable: stay stdout-only rather than crash the process at import.
    process.stdout.write(
      `${JSON.stringify({
        level: 'warn',
        msg: `LOG_DIR ${env.LOG_DIR} is not writable; logging to stdout only`,
      })}\n`,
    );
  }

  return pino({ level: env.LOG_LEVEL, redact: LOG_REDACT });
}

export const logger = buildLogger();

export const httpLogger = pinoHttp({
  logger,
  autoLogging: true,
});
