import { describe, expect, it } from 'vitest';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerPrescription,
  buildBeginnerSchedule,
  getDefaultBeginnerStartDate,
  getPrescribedDurationMinutes,
  isBeginnerPlanConfig,
  isSupportedBeginnerPlan,
  isSundayUtcDate,
} from '../services/beginner-plan';
import { getScheduledDate, isSupportedBeginnerPlan as scheduleIsSupportedBeginnerPlan } from '../services/plan-schedule';

describe('beginner 5K model', () => {
  it('matches the documented stages and derives whole-session duration', () => {
    expect(BEGINNER_5K_CONFIG.stages.map((stage) => stage.label)).toEqual([
      '6 × (1 min run / 2 min walk)',
      '8 × (1 min run / 90 sec walk)',
      '6 × (90 sec run / 2 min walk)',
      '4 × (3 min run / 2 min walk)',
      '3 × (5 min run / 3 min walk)',
      '2 × (8 min run / 3 min walk)',
      '20 min continuous easy run',
      '25 min continuous easy run',
      '30 min continuous easy run',
    ]);
    expect(BEGINNER_5K_CONFIG.stages.map((_, index) =>
      getPrescribedDurationMinutes(buildBeginnerPrescription(BEGINNER_5K_CONFIG, index)),
    )).toEqual([28, 30, 31, 30, 34, 32, 30, 35, 40]);
  });

  it('generates Mon/Wed/Fri stage-zero sessions with walks, rest, and no pace or distance target', () => {
    const schedule = buildBeginnerSchedule(4, BEGINNER_5K_CONFIG, 0);
    expect(schedule).toHaveLength(4);
    for (const week of schedule) {
      expect(week.workouts).toHaveLength(7);
      const sessions = week.workouts.filter((workout) => workout.workoutType !== 'rest');
      expect(sessions.map((workout) => workout.dayIndex)).toEqual([1, 3, 5]);
      for (const session of sessions) {
        expect(session.workoutType).toBe('run_walk');
        expect(session.distanceKm).toBeNull();
        expect(session.durationMinutes).toBeNull();
        expect(session.paceTarget).toBeNull();
        expect(session.plannedDurationMinutes).toBe(28);
        expect(session.prescription).toMatchObject({
          schemaVersion: 1,
          generatorVersion: BEGINNER_GENERATOR_VERSION,
          stageIndex: 0,
        });
        expect(session.prescription?.segments[0]).toEqual({ type: 'walk', durationSeconds: 300 });
        expect(session.prescription?.segments.at(-1)).toEqual({ type: 'walk', durationSeconds: 300 });
        expect(session.prescription?.segments).toHaveLength(14);
      }
      for (const rest of week.workouts.filter((workout) => workout.workoutType === 'rest')) {
        expect(rest.plannedDurationMinutes).toBeNull();
        expect(rest.prescription).toBeNull();
      }
    }
  });

  it('uses easy_run only after the interval stages', () => {
    const schedule = buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, 8);
    expect(schedule[0]!.workouts[1]).toMatchObject({
      workoutType: 'easy_run',
      plannedDurationMinutes: 40,
      prescription: { stageIndex: 8 },
    });
  });

  it('recognizes only exact, valid beginner plan snapshots and stages', () => {
    const plan = {
      generatorVersion: BEGINNER_GENERATOR_VERSION,
      rulesSnapshot: structuredClone(BEGINNER_5K_CONFIG),
      currentStage: 0,
      startDate: '2026-11-01',
    };
    expect(isSupportedBeginnerPlan(plan)).toBe(true);
    expect(scheduleIsSupportedBeginnerPlan(plan)).toBe(true);
    expect(isSupportedBeginnerPlan({ ...plan, generatorVersion: 'legacy' })).toBe(false);
    expect(isSupportedBeginnerPlan({ ...plan, currentStage: null })).toBe(false);
    expect(isSupportedBeginnerPlan({ ...plan, currentStage: 9 })).toBe(false);
    expect(isSupportedBeginnerPlan({ ...plan, rulesSnapshot: {} })).toBe(false);
    expect(isSupportedBeginnerPlan({
      ...plan,
      rulesSnapshot: { ...plan.rulesSnapshot, sessionDays: [1, 3, 4] },
    })).toBe(false);
    expect(isBeginnerPlanConfig(plan.rulesSnapshot)).toBe(true);
  });

  it('defaults to a Sunday UTC date and rejects non-Sunday dates', () => {
    expect(getDefaultBeginnerStartDate(new Date('2026-11-25T23:59:59.000Z'))).toBe('2026-11-29');
    expect(getDefaultBeginnerStartDate(new Date('2026-11-29T00:00:00.000Z'))).toBe('2026-11-29');
    expect(isSundayUtcDate('2026-11-29')).toBe(true);
    expect(isSundayUtcDate('2026-11-30')).toBe(false);
    expect(isSundayUtcDate('2026-02-30')).toBe(false);
  });

  it('computes scheduled dates in UTC across month and DST boundaries', () => {
    const plan = {
      generatorVersion: BEGINNER_GENERATOR_VERSION,
      rulesSnapshot: BEGINNER_5K_CONFIG,
      currentStage: 0,
      startDate: '2026-03-01',
    };
    expect(getScheduledDate(plan, 1, 0)).toBe('2026-03-01');
    expect(getScheduledDate(plan, 1, 1)).toBe('2026-03-02');
    expect(getScheduledDate(plan, 2, 5)).toBe('2026-03-13');
    expect(getScheduledDate(plan, 5, 6)).toBe('2026-04-04');
    expect(() => getScheduledDate({ ...plan, generatorVersion: 'legacy' }, 1, 1))
      .toThrow('only supported for beginner-5k-v1');
    expect(() => getScheduledDate(plan, 1, 7)).toThrow('dayIndex');
  });
});
