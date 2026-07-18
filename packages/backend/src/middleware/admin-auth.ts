import type { Request, Response, NextFunction } from 'express';
import { AppError } from './error.middleware';

/**
 * Middleware that checks if the authenticated user has admin privileges.
 * Must be used after the `authenticate` middleware.
 */
export async function adminAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user?.isAdmin) {
    throw new AppError(403, 'FORBIDDEN', 'Admin access required');
  }
  next();
}
