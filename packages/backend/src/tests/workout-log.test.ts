import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock WorkoutLogService
// ---------------------------------------------------------------------------
const { mockCreate, mockUpdate, mockDelete, mockGetById, mockGetWeeklyView } = vi.hoisted(() => ({
  mockCreate: vi.fn<(data: any) => any>(),
  mockUpdate: vi.fn<(data: any) => any>(),
  mockDelete: vi.fn<(data: any) => any>(),
  mockGetById: vi.fn<(data: any) => any>(),
  mockGetWeeklyView: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/workout-log.service', () => ({
  WorkoutLogService: {
    create: mockCreate,
    update: mockUpdate,
    delete: mockDelete,
    getById: mockGetById,
    getWeeklyView: mockGetWeeklyView,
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
// Workout log route tests
// ---------------------------------------------------------------------------
describe('Workout Log Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  // --- WRK-01: Create workout log ---
  describe('POST /api/workouts', () => {
    const validPayload = {
      date: '2026-07-20',
      distanceKm: 10.5,
      durationMinutes: 55,
      perceivedEffort: 7,
      notes: 'Felt strong',
    };

    it('creates workout log and returns 201 with response envelope', async () => {
      const mockResult = { id: 'log-uuid-1', ...validPayload, userId: 'user-1', planWorkoutId: null };
      mockCreate.mockResolvedValueOnce(mockResult);

      const res = await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify(validPayload),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: mockResult, error: null });
      expect(mockCreate).toHaveBeenCalledWith('user-1', validPayload);
    });

    it('returns 400 for empty body', async () => {
      const res = await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });

    it('returns 401 without auth token', async () => {
      const res = await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns 400 for invalid distance (negative)', async () => {
      const res = await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, distanceKm: -5 }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });
  });

  // --- WRK-02: Update workout log ---
  describe('PUT /api/workouts/:id', () => {
    it('updates workout log and returns 200', async () => {
      const updatedLog = {
        id: 'log-uuid-1',
        date: '2026-07-20',
        distanceKm: '11.0',
        durationMinutes: 58,
        perceivedEffort: 8,
        notes: 'Adjusted effort',
        userId: 'user-1',
      };
      mockUpdate.mockResolvedValueOnce(updatedLog);

      const res = await api('/api/workouts/log-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ notes: 'Adjusted effort', perceivedEffort: 8 }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: updatedLog, error: null });
      expect(mockUpdate).toHaveBeenCalledWith('log-uuid-1', 'user-1', { notes: 'Adjusted effort', perceivedEffort: 8 });
    });

    it('returns 404 for nonexistent workout log', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockUpdate.mockRejectedValueOnce(
        new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found'),
      );

      const res = await api('/api/workouts/nonexistent-id', {
        method: 'PUT',
        body: JSON.stringify({ notes: 'Updated' }),
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'WORKOUT_LOG_NOT_FOUND', message: 'Workout log not found' },
      });
    });
  });

  // --- WRK-02: Delete workout log ---
  describe('DELETE /api/workouts/:id', () => {
    it('deletes workout log and returns 200 with message', async () => {
      mockDelete.mockResolvedValueOnce(undefined);

      const res = await api('/api/workouts/log-uuid-1', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { message: 'Workout log deleted' }, error: null });
      expect(mockDelete).toHaveBeenCalledWith('log-uuid-1', 'user-1');
    });

    it('returns 404 for nonexistent workout log', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockDelete.mockRejectedValueOnce(
        new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found'),
      );

      const res = await api('/api/workouts/nonexistent-id', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'WORKOUT_LOG_NOT_FOUND', message: 'Workout log not found' },
      });
    });
  });

  // --- WRK-03: Get workout log by ID ---
  describe('GET /api/workouts/:id', () => {
    it('returns 200 with single workout log', async () => {
      const mockLog = {
        id: 'log-uuid-1',
        userId: 'user-1',
        planWorkoutId: null,
        date: '2026-07-20',
        distanceKm: '10.50',
        durationMinutes: 55,
        perceivedEffort: 7,
        notes: 'Felt strong',
        heartRateAvg: null,
        heartRateMax: null,
        elevationGain: null,
        temperature: null,
        weatherConditions: null,
        routeName: null,
        shoes: null,
        createdAt: '2026-07-20T00:00:00.000Z',
        updatedAt: '2026-07-20T00:00:00.000Z',
      };
      mockGetById.mockResolvedValueOnce(mockLog);

      const res = await api('/api/workouts/log-uuid-1', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockLog, error: null });
      expect(mockGetById).toHaveBeenCalledWith('log-uuid-1', 'user-1');
    });

    it('returns 404 for nonexistent workout log', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockGetById.mockRejectedValueOnce(
        new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found'),
      );

      const res = await api('/api/workouts/nonexistent-id', { headers: authHeader });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'WORKOUT_LOG_NOT_FOUND', message: 'Workout log not found' },
      });
    });
  });

  // --- WRK-03 / WEEK-01: Weekly view ---
  describe('GET /api/workouts/weekly', () => {
    it('returns 200 with weekly view data (planned + actual)', async () => {
      const mockWeeklyView = {
        weekStart: '2026-07-19T00:00:00.000Z',
        weekEnd: '2026-07-25T23:59:59.999Z',
        weekNumber: 1,
        phase: 'base',
        days: [
          {
            id: 'wo-1',
            dayIndex: 0,
            workoutType: 'easy_run',
            description: '5K easy run',
            distanceKm: '5.00',
            actual: null,
            status: 'planned',
          },
        ],
        freeFormDays: [],
      };
      mockGetWeeklyView.mockResolvedValueOnce(mockWeeklyView);

      const res = await api('/api/workouts/weekly', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual(mockWeeklyView);
      expect(res.body.error).toBeNull();
      expect(res.body.meta).toHaveProperty('weekStart');
      expect(mockGetWeeklyView).toHaveBeenCalledWith('user-1', expect.any(String));
    });

    it('returns 200 with empty days when no active plan', async () => {
      const mockEmptyView = {
        weekStart: '2026-07-19T00:00:00.000Z',
        weekEnd: '2026-07-25T23:59:59.999Z',
        weekNumber: null,
        phase: null,
        days: [],
        freeFormDays: [],
      };
      mockGetWeeklyView.mockResolvedValueOnce(mockEmptyView);

      const res = await api('/api/workouts/weekly', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.days).toEqual([]);
      expect(res.body.data.weekNumber).toBeNull();
    });
  });

  // --- WEEK-02: Create workout log with planWorkoutId (mark done) ---
  describe('POST /api/workouts with planWorkoutId', () => {
    it('creates workout log linked to a planned workout', async () => {
      const payloadWithPlan = {
        planWorkoutId: '550e8400-e29b-41d4-a716-446655440000',
        date: '2026-07-20',
        distanceKm: 10.5,
        durationMinutes: 55,
      };
      const mockResult = {
        id: 'log-uuid-2',
        planWorkoutId: '550e8400-e29b-41d4-a716-446655440000',
        date: '2026-07-20',
        distanceKm: '10.50',
        durationMinutes: 55,
        perceivedEffort: null,
        notes: null,
        userId: 'user-1',
      };
      mockCreate.mockResolvedValueOnce(mockResult);

      const res = await api('/api/workouts', {
        method: 'POST',
        body: JSON.stringify(payloadWithPlan),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: mockResult, error: null });
      expect(mockCreate).toHaveBeenCalledWith('user-1', payloadWithPlan);
    });
  });

  // --- Auth required for all endpoints ---
  describe('Auth required', () => {
    it('returns 401 for GET /api/workouts/:id without auth', async () => {
      const res = await api('/api/workouts/some-id');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns 401 for PUT /api/workouts/:id without auth', async () => {
      const res = await api('/api/workouts/some-id', {
        method: 'PUT',
        body: JSON.stringify({ notes: 'test' }),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns 401 for DELETE /api/workouts/:id without auth', async () => {
      const res = await api('/api/workouts/some-id', {
        method: 'DELETE',
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns 401 for GET /api/workouts/weekly without auth', async () => {
      const res = await api('/api/workouts/weekly');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });
});
