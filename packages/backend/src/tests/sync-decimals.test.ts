import { describe, expect, it } from 'vitest';
import { normalizePullChanges } from '../services/sync.service';

function emptyTable() {
  return { created: [], updated: [], deleted: [] };
}

describe('normalizePullChanges', () => {
  const changes = {
    workout_logs: {
      created: [{ id: 'log-1', distanceKm: '5.25', notes: 'tempo' }],
      updated: [],
      deleted: [],
    },
    plans: {
      created: [{ id: 'plan-1', name: '5K', durationWeeks: 12 }],
      updated: [],
      deleted: [],
    },
    plan_weeks: {
      created: [{ id: 'week-1', totalMileage: '21.10' }],
      updated: [],
      deleted: [],
    },
    plan_workouts: {
      created: [{ id: 'workout-1', distanceKm: '3.00' }],
      updated: [],
      deleted: [],
    },
  };

  it('converts decimal strings to numbers', () => {
    const normalized = normalizePullChanges(changes);

    expect(typeof normalized.workout_logs.created[0].distanceKm).toBe('number');
    expect(normalized.workout_logs.created[0].distanceKm).toBe(5.25);
    expect(typeof normalized.plan_weeks.created[0].totalMileage).toBe('number');
    expect(normalized.plan_weeks.created[0].totalMileage).toBe(21.1);
    expect(typeof normalized.plan_workouts.created[0].distanceKm).toBe('number');
    expect(normalized.plan_workouts.created[0].distanceKm).toBe(3);
  });

  it('leaves null decimals and non-decimal tables untouched', () => {
    const normalized = normalizePullChanges({
      ...changes,
      workout_logs: { ...emptyTable(), created: [{ id: 'log-2', distanceKm: null }] },
    });

    expect(normalized.workout_logs.created[0].distanceKm).toBeNull();
    expect(normalized.plans.created[0]).toEqual(changes.plans.created[0]);
    expect(normalized.workout_logs.created[0].notes).toBeUndefined();
  });
});
