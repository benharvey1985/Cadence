import type { Request, Response, NextFunction } from 'express';

// In-memory only: a single-process container clears maintenance on restart by
// construction, which is exactly the D-02 contract (no cleanup code needed).
let maintaining = false;

export function isMaintenance(): boolean {
  return maintaining;
}

export function setMaintenance(on: boolean): void {
  maintaining = on;
}

// Health and metrics stay reachable because an operator (and Docker) must be
// able to see what the instance is doing during a restore.
const ALWAYS_ALLOWED = new Set(['/api/health', '/api/metrics']);
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function maintenanceGuard(req: Request, res: Response, next: NextFunction): void {
  if (!maintaining || ALWAYS_ALLOWED.has(req.path) || SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  res.status(503).json({
    data: null,
    error: {
      code: 'MAINTENANCE',
      message: 'Restore in progress; writes are disabled until the process restarts',
    },
  });
}
