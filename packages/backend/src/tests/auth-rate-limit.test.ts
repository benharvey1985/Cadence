import { describe, expect, it } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { authRateLimit } from '../middleware/auth-rate-limit';

function call(req: Partial<Request>): { ok: boolean; status?: number } {
  try {
    authRateLimit(req as Request, {} as Response, (() => {}) as NextFunction);
    return { ok: true };
  } catch (error) {
    return { ok: false, status: (error as { statusCode?: number }).statusCode };
  }
}

describe('authRateLimit', () => {
  it('allows ten attempts then returns 429 for the same ip and email', () => {
    const req = { ip: '10.0.0.9', body: { email: 'Limit@Example.com' } } as Partial<Request>;
    for (let i = 0; i < 10; i += 1) {
      expect(call(req).ok).toBe(true);
    }
    const blocked = call(req);
    expect(blocked.ok).toBe(false);
    expect(blocked.status).toBe(429);
  });

  it('keeps counters per email', () => {
    const ip = '10.0.0.10';
    for (let i = 0; i < 10; i += 1) call({ ip, body: { email: 'a@x.test' } });
    expect(call({ ip, body: { email: 'a@x.test' } }).ok).toBe(false);
    expect(call({ ip, body: { email: 'b@x.test' } }).ok).toBe(true);
  });
});
