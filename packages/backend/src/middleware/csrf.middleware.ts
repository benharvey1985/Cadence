import type { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from './error.middleware';

// Pure so the concrete-origin branch is unit-testable: env.CORS_ORIGIN is parsed
// once at import and the HTTP tests run with the '*' default.
export function isOriginAllowed(origin: string | undefined, configuredOrigin: string): boolean {
  if (!origin) return true;
  if (configuredOrigin === '*') return true;
  return origin === configuredOrigin;
}

// Defence in depth for the two cookie-authenticated endpoints. SameSite=Lax is
// the browser half; this rejects the requests a browser marks as cross-site.
export function sameSiteRequest(req: Request, _res: Response, next: NextFunction): void {
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    throw new AppError(403, 'CSRF_REJECTED', 'Cross-site request rejected');
  }
  if (!isOriginAllowed(req.headers.origin, env.CORS_ORIGIN)) {
    throw new AppError(403, 'CSRF_REJECTED', 'Request origin is not allowed');
  }
  next();
}
