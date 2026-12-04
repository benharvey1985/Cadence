import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import { AppError } from '../middleware/error.middleware';

const { mockShare } = vi.hoisted(() => ({
  mockShare: vi.fn<(planId: string, userId: string, input: unknown) => any>(),
}));

vi.mock('../services/plan.service', () => ({
  PlanService: {
    create: vi.fn(),
    listByUser: vi.fn(),
    getWithSchedule: vi.fn(),
    getProgressStats: vi.fn(),
    getProjection: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    duplicate: vi.fn(),
    share: mockShare,
  },
}));

const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

let server: Server;
let port: number;

const baseUrl = (): string => `http://localhost:${port}`;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => {
      port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
});

afterAll(() => {
  server?.close();
});

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

const authHeader = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };
const shareBody = JSON.stringify({ recipientEmail: 'friend@example.com' });

describe('POST /api/plans/:id/share', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  it('returns 401 without auth token', async () => {
    const res = await api('/api/plans/plan-1/share', { method: 'POST', body: shareBody });

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ data: null, error: { code: 'UNAUTHORIZED' } });
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('creates the shared copy and returns 201 with the new plan ID', async () => {
    mockShare.mockResolvedValueOnce('new-plan-id');

    const res = await api('/api/plans/plan-1/share', {
      method: 'POST',
      body: shareBody,
      headers: authHeader,
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { newPlanId: 'new-plan-id' }, error: null });
    expect(mockShare).toHaveBeenCalledWith('plan-1', 'user-1', { recipientEmail: 'friend@example.com' });
  });

  it('returns 400 for an invalid recipient email', async () => {
    const res = await api('/api/plans/plan-1/share', {
      method: 'POST',
      body: JSON.stringify({ recipientEmail: 'not-an-email' }),
      headers: authHeader,
    });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('returns 400 for unknown fields (strict schema)', async () => {
    const res = await api('/api/plans/plan-1/share', {
      method: 'POST',
      body: JSON.stringify({ recipientEmail: 'friend@example.com', userId: 'attacker' }),
      headers: authHeader,
    });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
    expect(mockShare).not.toHaveBeenCalled();
  });

  it('returns 404 when the plan is missing or not owned by the caller', async () => {
    mockShare.mockRejectedValueOnce(new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'));

    const res = await api('/api/plans/foreign-plan/share', {
      method: 'POST',
      body: shareBody,
      headers: authHeader,
    });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ data: null, error: { code: 'PLAN_NOT_FOUND' } });
  });

  it('returns 404 when the recipient is unknown or inactive', async () => {
    mockShare.mockRejectedValueOnce(new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient not found'));

    const res = await api('/api/plans/plan-1/share', {
      method: 'POST',
      body: shareBody,
      headers: authHeader,
    });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ data: null, error: { code: 'RECIPIENT_NOT_FOUND' } });
  });

  it('returns 400 when sharing with yourself', async () => {
    mockShare.mockRejectedValueOnce(new AppError(400, 'CANNOT_SHARE_WITH_SELF', 'Cannot share a plan with yourself'));

    const res = await api('/api/plans/plan-1/share', {
      method: 'POST',
      body: shareBody,
      headers: authHeader,
    });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ data: null, error: { code: 'CANNOT_SHARE_WITH_SELF' } });
  });
});
