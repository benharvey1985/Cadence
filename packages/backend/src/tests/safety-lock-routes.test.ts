import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

const { mockGetActive, mockClear, mockVerifyAccessToken } = vi.hoisted(() => ({
  mockGetActive: vi.fn(),
  mockClear: vi.fn(),
  mockVerifyAccessToken: vi.fn(),
}));

vi.mock('../services/safety-lock.service', () => ({
  SafetyLockService: {
    getActive: mockGetActive,
    clear: mockClear,
  },
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, () => {
    port = (server.address() as AddressInfo).port;
    resolve();
  }));
});

afterAll(() => server?.close());

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`http://localhost:${port}${path}`, init);
  return { status: response.status, body: await response.json() };
}

const planId = '550e8400-e29b-41d4-a716-446655440000';
const lockId = '550e8400-e29b-41d4-a716-446655440001';
const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };

describe('safety lock routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  it('returns the active lock for an owned plan', async () => {
    mockGetActive.mockResolvedValueOnce({ id: lockId, status: 'active' });
    const response = await api(`/api/plans/${planId}/safety-lock`, { headers });
    expect(response.status).toBe(200);
    expect(mockGetActive).toHaveBeenCalledWith(planId, 'user-1');
  });

  it('clears the specific lock with exact confirmation and optional note', async () => {
    mockClear.mockResolvedValueOnce({ id: lockId, status: 'cleared' });
    const response = await api(`/api/plans/${planId}/safety-lock/clear`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ lockId, confirmation: 'CLEAR_SAFETY_LOCK', note: 'Reviewed' }),
    });
    expect(response.status).toBe(200);
    expect(mockClear).toHaveBeenCalledWith(planId, lockId, 'user-1', 'Reviewed');
  });

  it('rejects an incorrect confirmation before calling the service', async () => {
    const response = await api(`/api/plans/${planId}/safety-lock/clear`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ lockId, confirmation: 'yes' }),
    });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('requires authentication', async () => {
    const response = await api(`/api/plans/${planId}/safety-lock`);
    expect(response.status).toBe(401);
    expect(mockGetActive).not.toHaveBeenCalled();
  });
});
