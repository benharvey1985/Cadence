import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import { AppError } from '../middleware/error.middleware';

// ---------------------------------------------------------------------------
// Mock CelebrationService
// ---------------------------------------------------------------------------
const { mockListPending, mockMarkSeen } = vi.hoisted(() => ({
  mockListPending: vi.fn<(userId: string) => any>(),
  mockMarkSeen: vi.fn<(userId: string, id: string) => any>(),
}));

vi.mock('../services/celebration.service', () => ({
  CelebrationService: {
    listPending: mockListPending,
    markSeen: mockMarkSeen,
  },
}));

// ---------------------------------------------------------------------------
// Mock JWT (for authenticate middleware)
// ---------------------------------------------------------------------------
const { mockVerifyAccessToken } = vi.hoisted(() => ({
  mockVerifyAccessToken: vi.fn<(token: string) => any>(),
}));

vi.mock('../lib/jwt', () => ({
  verifyAccessToken: mockVerifyAccessToken,
  signAccessToken: vi.fn(),
  signRefreshToken: vi.fn(),
  verifyRefreshToken: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Test server setup
// ---------------------------------------------------------------------------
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

const pendingCelebration = {
  id: 'celebration-1',
  kind: 'streak',
  milestoneKey: 'streak:7',
  achievedOn: '2026-07-11',
  title: '7-day running streak',
  detail: 'Seven days in a row. Keep it going.',
  metadata: { streakDays: 7, threshold: 7 },
  seenAt: null,
};

describe('Celebration Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  describe('GET /api/celebrations', () => {
    it('returns 401 without auth token', async () => {
      const res = await api('/api/celebrations');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns pending celebrations for the authenticated user', async () => {
      mockListPending.mockResolvedValueOnce([pendingCelebration]);

      const res = await api('/api/celebrations', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: { pending: [pendingCelebration] },
        error: null,
      });
      expect(mockListPending).toHaveBeenCalledWith('user-1');
    });
  });

  describe('POST /api/celebrations/:id/seen', () => {
    it('returns 401 without auth token', async () => {
      const res = await api('/api/celebrations/celebration-1/seen', { method: 'POST' });

      expect(res.status).toBe(401);
      expect(mockMarkSeen).not.toHaveBeenCalled();
    });

    it('marks the celebration seen for the authenticated user', async () => {
      const seenAt = new Date('2026-07-11T12:00:00.000Z');
      mockMarkSeen.mockResolvedValueOnce({ id: 'celebration-1', seenAt });

      const res = await api('/api/celebrations/celebration-1/seen', {
        method: 'POST',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: { id: 'celebration-1', seenAt: seenAt.toISOString() },
        error: null,
      });
      expect(mockMarkSeen).toHaveBeenCalledWith('user-1', 'celebration-1');
    });

    it('returns 404 for a foreign or missing celebration', async () => {
      mockMarkSeen.mockRejectedValueOnce(
        new AppError(404, 'CELEBRATION_NOT_FOUND', 'Celebration not found'),
      );

      const res = await api('/api/celebrations/celebration-9/seen', {
        method: 'POST',
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'CELEBRATION_NOT_FOUND' },
      });
      expect(mockMarkSeen).toHaveBeenCalledWith('user-1', 'celebration-9');
    });
  });
});
