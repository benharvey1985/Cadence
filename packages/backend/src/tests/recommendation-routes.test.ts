import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { app } from '../app';
import { getRecommendationInTransaction, RecommendationService } from '../services/recommendation.service';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerPrescription,
  buildBeginnerSchedule,
  getPrescribedDurationMinutes,
} from '../services/beginner-plan';

const { mockSelect, mockVerifyAccessToken } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockVerifyAccessToken: vi.fn(),
}));

// A select-only DB mock makes any accidental recommendation write fail the test.
vi.mock('../db', () => ({
  db: { select: mockSelect },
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
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json(),
  };
}

function selectResult(rows: unknown[]) {
  const builder: any = {};
  builder.from = vi.fn(() => builder);
  builder.innerJoin = vi.fn(() => builder);
  builder.where = vi.fn(() => builder);
  builder.limit = vi.fn(async () => rows.slice(0, 1));
  builder.then = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(rows).then(resolve, reject);
  return builder;
}

const planId = '550e8400-e29b-41d4-a716-446655440000';
const AS_OF = '2026-11-06';
const authHeaders = { Authorization: 'Bearer valid-test-token' };

function planRow(overrides: Record<string, unknown> = {}) {
  return {
    id: planId,
    userId: 'user-1',
    status: 'active',
    generatorVersion: BEGINNER_GENERATOR_VERSION,
    rulesSnapshot: structuredClone(BEGINNER_5K_CONFIG),
    currentStage: 0,
    startDate: '2026-11-01',
    scheduleVersion: 4,
    updatedAt: new Date('2026-11-06T12:00:00.000Z'),
    ...overrides,
  };
}

function workoutRow(id: string, scheduledDate: string, stage = 0) {
  const prescription = buildBeginnerPrescription(BEGINNER_5K_CONFIG, stage);
  const dayIndex = scheduledDate === '2026-11-02' ? 1 : scheduledDate === '2026-11-04' ? 3 : 5;
  const scheduledWorkout = buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, stage)[0]!.workouts[dayIndex]!;
  return {
    id,
    dayIndex,
    weekNumber: 1,
    workoutType: stage < 6 ? 'run_walk' : 'easy_run',
    description: scheduledWorkout.description,
    plannedDurationMinutes: getPrescribedDurationMinutes(prescription),
    prescription,
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
  };
}

function logRow(planned: ReturnType<typeof workoutRow>) {
  return {
    id: `log-${planned.id}`,
    planWorkoutId: planned.id,
    date: planned.id === 'workout-1' ? '2026-11-02' : planned.id === 'workout-2' ? '2026-11-04' : '2026-11-06',
    durationMinutes: planned.plannedDurationMinutes,
    outcomeVersion: 1,
    outcome: 'completed',
    skipReason: null,
    perceivedEffort: 3,
    soreness: 1,
    painFlag: false,
    illnessFlag: false,
    extraWalkBreaks: 0,
    actualWorkoutType: planned.workoutType,
    distanceKm: null,
    updatedAt: new Date('2026-11-06T12:00:00.000Z'),
  };
}

function queueRecommendation(
  planRows: unknown[] = [planRow()],
  workoutRows: unknown[] = [
    workoutRow('workout-1', '2026-11-02'),
    workoutRow('workout-2', '2026-11-04'),
    workoutRow('workout-3', '2026-11-06'),
  ],
  logRows?: unknown[],
  lockRows: unknown[] = [],
  revisionRows: unknown[] = [],
) {
  const workouts = workoutRows as ReturnType<typeof workoutRow>[];
  const logs = logRows ?? workouts.map(logRow);
  mockSelect
    .mockReturnValueOnce(selectResult(planRows))
    .mockReturnValueOnce(selectResult(workoutRows))
    .mockReturnValueOnce(selectResult(logs))
    .mockReturnValueOnce(selectResult(lockRows))
    .mockReturnValueOnce(selectResult(revisionRows));
}

