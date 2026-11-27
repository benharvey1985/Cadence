import { describe, expect, it } from 'vitest';
import {
  clearSafetyLockSchema,
  createWorkoutLogSchema,
  updateWorkoutLogSchema,
  SAFETY_LOCK_CLEAR_CONFIRMATION,
} from '../config/schemas';
import {
  mapWorkoutLogDbError,
  normalizeWorkoutLogState,
  type WorkoutLogState,
} from '../services/workout-log.service';
import { AppError } from '../middleware/error.middleware';

const planWorkoutId = '550e8400-e29b-41d4-a716-446655440000';
const otherPlanWorkoutId = '550e8400-e29b-41d4-a716-446655440001';
const date = '2026-01-07';

const completed = {
  outcome: 'completed',
  planWorkoutId,
  date,
  distanceKm: 3.5,
  durationMinutes: 30,
  perceivedEffort: 4,
  soreness: 2,
  painFlag: false,
  illnessFlag: false,
  extraWalkBreaks: 1,
  actualWorkoutType: 'run_walk',
} as const;

const skipped = {
  outcome: 'skipped',
  planWorkoutId,
  date,
  distanceKm: null,
  durationMinutes: 0,
  skipReason: 'illness',
  painFlag: false,
  illnessFlag: true,
} as const;

describe('workout log V0/V1 contracts', () => {
  it('preserves positive free-form and planned V0 payloads', () => {
    for (const planWorkoutIdValue of [undefined, null, planWorkoutId]) {
      const result = createWorkoutLogSchema.safeParse({
        planWorkoutId: planWorkoutIdValue,
        date,
        distanceKm: 5.25,
        durationMinutes: 32,
        perceivedEffort: 7,
        notes: 'legacy payload',
      });
      expect(result.success).toBe(true);
    }
  });

  it('rejects V0 nonpositive metrics, non-null check-ins, and server fields', () => {
    expect(createWorkoutLogSchema.safeParse({ date, distanceKm: 0, durationMinutes: 30 }).success).toBe(false);
    expect(createWorkoutLogSchema.safeParse({ date, distanceKm: 5, durationMinutes: 0 }).success).toBe(false);
    expect(createWorkoutLogSchema.safeParse({ date, distanceKm: 5, durationMinutes: 30, painFlag: false }).success).toBe(false);
    expect(createWorkoutLogSchema.safeParse({
      date,
      distanceKm: 5,
      durationMinutes: 30,
      outcomeVersion: 1,
    }).success).toBe(false);
    expect(createWorkoutLogSchema.safeParse({
      date,
      distanceKm: 5,
      durationMinutes: 30,
      userId: '550e8400-e29b-41d4-a716-446655440099',
    }).success).toBe(false);
  });

  it.each(['completed', 'partial'] as const)('accepts a complete %s V1 check-in', (outcome) => {
    const result = createWorkoutLogSchema.safeParse({ ...completed, outcome });
    expect(result.success).toBe(true);
  });

  it('accepts skipped V1 with null or zero distance', () => {
    expect(createWorkoutLogSchema.safeParse(skipped).success).toBe(true);
    expect(createWorkoutLogSchema.safeParse({ ...skipped, distanceKm: 0 }).success).toBe(true);
  });

  it('accepts optional null or zero V1 distance for completed/partial', () => {
    for (const outcome of ['completed', 'partial'] as const) {
      expect(createWorkoutLogSchema.safeParse({ ...completed, outcome, distanceKm: null }).success).toBe(true);
      expect(createWorkoutLogSchema.safeParse({ ...completed, outcome, distanceKm: 0 }).success).toBe(true);
    }
  });

  it('requires plan ownership identity and explicit safety booleans for V1', () => {
    const { planWorkoutId: _planWorkoutId, ...withoutPlan } = completed;
    expect(createWorkoutLogSchema.safeParse(withoutPlan).success).toBe(false);
    const { painFlag: _pain, ...withoutPain } = completed;
    expect(createWorkoutLogSchema.safeParse(withoutPain).success).toBe(false);
    const { illnessFlag: _illness, ...withoutIllness } = skipped;
    expect(createWorkoutLogSchema.safeParse(withoutIllness).success).toBe(false);
  });

  it('enforces completed/partial ranges and branch exclusivity', () => {
    for (const patch of [
      { durationMinutes: 0 },
      { perceivedEffort: 0 },
      { perceivedEffort: 11 },
      { soreness: -1 },
      { soreness: 11 },
      { extraWalkBreaks: -1 },
      { extraWalkBreaks: 21 },
      { skipReason: 'injury' },
      { actualWorkoutType: 'other' },
      { distanceKm: -0.1 },
    ]) {
      expect(createWorkoutLogSchema.safeParse({ ...completed, ...patch }).success).toBe(false);
    }
  });

  it('enforces skipped duration, reason, distance, and absent run fields', () => {
    for (const patch of [
      { durationMinutes: 1 },
      { skipReason: 'not-a-reason' },
      { distanceKm: 1 },
      { perceivedEffort: 3 },
      { soreness: 2 },
      { extraWalkBreaks: 1 },
      { actualWorkoutType: 'easy_run' },
    ]) {
      expect(createWorkoutLogSchema.safeParse({ ...skipped, ...patch }).success).toBe(false);
    }
  });

  it('allows partial updates, including true-to-false safety flags', () => {
    expect(updateWorkoutLogSchema.safeParse({ painFlag: false }).success).toBe(true);
    expect(updateWorkoutLogSchema.safeParse({ illnessFlag: true }).success).toBe(true);
    expect(updateWorkoutLogSchema.safeParse({ notes: 'updated' }).success).toBe(true);
    expect(updateWorkoutLogSchema.safeParse({ outcome: 'skipped', durationMinutes: 5 }).success).toBe(false);
    expect(updateWorkoutLogSchema.safeParse({ outcome: 'completed', skipReason: 'injury' }).success).toBe(false);
    expect(updateWorkoutLogSchema.safeParse({ outcomeVersion: 1 }).success).toBe(false);
  });
});

