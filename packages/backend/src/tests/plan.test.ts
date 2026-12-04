import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';

// ---------------------------------------------------------------------------
// Mock PlanService
// ---------------------------------------------------------------------------
const { mockCreate, mockListByUser, mockGetWithSchedule, mockGetProgressStats, mockGetProjection, mockUpdate, mockDelete, mockDuplicate } = vi.hoisted(() => ({
  mockCreate: vi.fn<(data: any) => any>(),
  mockListByUser: vi.fn<(data: any) => any>(),
  mockGetWithSchedule: vi.fn<(data: any) => any>(),
  mockGetProgressStats: vi.fn<(data: any) => any>(),
  mockGetProjection: vi.fn<(data: any) => any>(),
  mockUpdate: vi.fn<(data: any) => any>(),
  mockDelete: vi.fn<(data: any) => any>(),
  mockDuplicate: vi.fn<(data: any) => any>(),
}));

vi.mock('../services/plan.service', () => ({
  PlanService: {
    create: mockCreate,
    listByUser: mockListByUser,
    getWithSchedule: mockGetWithSchedule,
    getProgressStats: mockGetProgressStats,
    getProjection: mockGetProjection,
    update: mockUpdate,
    delete: mockDelete,
    duplicate: mockDuplicate,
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
// Plan route tests
// ---------------------------------------------------------------------------
describe('Plan Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com' });
  });

  // --- PLAN-02: Create plan ---
  describe('POST /api/plans', () => {
    const validPayload = {
      templateId: '550e8400-e29b-41d4-a716-446655440000',
      raceDate: '2026-09-20',
      daysPerWeek: 4,
      durationWeeks: 12,
      experienceLevel: 'beginner',
      preferredLongRunDay: 6,
    };

    it('creates plan and returns 201 with full schedule', async () => {
      const mockPlanWithSchedule = {
        id: 'plan-uuid-1',
        name: 'My Plan',
        templateId: validPayload.templateId,
        raceDate: validPayload.raceDate,
        daysPerWeek: validPayload.daysPerWeek,
        durationWeeks: validPayload.durationWeeks,
        status: 'active',
        template: { id: validPayload.templateId, name: '5K Beginner' },
        weeks: [
          {
            id: 'week-uuid-1',
            weekNumber: 1,
            phase: 'base',
            workouts: [{ id: 'workout-uuid-1', dayIndex: 0, workoutType: 'rest' }],
          },
        ],
        createdAt: '2026-07-17T00:00:00.000Z',
      };
      mockCreate.mockResolvedValueOnce(mockPlanWithSchedule);

      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify(validPayload),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: mockPlanWithSchedule, error: null });
      expect(mockCreate).toHaveBeenCalledWith('user-1', validPayload);
    });

    it('returns 400 for missing required fields', async () => {
      const res = await api('/api/plans', {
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

    it('returns 400 for invalid duration (outside 4-52)', async () => {
      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, durationWeeks: 100 }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });

    it('returns 401 without auth token', async () => {
      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('accepts a valid target race time', async () => {
      mockCreate.mockResolvedValueOnce({ id: 'plan-uuid-1' });
      const payload = { ...validPayload, targetRaceTime: '1:45:00' };

      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify(payload),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(mockCreate).toHaveBeenCalledWith('user-1', payload);
    });

    it('returns 400 for malformed target race time', async () => {
      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, targetRaceTime: 'abc' }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
      expect(mockCreate).not.toHaveBeenCalled();
    });

    it('returns 400 for malformed target race pace', async () => {
      const res = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify({ ...validPayload, targetRacePace: '5:00 /km' }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
      expect(mockCreate).not.toHaveBeenCalled();
    });
  });

  // --- PLAN-02/04: List plans ---
  describe('GET /api/plans', () => {
    it('returns 200 with plan list', async () => {
      const mockPlans = [
        { id: 'plan-1', name: 'My Half Marathon Plan', status: 'active' },
        { id: 'plan-2', name: 'My 5K Plan', status: 'active' },
      ];
      mockListByUser.mockResolvedValueOnce(mockPlans);

      const res = await api('/api/plans', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockPlans, error: null });
      expect(mockListByUser).toHaveBeenCalledWith('user-1');
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/plans');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- PLAN-04: Get plan with schedule ---
  describe('GET /api/plans/:id', () => {
    it('returns 200 with nested schedule', async () => {
      const mockPlan = {
        id: 'plan-uuid-1',
        name: 'My Plan',
        raceDate: '2026-09-20',
        daysPerWeek: 4,
        durationWeeks: 12,
        status: 'active',
        template: { id: 'template-1', name: 'Half Marathon' },
        weeks: [
          {
            id: 'week-1',
            weekNumber: 1,
            phase: 'base',
            totalMileage: '10.00',
            isRecoveryWeek: false,
            workouts: [
              { id: 'wo-1', dayIndex: 0, workoutType: 'easy_run', description: '5K easy run', isCompleted: false },
              { id: 'wo-2', dayIndex: 1, workoutType: 'rest', description: 'Rest day', isCompleted: false },
            ],
          },
        ],
        createdAt: '2026-07-17T00:00:00.000Z',
      };
      mockGetWithSchedule.mockResolvedValueOnce(mockPlan);

      const res = await api('/api/plans/plan-uuid-1', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockPlan, error: null });
      expect(mockGetWithSchedule).toHaveBeenCalledWith('plan-uuid-1', 'user-1');
      expect(res.body.data.weeks).toBeDefined();
      expect(res.body.data.weeks[0].workouts).toBeDefined();
    });

    it('returns 404 for nonexistent plan', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockGetWithSchedule.mockRejectedValueOnce(
        new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'),
      );

      const res = await api('/api/plans/nonexistent-id', { headers: authHeader });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'PLAN_NOT_FOUND', message: 'Plan not found' },
      });
    });
  });

  // --- PLAN-05: Progress stats ---
  describe('GET /api/plans/:id/progress', () => {
    it('returns 200 with progress stats', async () => {
      const mockStats = {
        totalPlannedWorkouts: 48,
        completedWorkouts: 12,
        completionPercentage: 25,
        totalPlannedDistance: 480,
        totalCompletedDistance: null,
        weeksRemaining: 9,
        currentPhase: 'build',
        daysUntilRace: 65,
      };
      mockGetProgressStats.mockResolvedValueOnce(mockStats);

      const res = await api('/api/plans/plan-uuid-1/progress', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockStats, error: null });
      expect(mockGetProgressStats).toHaveBeenCalledWith('plan-uuid-1', 'user-1');
      expect(res.body.data.totalPlannedWorkouts).toBe(48);
      expect(res.body.data.completedWorkouts).toBe(12);
      expect(res.body.data.completionPercentage).toBe(25);
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/plans/plan-uuid-1/progress');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- RUN-01: Projection endpoint ---
  describe('GET /api/plans/:id/projection', () => {
    const mockProjection = {
      planId: 'plan-uuid-1',
      asOfDate: '2026-12-02',
      targetDistanceKm: 21.1,
      targetRaceTimeSeconds: 6300,
      targetRaceTime: '1:45:00',
      projection: {
        method: 'riegel',
        sufficient: true,
        reason: null,
        projectedSeconds: 6180,
        benchmark: { logId: 'log-1', date: '2026-11-24', distanceKm: 16.1, durationSeconds: 4560 },
        sampleSize: 3,
        windowDays: 56,
      },
      comparison: { status: 'ahead', deltaSeconds: -120, projectedSeconds: 6180, targetSeconds: 6300 },
    };

    it('returns 200 with projection and target comparison for the owner', async () => {
      mockGetProjection.mockResolvedValueOnce(mockProjection);

      const res = await api('/api/plans/plan-uuid-1/projection', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: mockProjection, error: null });
      expect(mockGetProjection).toHaveBeenCalledWith('plan-uuid-1', 'user-1');
      expect(res.body.data.projection.sufficient).toBe(true);
      expect(res.body.data.comparison.status).toBe('ahead');
    });

    it('returns 200 with insufficiency gate payload', async () => {
      const insufficient = {
        ...mockProjection,
        projection: {
          method: 'riegel',
          sufficient: false,
          reason: 'NO_RECENT_RUNS',
          projectedSeconds: null,
          benchmark: null,
          sampleSize: 0,
          windowDays: 56,
        },
        comparison: null,
      };
      mockGetProjection.mockResolvedValueOnce(insufficient);

      const res = await api('/api/plans/plan-uuid-1/projection', { headers: authHeader });

      expect(res.status).toBe(200);
      expect(res.body.data.projection.reason).toBe('NO_RECENT_RUNS');
      expect(res.body.data.projection.projectedSeconds).toBeNull();
      expect(res.body.data.comparison).toBeNull();
    });

    it('returns 404 for a foreign or missing plan', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockGetProjection.mockRejectedValueOnce(
        new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'),
      );

      const res = await api('/api/plans/other-user-plan/projection', { headers: authHeader });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'PLAN_NOT_FOUND', message: 'Plan not found' },
      });
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/plans/plan-uuid-1/projection');

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- Update plan ---
  describe('PUT /api/plans/:id', () => {
    it('updates plan name and returns 200', async () => {
      const updatedPlan = {
        id: 'plan-uuid-1',
        name: 'My Updated Plan',
        status: 'active',
        raceDate: '2026-09-20',
        daysPerWeek: 4,
        durationWeeks: 12,
      };
      mockUpdate.mockResolvedValueOnce(updatedPlan);

      const res = await api('/api/plans/plan-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ name: 'My Updated Plan' }),
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: updatedPlan, error: null });
      expect(mockUpdate).toHaveBeenCalledWith('plan-uuid-1', 'user-1', { name: 'My Updated Plan' });
    });

    it('returns 400 for invalid status value', async () => {
      const res = await api('/api/plans/plan-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ status: 'invalid' }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
    });

    it('clears the target race time with an explicit null', async () => {
      const createPayload = {
        templateId: '550e8400-e29b-41d4-a716-446655440000',
        raceDate: '2026-09-20',
        daysPerWeek: 4,
        durationWeeks: 12,
        targetRaceTime: '1:10:00',
      };
      mockCreate.mockResolvedValueOnce({ id: 'plan-uuid-1', targetRaceTimeSeconds: 4200 });
      const createRes = await api('/api/plans', {
        method: 'POST',
        body: JSON.stringify(createPayload),
        headers: authHeader,
      });
      expect(createRes.status).toBe(201);
      expect(mockCreate).toHaveBeenCalledWith('user-1', expect.objectContaining({ targetRaceTime: '1:10:00' }));

      mockUpdate.mockResolvedValueOnce({ id: 'plan-uuid-1', targetRaceTimeSeconds: null });
      const clearRes = await api('/api/plans/plan-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ targetRaceTime: null }),
        headers: authHeader,
      });
      expect(clearRes.status).toBe(200);
      expect(mockUpdate).toHaveBeenCalledWith('plan-uuid-1', 'user-1', { targetRaceTime: null });

      mockGetWithSchedule.mockResolvedValueOnce({
        id: 'plan-uuid-1',
        targetRaceTimeSeconds: null,
        targetProjection: null,
      });
      const getRes = await api('/api/plans/plan-uuid-1', { headers: authHeader });
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.targetRaceTimeSeconds).toBeNull();
      expect(getRes.body.data.targetProjection).toBeNull();
    });

    it('returns 400 for malformed target race time', async () => {
      const res = await api('/api/plans/plan-uuid-1', {
        method: 'PUT',
        body: JSON.stringify({ targetRaceTime: '99:99:99' }),
        headers: authHeader,
      });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'VALIDATION_ERROR' },
      });
      expect(mockUpdate).not.toHaveBeenCalled();
    });
  });

  // --- Delete plan ---
  describe('DELETE /api/plans/:id', () => {
    it('deletes plan and returns 200 with message', async () => {
      mockDelete.mockResolvedValueOnce(undefined);

      const res = await api('/api/plans/plan-uuid-1', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: { message: 'Plan deleted' }, error: null });
      expect(mockDelete).toHaveBeenCalledWith('plan-uuid-1', 'user-1');
    });

    it('returns 404 for nonexistent plan', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockDelete.mockRejectedValueOnce(
        new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'),
      );

      const res = await api('/api/plans/nonexistent-id', {
        method: 'DELETE',
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'PLAN_NOT_FOUND', message: 'Plan not found' },
      });
    });

    it('returns 401 without auth', async () => {
      const res = await api('/api/plans/plan-uuid-1', {
        method: 'DELETE',
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });
  });

  // --- Duplicate plan ---
  describe('POST /:id/duplicate', () => {
    it('duplicates plan and returns 201 with new plan ID', async () => {
      const newPlanId = 'new-plan-uuid-123';
      mockDuplicate.mockResolvedValueOnce(newPlanId);

      const res = await api('/api/plans/plan-uuid-1/duplicate', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({ data: { newPlanId }, error: null });
      expect(mockDuplicate).toHaveBeenCalledWith('plan-uuid-1', 'user-1');
    });

    it('returns 401 without auth token', async () => {
      const res = await api('/api/plans/plan-uuid-1/duplicate', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({
        data: null,
        error: { code: 'UNAUTHORIZED' },
      });
    });

    it('returns 404 when plan not found or not owned by user', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockDuplicate.mockRejectedValueOnce(
        new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'),
      );

      const res = await api('/api/plans/nonexistent-id/duplicate', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'PLAN_NOT_FOUND', message: 'Plan not found' },
      });
    });

    it('returns 404 for non-owner access (plan owned by different user)', async () => {
      const { AppError } = await import('../middleware/error.middleware');
      mockDuplicate.mockRejectedValueOnce(
        new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found'),
      );

      const res = await api('/api/plans/other-user-plan/duplicate', {
        method: 'POST',
        body: JSON.stringify({}),
        headers: authHeader,
      });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        data: null,
        error: { code: 'PLAN_NOT_FOUND', message: 'Plan not found' },
      });
    });
  });
});
