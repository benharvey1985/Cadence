import type { Request, Response, NextFunction } from 'express';
import { AppError } from './error.middleware';

// Small, dependency-free guard for the unauthenticated auth endpoints.
// In-memory is enough: one process, and a restart clearing counters is fine.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const MAX_KEYS = 5000;

const attempts = new Map<string, { count: number; resetAt: number }>();

function prune(now: number): void {
  if (attempts.size < MAX_KEYS) return;
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}

export function authRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const key = `${req.ip ?? 'unknown'}:${email}`;
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    prune(now);
    next();
    return;
  }

  if (entry.count >= MAX_ATTEMPTS) {
    throw new AppError(429, 'RATE_LIMITED', 'Too many attempts; try again later');
  }

  entry.count += 1;
  next();
}