describe('merged workout state normalization', () => {
  it('derives V0 and forces every V1 check-in field null', () => {
    const state = normalizeWorkoutLogState({
      date,
      distanceKm: 5,
      durationMinutes: 30,
      skipReason: 'injury',
      soreness: 9,
      painFlag: true,
      illnessFlag: true,
      extraWalkBreaks: 4,
      actualWorkoutType: 'easy_run',
    } as WorkoutLogState);

    expect(state).toMatchObject({
      outcome: null,
      outcomeVersion: 0,
      skipReason: null,
      soreness: null,
      painFlag: null,
      illnessFlag: null,
      extraWalkBreaks: null,
      actualWorkoutType: null,
    });
  });

  it('derives V1 and clears a prior skip reason on completed/partial', () => {
    const previous = normalizeWorkoutLogState(skipped);
    const state = normalizeWorkoutLogState({
      outcome: 'partial',
      durationMinutes: 25,
      perceivedEffort: 3,
      soreness: 1,
      extraWalkBreaks: 2,
      actualWorkoutType: 'run_walk',
      painFlag: false,
      illnessFlag: false,
    }, previous, 1);

    expect(state.outcomeVersion).toBe(1);
    expect(state.skipReason).toBeNull();
    expect(state.distanceKm).toBeNull();
  });

  it('clears run-only fields and distance when merged final state is skipped', () => {
    const previous = normalizeWorkoutLogState(completed);
    const state = normalizeWorkoutLogState({
      outcome: 'skipped',
      durationMinutes: 0,
      skipReason: 'injury',
      painFlag: true,
      illnessFlag: false,
    }, previous, 1);

    expect(state).toMatchObject({
      outcome: 'skipped',
      outcomeVersion: 1,
      durationMinutes: 0,
      distanceKm: null,
      perceivedEffort: null,
      soreness: null,
      extraWalkBreaks: null,
      actualWorkoutType: null,
    });
  });

  it('rejects a V1 to V0 downgrade', () => {
    expect(() => normalizeWorkoutLogState(
      { outcome: null },
      normalizeWorkoutLogState(completed),
      1,
    )).toThrowError(AppError);
  });
});

describe('workout database error mapping', () => {
  it.each([
    ['23505', 409, 'DUPLICATE_WORKOUT_LOG'],
    ['23514', 400, 'INVALID_WORKOUT_LOG'],
    ['23503', 400, 'INVALID_WORKOUT_REFERENCE'],
  ])('maps PostgreSQL %s to a 4xx response', (code, status, errorCode) => {
    const mapped = mapWorkoutLogDbError({ cause: { code } }) as AppError;
    expect(mapped).toBeInstanceOf(AppError);
    expect(mapped.statusCode).toBe(status);
    expect(mapped.code).toBe(errorCode);
  });

  it('does not disguise unrelated errors', () => {
    const error = new Error('connection lost');
    expect(mapWorkoutLogDbError(error)).toBe(error);
  });
});

describe('safety lock clear contract', () => {
  it('requires the exact confirmation and a specific lock id', () => {
    expect(clearSafetyLockSchema.safeParse({
      lockId: planWorkoutId,
      confirmation: SAFETY_LOCK_CLEAR_CONFIRMATION,
      note: 'Reviewed with coach',
    }).success).toBe(true);
    expect(clearSafetyLockSchema.safeParse({
      lockId: planWorkoutId,
      confirmation: 'clear safety lock',
    }).success).toBe(false);
    expect(clearSafetyLockSchema.safeParse({
      lockId: otherPlanWorkoutId,
      confirmation: SAFETY_LOCK_CLEAR_CONFIRMATION,
      userId: planWorkoutId,
    }).success).toBe(false);
  });
});
