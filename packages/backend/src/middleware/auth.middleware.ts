import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../lib/jwt';
import { AppError } from './error.middleware';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : req.cookies?.accessToken;

  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid authorization header');
  }

  try {
    const payload = await verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email, name: payload.name, isAdmin: payload.isAdmin };
    next();
  } catch {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Access token expired or invalid');
  }
}