describe('GET /api/plans/:id/recommendation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockReset();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${AS_OF}T12:00:00.000Z`));
    mockVerifyAccessToken.mockResolvedValue({ sub: 'user-1', email: 'test@example.com', isAdmin: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns an owned read-only preview with no-store and the requested asOf date', async () => {
    queueRecommendation();
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body.error).toBeNull();
    expect(response.body.data).toMatchObject({
      action: 'progress',
      reasonCodes: ['THREE_GREEN_SESSIONS'],
      canApply: false,
      applyBlockers: ['NO_FUTURE_WEEKS'],
      safetyLocked: false,
      currentStage: 0,
      proposedStage: 1,
      rulesVersion: BEGINNER_GENERATOR_VERSION,
      expectedScheduleVersion: 4,
      asOfDate: '2026-11-06',
      sourceWorkoutIds: ['workout-1', 'workout-2', 'workout-3'],
      sourceLogIds: ['log-workout-1', 'log-workout-2', 'log-workout-3'],
      futureWorkoutDiff: [],
    });
    expect(response.body.data.evidenceFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(response.body.data.previewFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(response.body.data.fingerprint).toBe(response.body.data.previewFingerprint);
    expect(mockSelect).toHaveBeenCalledTimes(5);
  });

  it('allows apply for an applicable preview with a future week on the server UTC date', async () => {
    const due = [
      workoutRow('workout-1', '2026-11-02'),
      workoutRow('workout-2', '2026-11-04'),
      workoutRow('workout-3', '2026-11-06'),
    ];
    const future = { ...workoutRow('future-run', '2026-11-09'), weekNumber: 2, dayIndex: 1 };
    queueRecommendation(undefined, [...due, future], due.map(logRow));
    const response = await api(`/api/plans/${planId}/recommendation?asOf=${AS_OF}`, { headers: authHeaders });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ canApply: true, applyBlockers: [] });
  });

  it('loads all prior evidence fingerprints and blocks re-application of an older match', async () => {
    queueRecommendation();
    const first = await api(`/api/plans/${planId}/recommendation?asOf=${AS_OF}`, { headers: authHeaders });
    queueRecommendation(undefined, undefined, undefined, undefined, [
      { evidenceFingerprint: 'f'.repeat(64) },
      { evidenceFingerprint: first.body.data.evidenceFingerprint },
    ]);
    const second = await api(`/api/plans/${planId}/recommendation?asOf=${AS_OF}`, { headers: authHeaders });

    expect(second.status).toBe(200);
    expect(second.body.data.evidenceFingerprint).toBe(first.body.data.evidenceFingerprint);
    expect(second.body.data.canApply).toBe(false);
    expect(second.body.data.applyBlockers).toEqual(['NO_FUTURE_WEEKS', 'EVIDENCE_ALREADY_APPLIED']);
  });

  it('exports a SELECT-only loader that accepts a transaction-style executor', async () => {
    queueRecommendation();
    const executor = { select: mockSelect } as unknown as Parameters<typeof getRecommendationInTransaction>[0];
    const result = await getRecommendationInTransaction(executor, planId, 'user-1', AS_OF);

    expect(result.action).toBe('progress');
    expect(result.evidenceFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(mockSelect).toHaveBeenCalledTimes(5);
  });

  it('uses an explicitly supplied server date in the static transaction loader', async () => {
    const due = [
      workoutRow('workout-1', '2026-11-02'),
      workoutRow('workout-2', '2026-11-04'),
      workoutRow('workout-3', '2026-11-06'),
    ];
    const future = { ...workoutRow('future-run', '2026-11-09'), weekNumber: 2, dayIndex: 1 };
    queueRecommendation(undefined, [...due, future], due.map(logRow));
    vi.setSystemTime(new Date('2026-11-08T00:00:00.000Z'));
    const executor = { select: mockSelect } as unknown as Parameters<typeof getRecommendationInTransaction>[0];
    const result = await RecommendationService.getRecommendationInTransaction(
      executor,
      planId,
      'user-1',
      AS_OF,
      AS_OF,
    );

    expect(result).toMatchObject({ canApply: true, applyBlockers: [] });
    expect(mockSelect).toHaveBeenCalledTimes(5);
  });

  it('returns the exact future workout diff including unchanged rest', async () => {
    const due = [
      workoutRow('workout-1', '2026-11-02'),
      workoutRow('workout-2', '2026-11-04'),
      workoutRow('workout-3', '2026-11-06'),
    ];
    const futureRest = {
      ...workoutRow('future-rest', '2026-11-08'),
      weekNumber: 2,
      dayIndex: 0,
      workoutType: 'rest',
      description: 'Rest day',
      plannedDurationMinutes: null,
      prescription: null,
    };
    const futureRun = {
      ...workoutRow('future-run', '2026-11-09'),
      weekNumber: 2,
      dayIndex: 1,
    };
    queueRecommendation(undefined, [...due, futureRun, futureRest], due.map(logRow));
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });

    expect(response.status).toBe(200);
    expect(response.body.data.futureWorkoutDiff).toHaveLength(2);
    expect(response.body.data.futureWorkoutDiff[0]).toMatchObject({
      id: 'future-rest',
      scheduledDate: '2026-11-08',
      weekNumber: 2,
      dayIndex: 0,
      current: { workoutType: 'rest', description: 'Rest day', plannedDurationMinutes: null, prescription: null },
      proposed: { workoutType: 'rest', description: 'Rest day', plannedDurationMinutes: null, prescription: null },
      changed: false,
    });
    expect(response.body.data.futureWorkoutDiff[1]).toMatchObject({
      id: 'future-run',
      scheduledDate: '2026-11-09',
      weekNumber: 2,
      dayIndex: 1,
      current: {
        workoutType: 'run_walk',
        description: buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, 0)[0]!.workouts[1]!.description,
        plannedDurationMinutes: 28,
        prescription: { stageIndex: 0 },
      },
      proposed: {
        workoutType: 'run_walk',
        description: buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, 1)[0]!.workouts[1]!.description,
        plannedDurationMinutes: 30,
        prescription: { stageIndex: 1 },
      },
      changed: true,
    });
  });

  it('binds selected log content in the API fingerprint when updatedAt is unchanged', async () => {
    const workouts = [
      workoutRow('workout-1', '2026-11-02'),
      workoutRow('workout-2', '2026-11-04'),
      workoutRow('workout-3', '2026-11-06'),
    ];
    const logs = workouts.map(logRow);
    queueRecommendation(undefined, workouts, logs);
    const first = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });

    logs[0] = { ...logs[0]!, perceivedEffort: 4 };
    queueRecommendation(undefined, workouts, logs);
    const second = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.data.action).toBe(first.body.data.action);
    expect(second.body.data.previewFingerprint).not.toBe(first.body.data.previewFingerprint);
    expect(second.body.data.evidenceFingerprint).not.toBe(first.body.data.evidenceFingerprint);
  });

  it('defaults asOf to today in UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-06T23:59:59.000Z'));
    try {
      queueRecommendation();
      const response = await api(`/api/plans/${planId}/recommendation`, { headers: authHeaders });
      expect(response.status).toBe(200);
      expect(response.body.data.asOfDate).toBe('2026-11-06');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns 404 without leaking another user plan and keeps the response no-store', async () => {
    queueRecommendation([]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toMatchObject({ data: null, error: { code: 'PLAN_NOT_FOUND' } });
    expect(mockSelect).toHaveBeenCalledTimes(1);
  });

  it('returns 422 for a legacy plan', async () => {
    queueRecommendation([planRow({ generatorVersion: 'legacy', rulesSnapshot: null, currentStage: null })]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(422);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body.error.code).toBe('UNSUPPORTED_PLAN');
    expect(mockSelect).toHaveBeenCalledTimes(1);
  });

  it('returns 422 for invalid beginner rules', async () => {
    queueRecommendation([planRow({ rulesSnapshot: {} })]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('UNSUPPORTED_PLAN');
  });

  it('returns 422 for an unsupported stage', async () => {
    queueRecommendation([planRow({ currentStage: 9 })]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('UNSUPPORTED_PLAN');
  });

  it('returns 422 for an invalid beginner schedule start date', async () => {
    queueRecommendation([planRow({ startDate: '2026-11-02' })]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('UNSUPPORTED_PLAN');
    expect(mockSelect).toHaveBeenCalledTimes(1);
  });

  it.each([
    '?asOf=2026-02-29',
    '?asOf=2026-02-30',
    '?asOf=2026-11-06T00%3A00%3A00.000Z',
    '?asOf=',
    '?asOf=2026-11-06&asOf=2026-11-07',
  ])('rejects invalid date query %s before reading the plan', async (query) => {
    const response = await api(`/api/plans/${planId}/recommendation${query}`, { headers: authHeaders });
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body.error.code).toBe('INVALID_AS_OF_DATE');
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it('requires authentication and still marks the response no-store', async () => {
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it('returns stop for an active safety lock without writing or clearing it', async () => {
    queueRecommendation(undefined, undefined, undefined, [{
      id: '550e8400-e29b-41d4-a716-446655440099',
      reasonCode: 'pain',
      sourceLogId: null,
      createdAt: new Date('2026-11-06T13:00:00.000Z'),
    }]);
    const response = await api(`/api/plans/${planId}/recommendation?asOf=2026-11-06`, { headers: authHeaders });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      action: 'stop',
      reasonCodes: ['ACTIVE_SAFETY_LOCK'],
      safetyLocked: true,
      canApply: false,
    });
    expect(mockSelect).toHaveBeenCalledTimes(5);
  });
});
