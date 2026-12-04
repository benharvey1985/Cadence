import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock SyncService
// ---------------------------------------------------------------------------
const { mockSync } = vi.hoisted(() => ({
  mockSync: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/sync.service', () => ({
  SyncService: {
    sync: mockSync,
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
  return { status: res.status, headers: res.headers, body };
}

const authHeader = { 'Content-Type': 'application/json', Authorization: 'Bearer valid-test-token' };

// ---------------------------------------------------------------------------
// Sync route tests
// ---------------------------------------------------------------------------
describe('Sync Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  // --- SYNC-01: Auth required ---
  describe('POST /api/sync - auth', () => {
    it('returns 401 without auth token', async () => {
      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: null, changes: null }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- SYNC-02: Pull (initial sync) ---
  describe('POST /api/sync - pull', () => {
    it('returns sync data with all 4 table sections', async () => {
      const mockPullResult = {
        changes: {
          workout_logs: { created: [], updated: [], deleted: [] },
          plans: { created: [], updated: [], deleted: [] },
          plan_weeks: { created: [], updated: [], deleted: [] },
          plan_workouts: { created: [], updated: [], deleted: [] },
        },
        timestamp: '2026-07-18T12:00:00.000Z',
      };
      mockSync.mockResolvedValueOnce(mockPullResult);

      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: null, changes: null }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockPullResult, error: null });
      expect(mockSync).toHaveBeenCalledWith(null, null, 'user-1');
    });

    it('returns sync data filtered by lastPulledAt', async () => {
      const mockPullResult = {
        changes: {
          workout_logs: { created: [{ id: 'log-1', distanceKm: '10.5' }], updated: [], deleted: [] },
          plans: { created: [], updated: [], deleted: [] },
          plan_weeks: { created: [], updated: [], deleted: [] },
          plan_workouts: { created: [], updated: [], deleted: [] },
        },
        timestamp: '2026-07-18T12:00:00.000Z',
      };
      mockSync.mockResolvedValueOnce(mockPullResult);

      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: '2026-07-17T00:00:00.000Z', changes: null }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.changes.workout_logs.created).toHaveLength(1);
      expect(mockSync).toHaveBeenCalledWith('2026-07-17T00:00:00.000Z', null, 'user-1');
    });
  });

  // --- SYNC-03: Push ---
  describe('POST /api/sync - push', () => {
    it('processes pushed changes and returns updated data', async () => {
      const pushChanges = {
        workout_logs: {
          created: [
            { id: 'new-log-1', date: '2026-07-18', distanceKm: '10.5', durationMinutes: 55 },
          ],
          updated: [],
          deleted: [],
        },
      };

      const mockPullResult = {
        changes: {
          workout_logs: { created: [{ id: 'new-log-1' }], updated: [], deleted: [] },
          plans: { created: [], updated: [], deleted: [] },
          plan_weeks: { created: [], updated: [], deleted: [] },
          plan_workouts: { created: [], updated: [], deleted: [] },
        },
        timestamp: '2026-07-18T12:05:00.000Z',
      };
      mockSync.mockResolvedValueOnce(mockPullResult);

      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: null, changes: pushChanges }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(mockSync).toHaveBeenCalledWith(null, pushChanges, 'user-1');
    });
  });

  // --- SYNC-04: Full sync (push + pull) ---
  describe('POST /api/sync - full sync cycle', () => {
    it('handles push and returns pull with created records visible', async () => {
      const pushChanges = {
        workout_logs: {
          created: [{ id: 'offline-log-1', date: '2026-07-18', distanceKm: '5.0', durationMinutes: 30 }],
          updated: [],
          deleted: [],
        },
      };

      const mockPullResult = {
        changes: {
          workout_logs: { created: [{ id: 'offline-log-1', date: '2026-07-18', distanceKm: '5.0', durationMinutes: 30 }], updated: [], deleted: [] },
          plans: { created: [], updated: [], deleted: [] },
          plan_weeks: { created: [], updated: [], deleted: [] },
          plan_workouts: { created: [], updated: [], deleted: [] },
        },
        timestamp: '2026-07-18T12:10:00.000Z',
      };
      mockSync.mockResolvedValueOnce(mockPullResult);

      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: null, changes: pushChanges }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data.changes.workout_logs.created).toHaveLength(1);
      expect(res.body.data.changes.workout_logs.created[0]).toMatchObject({
        id: 'offline-log-1',
        distanceKm: '5.0',
      });
    });
  });

  // --- SYNC-05: Strict request validation ---
  describe('POST /api/sync - request validation', () => {
    it.each([
      ['invalid lastPulledAt', { lastPulledAt: 'not-a-date', changes: null }],
      ['unknown request field', { lastPulledAt: null, changes: null, extra: true }],
      ['non-record changes', { lastPulledAt: null, changes: [] }],
      ['missing change arrays', { lastPulledAt: null, changes: { workout_logs: {} } }],
      ['malformed created array', { lastPulledAt: null, changes: { workout_logs: { created: {}, updated: [], deleted: [] } } }],
      ['malformed record entry', { lastPulledAt: null, changes: { workout_logs: { created: [1], updated: [], deleted: [] } } }],
      ['malformed deleted array', { lastPulledAt: null, changes: { workout_logs: { created: [], updated: [], deleted: [1] } } }],
      ['unknown change field', { lastPulledAt: null, changes: { workout_logs: { created: [], updated: [], deleted: [], extra: true } } }],
      ['unknown table', { lastPulledAt: null, changes: { unknown_table: { created: [], updated: [], deleted: [] } } }],
    ])('returns 400 for %s without calling the service', async (_name, payload) => {
      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ data: null, error: { code: 'VALIDATION_ERROR' } });
      expect(mockSync).not.toHaveBeenCalled();
    });

    it('keeps Date-parse-compatible lastPulledAt strings valid', async () => {
      mockSync.mockResolvedValueOnce({ changes: {}, timestamp: '2026-07-18T12:00:00.000Z' });
      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: 'July 17, 2026', changes: null }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(mockSync).toHaveBeenCalledWith('July 17, 2026', null, 'user-1');
    });
  });

  // --- SYNC-06: Response shape ---
  describe('POST /api/sync - response shape', () => {
    it('returns all 4 table sections in changes', async () => {
      const mockPullResult = {
        changes: {
          workout_logs: { created: [], updated: [], deleted: [] },
          plans: { created: [], updated: [], deleted: [] },
          plan_weeks: { created: [], updated: [], deleted: [] },
          plan_workouts: { created: [], updated: [], deleted: [] },
        },
        timestamp: '2026-07-18T12:00:00.000Z',
      };
      mockSync.mockResolvedValueOnce(mockPullResult);

      const res = await api('/api/sync', {
        method: 'POST',
        body: JSON.stringify({ lastPulledAt: null, changes: null }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        changes: {
          workout_logs: expect.objectContaining({ created: expect.any(Array), updated: expect.any(Array), deleted: expect.any(Array) }),
          plans: expect.objectContaining({ created: expect.any(Array), updated: expect.any(Array), deleted: expect.any(Array) }),
          plan_weeks: expect.objectContaining({ created: expect.any(Array), updated: expect.any(Array), deleted: expect.any(Array) }),
          plan_workouts: expect.objectContaining({ created: expect.any(Array), updated: expect.any(Array), deleted: expect.any(Array) }),
        },
        timestamp: expect.any(String),
      });
    });
  });
});
