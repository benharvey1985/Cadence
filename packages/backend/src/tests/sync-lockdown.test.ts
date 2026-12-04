import { describe, expect, it } from 'vitest';
import { assertPushAllowed, sanitizeWorkoutLogRecord } from '../services/sync.service';
import { AppError } from '../middleware/error.middleware';

const emptyChanges = { created: [], updated: [], deleted: [] };

describe('sync workout-log sanitization', () => {
  it('strips userId, timestamps, server-derived fields, and unknown keys', () => {
    const sanitized = sanitizeWorkoutLogRecord({
      id: '550e8400-e29b-41d4-a716-446655440000',
      userId: '550e8400-e29b-41d4-a716-446655440099',
      createdAt: '2000-01-01T00:00:00.000Z',
      updatedAt: '2000-01-02T00:00:00.000Z',
      outcomeVersion: 0,
      isCompleted: true,
      serverOnly: 'nope',
      date: '2026-01-07',
      distanceKm: '3.50',
      durationMinutes: 30,
      notes: 'kept',
    });

    expect(sanitized).toEqual({
      id: '550e8400-e29b-41d4-a716-446655440000',
      date: '2026-01-07',
      distanceKm: 3.5,
      durationMinutes: 30,
      notes: 'kept',
    });
  });

  it('retains only explicit V1 check-in allowlist fields', () => {
    const sanitized = sanitizeWorkoutLogRecord({
      outcome: 'completed',
      skipReason: null,
      soreness: 2,
      painFlag: false,
      illnessFlag: false,
      extraWalkBreaks: 1,
      actualWorkoutType: 'run_walk',
      perceivedEffort: 4,
    });
    expect(sanitized).toEqual({
      outcome: 'completed',
      skipReason: null,
      soreness: 2,
      painFlag: false,
      illnessFlag: false,
      extraWalkBreaks: 1,
      actualWorkoutType: 'run_walk',
      perceivedEffort: 4,
    });
  });
});

describe('sync write lockdown', () => {
  it.each(['plans', 'plan_weeks', 'plan_workouts'])('rejects every %s mutation type', (tableName) => {
    for (const operation of ['created', 'updated', 'deleted'] as const) {
      const changes = {
        [tableName]: {
          ...emptyChanges,
          [operation]: operation === 'deleted' ? ['550e8400-e29b-41d4-a716-446655440000'] : [{ id: 'x' }],
        },
      };
      expect(() => assertPushAllowed(changes)).toThrowError(AppError);
      try {
        assertPushAllowed(changes);
      } catch (error) {
        expect((error as AppError).statusCode).toBe(403);
        expect((error as AppError).code).toBe('PLAN_SYNC_READ_ONLY');
      }
    }
  });

  it('rejects workout-log deletions', () => {
    expect(() => assertPushAllowed({
      workout_logs: { ...emptyChanges, deleted: ['550e8400-e29b-41d4-a716-446655440000'] },
    })).toThrowError(AppError);
  });

  it('allows pull-only payloads, empty protected sections, and workout-log writes', () => {
    expect(() => assertPushAllowed(null)).not.toThrow();
    expect(() => assertPushAllowed({
      plans: emptyChanges,
      plan_weeks: emptyChanges,
      plan_workouts: emptyChanges,
      workout_logs: { ...emptyChanges, created: [{ id: 'x' }] },
    })).not.toThrow();
  });
});
