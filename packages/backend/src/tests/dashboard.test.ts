import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock DashboardService
// ---------------------------------------------------------------------------
const { mockGetDashboardData } = vi.hoisted(() => ({
  mockGetDashboardData: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/dashboard.service', () => ({
  DashboardService: {
    getDashboardData: mockGetDashboardData,
    getPersonalRecords: vi.fn(),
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
// Mock dashboard data shape
// ---------------------------------------------------------------------------
const mockDashboardData = {
  monthlyMileage: [{ month: '2026-07', totalDistance: 120.5, runCount: 12 }],
  paceTrend: [{ week: '2026-W30', avgPace: 5.45, runCount: 3 }],
  currentStreak: 5,
  recentActivity: [
    {
      id: 'log-1',
      date: '2026-07-18',
      distanceKm: '10.5',
      durationMinutes: 55,
      perceivedEffort: 7,
      notes: 'Felt strong',
      pace: 5.24,
      routeName: null,
    },
  ],
  personalRecords: [
    { targetDistance: 10, distanceKm: '10.2', durationMinutes: 52, pace: 5.10, date: '2026-07-15' },
  ],
  weeklyTotal: 25.3,
};

// ---------------------------------------------------------------------------
// Dashboard route tests
// ---------------------------------------------------------------------------
describe('Dashboard Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  // --- DASH-01: Monthly mileage ---
  describe('GET /api/dashboard - monthly mileage', () => {
    it('returns monthly mileage data', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.monthlyMileage).toBeDefined();
      expect(res.body.data.monthlyMileage).toHaveLength(1);
      expect(res.body.data.monthlyMileage[0]).toMatchObject({
        month: '2026-07',
        totalDistance: 120.5,
        runCount: 12,
      });
    });
  });

  // --- DASH-02: Pace trend ---
  describe('GET /api/dashboard - pace trend', () => {
    it('returns pace trend data', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.paceTrend).toBeDefined();
      expect(res.body.data.paceTrend).toHaveLength(1);
      expect(res.body.data.paceTrend[0]).toMatchObject({
        week: '2026-W30',
        avgPace: 5.45,
        runCount: 3,
      });
    });
  });

  // --- DASH-03: Running streak ---
  describe('GET /api/dashboard - running streak', () => {
    it('returns current streak number', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.currentStreak).toBe(5);
    });
  });

  // --- DASH-04: Recent activity ---
  describe('GET /api/dashboard - recent activity', () => {
    it('returns recent activity list', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.recentActivity).toBeDefined();
      expect(res.body.data.recentActivity).toHaveLength(1);
      expect(res.body.data.recentActivity[0]).toMatchObject({
        id: 'log-1',
        date: '2026-07-18',
        distanceKm: '10.5',
        durationMinutes: 55,
        pace: 5.24,
      });
    });
  });

  // --- WRK-04 / DASH-05: Personal records ---
  describe('GET /api/dashboard - personal records', () => {
    it('returns personal records for standard distances', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.personalRecords).toBeDefined();
      expect(res.body.data.personalRecords).toHaveLength(1);
      expect(res.body.data.personalRecords[0]).toMatchObject({
        targetDistance: 10,
        distanceKm: '10.2',
        pace: 5.10,
      });
    });
  });

  // --- Auth check ---
  describe('GET /api/dashboard - auth', () => {
    it('returns 401 without auth token', async () => {
      const res = await api('/api/dashboard');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- ALL: Response shape ---
  describe('GET /api/dashboard - response shape', () => {
    it('returns all 6 metric sections in the response', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      const res = await api('/api/dashboard', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        data: {
          monthlyMileage: expect.any(Array),
          paceTrend: expect.any(Array),
          currentStreak: expect.any(Number),
          recentActivity: expect.any(Array),
          personalRecords: expect.any(Array),
          weeklyTotal: expect.any(Number),
        },
        error: null,
      });
    });

    it('calls getDashboardData with authenticated user id', async () => {
      mockGetDashboardData.mockResolvedValueOnce(mockDashboardData);

      await api('/api/dashboard', { headers: authHeader });

      expect(mockGetDashboardData).toHaveBeenCalledWith('user-1');
    });
  });
});
