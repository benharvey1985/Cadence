import { describe, expect, it } from 'vitest';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerPrescription,
  buildBeginnerSchedule,
  getPrescribedDurationMinutes,
} from '../services/beginner-plan';
import {
  buildRecommendation,
  getCurrentWeek,
  isUtcCalendarDate,
  RECOMMENDATION_RULES_VERSION,
  type RecommendationInput,
  type RecommendationLog,
  type RecommendationPlan,
  type RecommendationSafetyLock,
  type RecommendationWorkout,
} from '../services/recommendation';

const AS_OF = '2026-11-06';

function plan(stage = 0, overrides: Partial<RecommendationPlan> = {}): RecommendationPlan {
  return {
    id: 'plan-1',
    status: 'active',
    generatorVersion: BEGINNER_GENERATOR_VERSION,
    rulesSnapshot: structuredClone(BEGINNER_5K_CONFIG),
    currentStage: stage,
    startDate: '2026-11-01',
    scheduleVersion: 7,
    updatedAt: '2026-11-06T12:00:00.000Z',
    experienceLevel: 'beginner',
    ...overrides,
  };
}

function workout(
  id: string,
  scheduledDate: string,
  stage = 0,
  overrides: Partial<RecommendationWorkout> = {},
): RecommendationWorkout {
  const prescription = buildBeginnerPrescription(BEGINNER_5K_CONFIG, stage);
  const dayIndex = overrides.dayIndex ?? 1;
  const scheduledWorkout = buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, stage)[0]!.workouts[dayIndex]!;
  return {
    id,
    dayIndex,
    weekNumber: 1,
    scheduledDate,
    plannedDurationMinutes: getPrescribedDurationMinutes(prescription),
    prescription,
    workoutType: stage < 6 ? 'run_walk' : 'easy_run',
    description: scheduledWorkout.description,
    distanceKm: null,
    paceTarget: null,
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function log(planned: RecommendationWorkout, overrides: Partial<RecommendationLog> = {}): RecommendationLog {
  return {
    id: `log-${planned.id}`,
    planWorkoutId: planned.id,
    date: planned.scheduledDate,
    durationMinutes: planned.plannedDurationMinutes ?? 30,
    outcomeVersion: 1,
    outcome: 'completed',
    skipReason: null,
    perceivedEffort: 3,
    soreness: 1,
    painFlag: false,
    illnessFlag: false,
    extraWalkBreaks: 0,
    actualWorkoutType: planned.workoutType === 'easy_run' ? 'easy_run' : 'run_walk',
    distanceKm: null,
    updatedAt: `${planned.scheduledDate}T12:00:00.000Z`,
    ...overrides,
  };
}

function skippedLog(planned: RecommendationWorkout, skipReason: string, overrides: Partial<RecommendationLog> = {}) {
  return log(planned, {
    outcome: 'skipped',
    durationMinutes: 0,
    skipReason,
    perceivedEffort: null,
    soreness: null,
    painFlag: false,
    illnessFlag: false,
    extraWalkBreaks: null,
    actualWorkoutType: null,
    distanceKm: null,
    ...overrides,
  });
}

function greenCohort(stage = 0) {
  const workouts = [
    workout('w-1', '2026-11-02', stage),
    workout('w-2', '2026-11-04', stage),
    workout('w-3', '2026-11-06', stage),
  ];
  return { workouts, logs: workouts.map((planned) => log(planned)) };
}

function input(overrides: Partial<RecommendationInput> = {}): RecommendationInput {
  const cohort = greenCohort();
  return {
    plan: plan(),
    asOfDate: AS_OF,
    appliedEvidenceFingerprints: [],
    workouts: cohort.workouts,
    logs: cohort.logs,
    activeSafetyLock: null,
    ...overrides,
  };
}

function applicableInput(overrides: Partial<RecommendationInput> = {}): RecommendationInput {
  const cohort = greenCohort();
  const future = workout('future-run', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
  return input({
    workouts: [...cohort.workouts, future],
    logs: cohort.logs,
    ...overrides,
  });
}

function lock(overrides: Partial<RecommendationSafetyLock> = {}): RecommendationSafetyLock {
  return {
    id: 'lock-1',
    reasonCode: 'pain',
    sourceLogId: 'log-outside-cohort',
    createdAt: '2026-11-06T13:00:00.000Z',
    ...overrides,
  };
}

describe('recommendation cohort selection', () => {
  it('selects the last three due required current-stage workouts and excludes rest, future, and other stages', () => {
    const selected = [
      workout('w-c', '2026-11-06'),
      workout('w-a', '2026-11-02'),
      workout('w-b', '2026-11-04'),
    ];
    const ignored = [
      workout('w-old', '2026-10-26'),
      workout('w-future', '2026-11-09'),
      workout('w-other-stage', '2026-11-05', 1),
      workout('w-rest', '2026-11-03', 0, { workoutType: 'rest', prescription: null, plannedDurationMinutes: null }),
    ];
    const result = buildRecommendation(input({
      workouts: [...ignored, ...selected].reverse(),
      logs: [...selected, ...ignored].map((planned) => log(planned)).reverse(),
    }));

    expect(result.sourceWorkoutIds).toEqual(['w-a', 'w-b', 'w-c']);
    expect(result.cohortEvaluations.map((record) => record.workoutId)).toEqual(['w-a', 'w-b', 'w-c']);
    expect(result.cohortEvaluations.map((record) => record.evaluation)).toEqual(['green', 'green', 'green']);
    expect(result.sourceLogIds).toEqual(['log-w-a', 'log-w-b', 'log-w-c']);
    expect(result.action).toBe('progress');
  });

  it('orders equal scheduled dates by workout id before taking the last three', () => {
    const workouts = [
      workout('w-earlier', '2026-11-01'),
      workout('w-z', '2026-11-02'),
      workout('w-a', '2026-11-02'),
      workout('w-m', '2026-11-02'),
    ];
    const result = buildRecommendation(input({ workouts, logs: workouts.map((planned) => log(planned)) }));
    expect(result.sourceWorkoutIds).toEqual(['w-a', 'w-m', 'w-z']);
  });

  it('includes a missing required workout as unknown instead of reaching back to an older log', () => {
    const workouts = [
      workout('w-1', '2026-11-01'),
      workout('w-2', '2026-11-03'),
      workout('w-3', '2026-11-05'),
      workout('w-4', '2026-11-07'),
    ];
    const result = buildRecommendation(input({
      asOfDate: '2026-11-07',
      workouts,
      logs: workouts.slice(0, 3).map((planned) => log(planned)),
    }));

    expect(result.sourceWorkoutIds).toEqual(['w-2', 'w-3', 'w-4']);
    expect(result.cohortEvaluations.at(-1)).toMatchObject({
      workoutId: 'w-4',
      logId: null,
      evaluation: 'unknown',
      reasonCodes: ['MISSING_WORKOUT_LOG'],
    });
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['MISSING_WORKOUT_LOG']);
  });

  it('retains a newest non-rest workout with null prescription as implausible cohort evidence', () => {
    const cohort = greenCohort();
    cohort.workouts[2] = workout('w-3', '2026-11-06', 0, { prescription: null });
    cohort.logs[2] = log(cohort.workouts[2]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));

    expect(result.sourceWorkoutIds).toEqual(['w-1', 'w-2', 'w-3']);
    expect(result.cohortEvaluations.at(-1)).toMatchObject({
      workoutId: 'w-3',
      evaluation: 'unknown',
      reasonCodes: ['IMPLAUSIBLE_DATA'],
    });
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('does not drop a malformed prescription even when it names another stage', () => {
    const cohort = greenCohort();
    const malformed = workout('w-3', '2026-11-06', 1);
    malformed.prescription!.segments = [];
    cohort.workouts[2] = malformed;
    cohort.logs[2] = log(malformed);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));

    expect(result.sourceWorkoutIds).toEqual(['w-1', 'w-2', 'w-3']);
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('reports implausible data rather than missing data for an unlogged null-prescription workout', () => {
    const cohort = greenCohort();
    cohort.workouts[2] = workout('w-3', '2026-11-06', 0, { prescription: null });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs.slice(0, 2) }));
    expect(result.cohortEvaluations.at(-1)).toMatchObject({
      logId: null,
      evaluation: 'unknown',
      reasonCodes: ['IMPLAUSIBLE_DATA'],
    });
    expect(result.action).toBe('hold');
  });

  it('holds with fewer than three due sessions even when the available session is red', () => {
    const only = workout('w-1', '2026-11-02');
    const result = buildRecommendation(input({
      workouts: [only],
      logs: [log(only, { perceivedEffort: 8 })],
    }));
    expect(result.action).toBe('hold');
    expect(result.proposedStage).toBe(0);
    expect(result.reasonCodes).toEqual(['INSUFFICIENT_COHORT']);
    expect(result.cohortEvaluations[0]?.evaluation).toBe('red');
  });

  it('orders insufficiency before missing evidence when both apply', () => {
    const result = buildRecommendation(input({
      workouts: [workout('w-1', '2026-11-02'), workout('w-2', '2026-11-04')],
      logs: [],
    }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['INSUFFICIENT_COHORT', 'MISSING_WORKOUT_LOG']);
  });
});

describe('recommendation golden session vectors', () => {
  const cases: Array<{
    name: string;
    patch: Partial<RecommendationLog>;
    evaluation: 'green' | 'amber' | 'red' | 'unknown' | 'stop';
    action: 'progress' | 'repeat' | 'reduce' | 'hold' | 'stop';
    reason: string;
  }> = [
    { name: 'green boundaries RPE 4 and soreness 3', patch: { perceivedEffort: 4, soreness: 3 }, evaluation: 'green', action: 'progress', reason: 'THREE_GREEN_SESSIONS' },
    { name: 'partial outcome', patch: { outcome: 'partial', durationMinutes: 15 }, evaluation: 'amber', action: 'repeat', reason: 'PARTIAL_OUTCOME' },
    { name: 'RPE 5', patch: { perceivedEffort: 5 }, evaluation: 'amber', action: 'repeat', reason: 'AMBER_RPE' },
    { name: 'RPE 6', patch: { perceivedEffort: 6 }, evaluation: 'amber', action: 'repeat', reason: 'AMBER_RPE' },
    { name: 'soreness 4', patch: { soreness: 4 }, evaluation: 'amber', action: 'repeat', reason: 'AMBER_SORENESS' },
    { name: 'soreness 6', patch: { soreness: 6 }, evaluation: 'amber', action: 'repeat', reason: 'AMBER_SORENESS' },
    { name: 'extra walk break', patch: { extraWalkBreaks: 1 }, evaluation: 'amber', action: 'repeat', reason: 'EXTRA_WALK_BREAKS' },
    { name: 'completed duration below 90 percent', patch: { durationMinutes: 26 }, evaluation: 'amber', action: 'repeat', reason: 'DURATION_BELOW_TARGET' },
    { name: 'RPE 7', patch: { perceivedEffort: 7 }, evaluation: 'red', action: 'reduce', reason: 'HIGH_RPE' },
    { name: 'soreness 7', patch: { soreness: 7 }, evaluation: 'red', action: 'reduce', reason: 'HIGH_SORENESS' },
    { name: 'pain flag', patch: { painFlag: true }, evaluation: 'stop', action: 'stop', reason: 'PAIN_FLAG' },
    { name: 'illness flag', patch: { illnessFlag: true }, evaluation: 'stop', action: 'stop', reason: 'ILLNESS_FLAG' },
    { name: 'wrong actual type', patch: { actualWorkoutType: 'easy_run' }, evaluation: 'unknown', action: 'hold', reason: 'WORKOUT_TYPE_MISMATCH' },
    { name: 'legacy V0 log', patch: { outcomeVersion: 0, outcome: null }, evaluation: 'unknown', action: 'hold', reason: 'LEGACY_LOG' },
    { name: 'unsupported outcome version', patch: { outcomeVersion: 2 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'incomplete check-in outranks red RPE', patch: { perceivedEffort: 8, soreness: null }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'missing outcome', patch: { outcome: null }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'missing pain flag', patch: { painFlag: null }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'missing illness flag', patch: { illnessFlag: null }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'missing actual type', patch: { actualWorkoutType: '' }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'missing extra walk count', patch: { extraWalkBreaks: null }, evaluation: 'unknown', action: 'hold', reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'RPE below range', patch: { perceivedEffort: 0 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'RPE above range', patch: { perceivedEffort: 11 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'fractional RPE', patch: { perceivedEffort: 3.5 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'soreness above range', patch: { soreness: 11 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'fractional soreness', patch: { soreness: 1.5 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'extra walks above range', patch: { extraWalkBreaks: 21 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'fractional extra walks', patch: { extraWalkBreaks: 1.5 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'zero completed duration', patch: { durationMinutes: 0 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'fractional duration', patch: { durationMinutes: 20.5 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'log date mismatch', patch: { date: '2026-11-05' }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'negative distance', patch: { distanceKm: -1 }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'completed log with skip reason', patch: { skipReason: 'injury' }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
    { name: 'invalid actual type', patch: { actualWorkoutType: 'other' }, evaluation: 'unknown', action: 'hold', reason: 'IMPLAUSIBLE_DATA' },
  ];

  it.each(cases)('$name', ({ patch, evaluation: expectedEvaluation, action, reason }) => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, patch);
    const result = buildRecommendation(input({
      plan: plan(1),
      workouts: cohort.workouts,
      logs: cohort.logs,
    }));

    expect(result.cohortEvaluations[0]).toMatchObject({
      evaluation: expectedEvaluation,
      reasonCodes: expect.arrayContaining([expectedEvaluation === 'green' ? 'GREEN_SESSION' : reason]),
    });
    expect(result.action).toBe(action);
    expect(result.reasonCodes).toContain(expectedEvaluation === 'green' ? 'THREE_GREEN_SESSIONS' : reason);
    expect(result.canApply).toBe(false);
    expect(result.safetyLocked).toBe(action === 'stop');
  });

  it.each(['schedule', 'fatigue', 'weather', 'other'])('ordinary %s skip holds', (skipReason) => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, skipReason);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.cohortEvaluations[0]).toMatchObject({ evaluation: 'unknown', reasonCodes: ['ORDINARY_SKIP'] });
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['ORDINARY_SKIP']);
    expect(result.safetyLocked).toBe(false);
  });

  it.each(['injury', 'illness'])('%s skip stops even without a pre-existing lock', (skipReason) => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, skipReason);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.cohortEvaluations[0]).toMatchObject({ evaluation: 'stop', reasonCodes: ['INJURY_ILLNESS_SKIP'] });
    expect(result.action).toBe('stop');
    expect(result.safetyLocked).toBe(true);
  });

  it('medical stop outranks malformed skipped data', () => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, 'injury', { durationMinutes: 1 });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('stop');
    expect(result.reasonCodes).toEqual(['INJURY_ILLNESS_SKIP']);
  });

  it('medical stop outranks incomplete completed check-in data', () => {
    const cohort = greenCohort();
    cohort.logs[0] = log(cohort.workouts[0]!, { painFlag: true, soreness: null, perceivedEffort: null });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('stop');
    expect(result.reasonCodes).toEqual(['PAIN_FLAG']);
  });

  it('holds malformed skipped data before applying ordinary-skip handling', () => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, 'schedule', { durationMinutes: 1 });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it.each([
    { name: 'missing skip reason', patch: { skipReason: null }, reason: 'INCOMPLETE_CHECK_IN' },
    { name: 'run fields on skip', patch: { perceivedEffort: 3 }, reason: 'IMPLAUSIBLE_DATA' },
    { name: 'positive distance on skip', patch: { distanceKm: 1 }, reason: 'IMPLAUSIBLE_DATA' },
  ])('holds skipped log with $name', ({ patch, reason }) => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, 'schedule', patch);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual([reason]);
  });

  it('holds an invalid current-stage prescription', () => {
    const cohort = greenCohort();
    cohort.workouts[0] = {
      ...cohort.workouts[0]!,
      prescription: { ...cohort.workouts[0]!.prescription!, segments: [] },
    };
    cohort.logs[0] = log(cohort.workouts[0]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('holds a syntactically valid all-walk prescription with wrong semantic content', () => {
    const cohort = greenCohort();
    const prescription = cohort.workouts[0]!.prescription!;
    cohort.workouts[0] = {
      ...cohort.workouts[0]!,
      prescription: {
        ...prescription,
        segments: prescription.segments.map((segment) => ({ ...segment, type: 'walk' as const })),
      },
    };
    cohort.logs[0] = log(cohort.workouts[0]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.cohortEvaluations[0]).toMatchObject({
      evaluation: 'unknown',
      reasonCodes: ['IMPLAUSIBLE_DATA'],
    });
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('holds a syntactically valid truncated prescription', () => {
    const cohort = greenCohort();
    const prescription = cohort.workouts[0]!.prescription!;
    cohort.workouts[0] = {
      ...cohort.workouts[0]!,
      prescription: { ...prescription, segments: prescription.segments.slice(0, -1) },
    };
    cohort.logs[0] = log(cohort.workouts[0]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.cohortEvaluations[0]).toMatchObject({
      evaluation: 'unknown',
      reasonCodes: ['IMPLAUSIBLE_DATA'],
    });
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('holds an implausible planned duration rather than inferring success', () => {
    const cohort = greenCohort();
    cohort.workouts[0] = workout('w-1', '2026-11-02', 0, { plannedDurationMinutes: 0 });
    cohort.logs[0] = log(cohort.workouts[0]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('holds when planned duration does not exactly match the model prescription', () => {
    const cohort = greenCohort();
    cohort.workouts[0] = workout('w-1', '2026-11-02', 0, { plannedDurationMinutes: 29 });
    cohort.logs[0] = log(cohort.workouts[0]!);
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['IMPLAUSIBLE_DATA']);
  });

  it('orders all amber reasons by rule precedence', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, {
      outcome: 'partial',
      perceivedEffort: 6,
      soreness: 5,
      extraWalkBreaks: 2,
      durationMinutes: 20,
    });
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('repeat');
    expect(result.reasonCodes).toEqual([
      'PARTIAL_OUTCOME',
      'AMBER_RPE',
      'AMBER_SORENESS',
      'EXTRA_WALK_BREAKS',
    ]);
  });

  it('orders high RPE before high soreness', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 9, soreness: 8 });
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('reduce');
    expect(result.reasonCodes).toEqual(['HIGH_RPE', 'HIGH_SORENESS']);
  });
});

describe('recommendation action precedence', () => {
  it('active lock stops even with no due cohort', () => {
    const result = buildRecommendation(input({ workouts: [], logs: [], activeSafetyLock: lock() }));
    expect(result).toMatchObject({
      action: 'stop',
      reasonCodes: ['ACTIVE_SAFETY_LOCK'],
      safetyLocked: true,
      canApply: false,
      proposedStage: 0,
      sourceWorkoutIds: [],
      sourceLogIds: ['log-outside-cohort'],
    });
  });

  it('active lock outranks injury skip and orders both stop reasons', () => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, 'injury');
    const result = buildRecommendation(input({
      workouts: cohort.workouts,
      logs: cohort.logs,
      activeSafetyLock: lock({ sourceLogId: cohort.logs[0]!.id }),
    }));
    expect(result.action).toBe('stop');
    expect(result.reasonCodes).toEqual(['ACTIVE_SAFETY_LOCK', 'INJURY_ILLNESS_SKIP']);
  });

  it('injury skip outranks missing and red evidence', () => {
    const cohort = greenCohort();
    cohort.logs[0] = skippedLog(cohort.workouts[0]!, 'illness');
    cohort.logs[1] = log(cohort.workouts[1]!, { perceivedEffort: 9 });
    const result = buildRecommendation(input({
      workouts: cohort.workouts,
      logs: [cohort.logs[0]!, cohort.logs[2]!],
    }));
    expect(result.action).toBe('stop');
    expect(result.reasonCodes).toEqual(['INJURY_ILLNESS_SKIP']);
  });

  it('unknown evidence outranks red evidence', () => {
    const cohort = greenCohort();
    cohort.logs[1] = log(cohort.workouts[1]!, { perceivedEffort: 9 });
    const result = buildRecommendation(input({
      workouts: cohort.workouts,
      logs: [cohort.logs[1]!, cohort.logs[2]!],
    }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['MISSING_WORKOUT_LOG']);
  });

  it('red evidence outranks consecutive amber', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 6 });
    cohort.logs[1] = log(cohort.workouts[1]!, { soreness: 5 });
    cohort.logs[2] = log(cohort.workouts[2]!, { perceivedEffort: 8 });
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('reduce');
    expect(result.reasonCodes).toEqual(['HIGH_RPE']);
  });

  it.each([
    { name: 'oldest pair', patches: [{ perceivedEffort: 6 }, { soreness: 5 }, {}] },
    { name: 'newest pair', patches: [{}, { perceivedEffort: 6 }, { soreness: 5 }] },
  ])('two consecutive amber sessions reduce: $name', ({ patches }) => {
    const cohort = greenCohort(1);
    cohort.logs = cohort.workouts.map((planned, index) => log(planned, patches[index]));
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('reduce');
    expect(result.proposedStage).toBe(0);
    expect(result.reasonCodes).toEqual(['CONSECUTIVE_AMBER']);
  });

  it('two nonconsecutive amber sessions repeat rather than reduce', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 6 });
    cohort.logs[2] = log(cohort.workouts[2]!, { soreness: 5 });
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('repeat');
    expect(result.proposedStage).toBe(1);
    expect(result.reasonCodes).toEqual(['AMBER_RPE', 'AMBER_SORENESS']);
  });

  it('one amber session repeats', () => {
    const cohort = greenCohort(1);
    cohort.logs[1] = log(cohort.workouts[1]!, { extraWalkBreaks: 1 });
    const result = buildRecommendation(input({ plan: plan(1), workouts: cohort.workouts, logs: cohort.logs }));
    expect(result.action).toBe('repeat');
    expect(result.reasonCodes).toEqual(['EXTRA_WALK_BREAKS']);
  });

  it('three green sessions progress', () => {
    const result = buildRecommendation(input());
    expect(result.action).toBe('progress');
    expect(result.proposedStage).toBe(1);
    expect(result.reasonCodes).toEqual(['THREE_GREEN_SESSIONS']);
  });
});

describe('recommendation stage and prescription boundaries', () => {
  it('stage zero reduction stays at zero and recommends rest', () => {
    const cohort = greenCohort(0);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 7 });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result).toMatchObject({ action: 'reduce', currentStage: 0, proposedStage: 0 });
    expect(result.reasonCodes).toEqual(['HIGH_RPE', 'STAGE_ZERO_FLOOR', 'REST_RECOMMENDED']);
  });

  it('stage zero consecutive amber also recommends rest', () => {
    const cohort = greenCohort(0);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 6 });
    cohort.logs[1] = log(cohort.workouts[1]!, { soreness: 5 });
    const result = buildRecommendation(input({ workouts: cohort.workouts, logs: cohort.logs }));
    expect(result).toMatchObject({ action: 'reduce', proposedStage: 0 });
    expect(result.reasonCodes).toEqual(['CONSECUTIVE_AMBER', 'STAGE_ZERO_FLOOR', 'REST_RECOMMENDED']);
  });

  it('stage five green run_walk progresses to stage six', () => {
    const result = buildRecommendation(input({ plan: plan(5), ...greenCohort(5) }));
    expect(result).toMatchObject({ action: 'progress', currentStage: 5, proposedStage: 6 });
  });

  it('stage six green easy_run progresses to stage seven', () => {
    const result = buildRecommendation(input({ plan: plan(6), ...greenCohort(6) }));
    expect(result).toMatchObject({ action: 'progress', currentStage: 6, proposedStage: 7 });
  });

  it('stage five rejects easy_run as adaptation evidence', () => {
    const cohort = greenCohort(5);
    cohort.logs[0] = log(cohort.workouts[0]!, { actualWorkoutType: 'easy_run' });
    const result = buildRecommendation(input({ plan: plan(5), ...cohort }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['WORKOUT_TYPE_MISMATCH']);
  });

  it('stage six rejects run_walk as adaptation evidence', () => {
    const cohort = greenCohort(6);
    cohort.logs[0] = log(cohort.workouts[0]!, { actualWorkoutType: 'run_walk' });
    const result = buildRecommendation(input({ plan: plan(6), ...cohort }));
    expect(result.action).toBe('hold');
    expect(result.reasonCodes).toEqual(['WORKOUT_TYPE_MISMATCH']);
  });

  it('stage seven green progresses to stage eight', () => {
    const result = buildRecommendation(input({ plan: plan(7), ...greenCohort(7) }));
    expect(result).toMatchObject({ action: 'progress', proposedStage: 8 });
  });

  it('stage eight green holds at the goal stage', () => {
    const result = buildRecommendation(input({ plan: plan(8), ...greenCohort(8) }));
    expect(result).toMatchObject({ action: 'hold', currentStage: 8, proposedStage: 8, canApply: false });
    expect(result.reasonCodes).toEqual(['THREE_GREEN_SESSIONS', 'GOAL_STAGE_REACHED']);
  });

  it('stage eight red reduces to stage seven', () => {
    const cohort = greenCohort(8);
    cohort.logs[0] = log(cohort.workouts[0]!, { soreness: 7 });
    const result = buildRecommendation(input({ plan: plan(8), ...cohort }));
    expect(result).toMatchObject({ action: 'reduce', proposedStage: 7 });
  });

  it('accepts exactly 90 percent of planned duration as green', () => {
    const cohort = greenCohort(1);
    cohort.logs = cohort.workouts.map((planned) => log(planned, {
      durationMinutes: 27,
      perceivedEffort: 4,
      soreness: 3,
    }));
    const result = buildRecommendation(input({ plan: plan(1), ...cohort }));
    expect(result.action).toBe('progress');
    expect(result.cohortEvaluations.every((record) => record.evaluation === 'green')).toBe(true);
  });

  it('treats 89 percent of planned duration as amber', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, { durationMinutes: 26 });
    const result = buildRecommendation(input({ plan: plan(1), ...cohort }));
    expect(result.action).toBe('repeat');
    expect(result.reasonCodes).toEqual(['DURATION_BELOW_TARGET']);
  });
});

describe('recommendation UTC week boundary', () => {
  it.each([
    { asOfDate: '2026-10-31', currentWeek: 0 },
    { asOfDate: '2026-11-01', currentWeek: 1 },
    { asOfDate: '2026-11-07', currentWeek: 1 },
    { asOfDate: '2026-11-08', currentWeek: 2 },
    { asOfDate: '2026-11-15', currentWeek: 3 },
  ])('maps $asOfDate to UTC week $currentWeek', ({ asOfDate, currentWeek }) => {
    expect(getCurrentWeek('2026-11-01', asOfDate)).toBe(currentWeek);
  });

  it('includes only later plan weeks, not merely workouts dated after asOfDate', () => {
    const cohort = greenCohort();
    const laterCurrentWeek = workout('later-current-week', '2026-11-08', 0, {
      weekNumber: 1,
      dayIndex: 0,
      workoutType: 'rest',
      plannedDurationMinutes: null,
      prescription: null,
    });
    const nextWeek = workout('next-week', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const result = buildRecommendation(input({
      workouts: [...cohort.workouts, laterCurrentWeek, nextWeek],
      logs: cohort.logs,
    }));

    expect(result.futureWorkoutDiff.map((entry) => entry.id)).toEqual(['next-week']);
  });

  it('drops the current week from the diff as soon as UTC crosses the Sunday boundary', () => {
    const cohort = greenCohort();
    const nextWeek = workout('next-week', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const result = buildRecommendation(input({
      asOfDate: '2026-11-08',
      workouts: [...cohort.workouts, nextWeek],
      logs: cohort.logs,
    }));

    expect(result.futureWorkoutDiff).toEqual([]);
    expect(result.applyBlockers).toEqual(['NO_FUTURE_WEEKS']);
  });
});

describe('recommendation future workout diff', () => {
  it('includes current descriptions and uses exact generated descriptions for proposed stage/day', () => {
    const cohort = greenCohort();
    const futureRun = workout('future-run', '2026-11-11', 0, {
      weekNumber: 2,
      dayIndex: 3,
      description: 'Legacy future wording',
    });
    const futureRest = workout('future-rest', '2026-11-08', 0, {
      weekNumber: 2,
      dayIndex: 0,
      workoutType: 'rest',
      plannedDurationMinutes: null,
      prescription: null,
      description: 'Legacy rest wording',
    });
    const proposedSchedule = buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, 1)[0]!.workouts;
    const result = buildRecommendation(input({
      workouts: [...cohort.workouts, futureRest, futureRun],
      logs: cohort.logs,
    }));

    expect(result.futureWorkoutDiff[0]).toMatchObject({
      id: 'future-rest',
      current: { description: 'Legacy rest wording' },
      proposed: {
        description: proposedSchedule[0]!.description,
        workoutType: 'rest',
        plannedDurationMinutes: null,
        prescription: null,
      },
      changed: true,
    });
    expect(result.futureWorkoutDiff[1]).toMatchObject({
      id: 'future-run',
      current: { description: 'Legacy future wording' },
      proposed: {
        description: proposedSchedule[3]!.description,
        workoutType: proposedSchedule[3]!.workoutType,
        plannedDurationMinutes: proposedSchedule[3]!.plannedDurationMinutes,
        prescription: proposedSchedule[3]!.prescription,
      },
      changed: true,
    });
  });


  it('uses the exact generated description when repeating the current stage', () => {
    const cohort = greenCohort(1);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 5 });
    const futureRun = workout('future-run', '2026-11-09', 1, {
      weekNumber: 2,
      dayIndex: 1,
      description: 'Legacy repeat wording',
    });
    const result = buildRecommendation(input({
      plan: plan(1),
      workouts: [...cohort.workouts, futureRun],
      logs: cohort.logs,
    }));
    expect(result.action).toBe('repeat');
    expect(result.futureWorkoutDiff[0]).toMatchObject({
      current: { description: 'Legacy repeat wording' },
      proposed: {
        description: buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, 1)[0]!.workouts[1]!.description,
      },
      changed: true,
    });
  });

  it('includes every future workout in date/id order and applies the proposed stage on progress', () => {
    const cohort = greenCohort();
    const futureRest = workout('future-rest', '2026-11-08', 0, {
      weekNumber: 2,
      dayIndex: 0,
      workoutType: 'rest',
      plannedDurationMinutes: null,
      prescription: null,
    });
    const futureRun = workout('future-run', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const futureAlreadyTarget = workout('future-target', '2026-11-11', 1, { weekNumber: 2, dayIndex: 3 });
    const result = buildRecommendation(input({
      workouts: [futureRun, ...cohort.workouts, futureAlreadyTarget, futureRest],
      logs: cohort.logs,
    }));

    expect(result.futureWorkoutDiff.map((entry) => entry.id)).toEqual([
      'future-rest',
      'future-run',
      'future-target',
    ]);
    expect(result.futureWorkoutDiff[0]).toMatchObject({
      scheduledDate: '2026-11-08',
      weekNumber: 2,
      dayIndex: 0,
      current: { workoutType: 'rest', plannedDurationMinutes: null, prescription: null },
      proposed: { workoutType: 'rest', plannedDurationMinutes: null, prescription: null },
      changed: false,
    });
    expect(result.futureWorkoutDiff[1]).toMatchObject({
      scheduledDate: '2026-11-09',
      weekNumber: 2,
      dayIndex: 1,
      current: { workoutType: 'run_walk', plannedDurationMinutes: 28, prescription: { stageIndex: 0 } },
      proposed: { workoutType: 'run_walk', plannedDurationMinutes: 30, prescription: { stageIndex: 1 } },
      changed: true,
    });
    expect(result.futureWorkoutDiff[2]).toMatchObject({
      current: { workoutType: 'run_walk', plannedDurationMinutes: 30, prescription: { stageIndex: 1 } },
      proposed: { workoutType: 'run_walk', plannedDurationMinutes: 30, prescription: { stageIndex: 1 } },
      changed: false,
    });
  });

  it('applies the previous stage on reduce while leaving rest unchanged', () => {
    const cohort = greenCohort(2);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 7 });
    const futureRun = workout('future-run', '2026-11-09', 2, { weekNumber: 2, dayIndex: 1 });
    const futureRest = workout('future-rest', '2026-11-08', 2, {
      weekNumber: 2,
      dayIndex: 0,
      workoutType: 'rest',
      plannedDurationMinutes: null,
      prescription: null,
    });
    const result = buildRecommendation(input({
      plan: plan(2),
      workouts: [...cohort.workouts, futureRest, futureRun],
      logs: cohort.logs,
    }));

    expect(result.action).toBe('reduce');
    expect(result.futureWorkoutDiff[0]).toMatchObject({ id: 'future-rest', changed: false });
    expect(result.futureWorkoutDiff[1]).toMatchObject({
      id: 'future-run',
      current: { workoutType: 'run_walk', plannedDurationMinutes: 31, prescription: { stageIndex: 2 } },
      proposed: { workoutType: 'run_walk', plannedDurationMinutes: 30, prescription: { stageIndex: 1 } },
      changed: true,
    });
  });

  it.each(['repeat', 'hold', 'stop'] as const)('leaves all future workouts unchanged on %s', (action) => {
    const cohort = greenCohort(1);
    let activeSafetyLock: RecommendationSafetyLock | null = null;
    if (action === 'repeat') cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 5 });
    if (action === 'hold') cohort.logs = [cohort.logs[0]!, cohort.logs[2]!];
    if (action === 'stop') activeSafetyLock = lock({ sourceLogId: null });
    const futureStage = action === 'repeat' ? 1 : 0;
    const futureRun = workout('future-run', '2026-11-09', futureStage, { weekNumber: 2, dayIndex: 1 });
    const expectedDescription = buildBeginnerSchedule(1, BEGINNER_5K_CONFIG, futureStage)[0]!.workouts[1]!.description;
    const result = buildRecommendation(input({
      plan: plan(1),
      workouts: [...cohort.workouts, futureRun],
      logs: cohort.logs,
      activeSafetyLock,
    }));

    expect(result.action).toBe(action);
    expect(result.futureWorkoutDiff).toHaveLength(1);
    expect(result.futureWorkoutDiff[0]).toMatchObject({
      id: 'future-run',
      current: {
        workoutType: 'run_walk',
        description: expectedDescription,
        plannedDurationMinutes: futureStage === 1 ? 30 : 28,
        prescription: { stageIndex: futureStage },
      },
      proposed: {
        workoutType: 'run_walk',
        description: expectedDescription,
        plannedDurationMinutes: futureStage === 1 ? 30 : 28,
        prescription: { stageIndex: futureStage },
      },
      changed: false,
    });
  });

  it('keeps stage-zero reduction at stage zero in the future diff', () => {
    const cohort = greenCohort(0);
    cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 7 });
    const futureRun = workout('future-run', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const result = buildRecommendation(input({ workouts: [...cohort.workouts, futureRun], logs: cohort.logs }));
    expect(result).toMatchObject({ action: 'reduce', proposedStage: 0 });
    expect(result.futureWorkoutDiff[0]).toMatchObject({
      current: { prescription: { stageIndex: 0 } },
      proposed: { prescription: { stageIndex: 0 } },
      changed: false,
    });
  });
});

describe('recommendation apply eligibility', () => {
  it('allows progress when pure inputs default serverDate to asOfDate and a future week exists', () => {
    const result = buildRecommendation(applicableInput());
    expect(result).toMatchObject({ action: 'progress', canApply: true, applyBlockers: [] });
  });

  it.each(['archived', 'completed'] as const)('blocks apply for a %s plan', (status) => {
    const result = buildRecommendation(applicableInput({ plan: plan(0, { status }) }));
    expect(result).toMatchObject({
      action: 'progress',
      canApply: false,
      applyBlockers: ['PLAN_NOT_ACTIVE'],
    });
  });

  it.each(['repeat', 'reduce'] as const)('allows %s with a future week', (action) => {
    const cohort = greenCohort(1);
    if (action === 'repeat') cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 5 });
    else cohort.logs[0] = log(cohort.workouts[0]!, { perceivedEffort: 7 });
    const future = workout('future-run', '2026-11-09', 1, { weekNumber: 2, dayIndex: 1 });
    const result = buildRecommendation(applicableInput({
      plan: plan(1),
      workouts: [...cohort.workouts, future],
      logs: cohort.logs,
    }));
    expect(result).toMatchObject({ action, canApply: true, applyBlockers: [] });
  });

  it('never allows hold even when every other condition passes', () => {
    const cohort = greenCohort();
    cohort.logs = [cohort.logs[0]!, cohort.logs[2]!];
    const future = workout('future-run', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const result = buildRecommendation(applicableInput({
      workouts: [...cohort.workouts, future],
      logs: cohort.logs,
    }));
    expect(result).toMatchObject({
      action: 'hold',
      canApply: false,
      applyBlockers: ['ACTION_NOT_APPLICABLE'],
    });
  });

  it('never allows stop and orders action before safety lock', () => {
    const result = buildRecommendation(applicableInput({
      activeSafetyLock: lock({ sourceLogId: null }),
      serverDate: '2026-11-07',
    }));
    expect(result).toMatchObject({
      action: 'stop',
      canApply: false,
      applyBlockers: ['ACTION_NOT_APPLICABLE', 'SAFETY_LOCK', 'AS_OF_DATE_MISMATCH'],
    });
  });

  it('blocks a stale asOf date', () => {
    const result = buildRecommendation(applicableInput({ serverDate: '2026-11-07' }));
    expect(result).toMatchObject({ canApply: false, applyBlockers: ['AS_OF_DATE_MISMATCH'] });
  });

  it('blocks when no later plan weeks remain', () => {
    const result = buildRecommendation(input());
    expect(result).toMatchObject({ canApply: false, applyBlockers: ['NO_FUTURE_WEEKS'] });
  });

  it('blocks logs linked to future-week workouts', () => {
    const value = applicableInput();
    const future = value.workouts.at(-1)!;
    const result = buildRecommendation({ ...value, logs: [...value.logs, log(future)] });
    expect(result).toMatchObject({ canApply: false, applyBlockers: ['FUTURE_WORKOUT_LOGS'] });
  });

  it('blocks matching prior evidence even when a different fingerprint is latest', () => {
    const value = applicableInput();
    const first = buildRecommendation(value);
    const second = buildRecommendation({
      ...value,
      appliedEvidenceFingerprints: [first.evidenceFingerprint, 'f'.repeat(64)],
    });
    expect(second.evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(second).toMatchObject({
      canApply: false,
      applyBlockers: ['EVIDENCE_ALREADY_APPLIED'],
    });
  });

  it('allows when no prior evidence fingerprint matches', () => {
    const result = buildRecommendation(applicableInput({
      appliedEvidenceFingerprints: ['f'.repeat(64)],
    }));
    expect(result).toMatchObject({ canApply: true, applyBlockers: [] });
  });

  it('orders date, future-log, and already-applied blockers', () => {
    const value = applicableInput();
    const evidenceFingerprint = buildRecommendation(value).evidenceFingerprint;
    const future = value.workouts.at(-1)!;
    const result = buildRecommendation({
      ...value,
      serverDate: '2026-11-07',
      logs: [...value.logs, log(future)],
      appliedEvidenceFingerprints: [evidenceFingerprint],
    });
    expect(result.applyBlockers).toEqual([
      'AS_OF_DATE_MISMATCH',
      'FUTURE_WORKOUT_LOGS',
      'EVIDENCE_ALREADY_APPLIED',
    ]);
    expect(result.canApply).toBe(false);
  });
});

describe('recommendation response contract and fingerprint', () => {
  it('returns the complete read-only preview contract', () => {
    const result = buildRecommendation(input());
    expect(result).toMatchObject({
      action: 'progress',
      reasonCodes: ['THREE_GREEN_SESSIONS'],
      canApply: false,
      applyBlockers: ['NO_FUTURE_WEEKS'],
      safetyLocked: false,
      currentStage: 0,
      proposedStage: 1,
      rulesVersion: RECOMMENDATION_RULES_VERSION,
      expectedScheduleVersion: 7,
      asOfDate: AS_OF,
      sourceWorkoutIds: ['w-1', 'w-2', 'w-3'],
      sourceLogIds: ['log-w-1', 'log-w-2', 'log-w-3'],
      futureWorkoutDiff: [],
    });
    expect(result.cohortEvaluations).toHaveLength(3);
    expect(result.evidenceFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(result.previewFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(result.fingerprint).toBe(result.previewFingerprint);
  });

  it('does not mutate its inputs', () => {
    const value = input();
    const before = structuredClone(value);
    buildRecommendation(value);
    expect(value).toEqual(before);
  });

  it('is stable across repeated evaluation and input array ordering', () => {
    const cohort = greenCohort();
    const future = [
      workout('future-z', '2026-11-11', 0, { weekNumber: 2, dayIndex: 3 }),
      workout('future-a', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 }),
    ];
    const value = input({ workouts: [...cohort.workouts, ...future], logs: cohort.logs });
    const first = buildRecommendation(value);
    const reordered = input({
      workouts: [...value.workouts].reverse(),
      logs: [...value.logs].reverse(),
    });
    const reorderedResult = buildRecommendation(reordered);
    expect(buildRecommendation(value).previewFingerprint).toBe(first.previewFingerprint);
    expect(buildRecommendation(value).evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(reorderedResult.previewFingerprint).toBe(first.previewFingerprint);
    expect(reorderedResult.evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(reorderedResult.futureWorkoutDiff.map((entry) => entry.id)).toEqual([
      'future-a',
      'future-z',
    ]);
  });

  it('changes both fingerprints when a selected source log updatedAt changes', () => {
    const value = input();
    const first = buildRecommendation(value);
    value.logs[0] = { ...value.logs[0]!, updatedAt: '2026-11-06T12:01:00.000Z' };
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(first.evidenceFingerprint);
  });

  it('changes both fingerprints when a selected source workout updatedAt changes', () => {
    const value = input();
    const first = buildRecommendation(value);
    value.workouts[0] = { ...value.workouts[0]!, updatedAt: '2026-11-06T12:01:00.000Z' };
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(first.evidenceFingerprint);
  });

  it('changes both fingerprints when the result changes even with unchanged source timestamps', () => {
    const value = input();
    const first = buildRecommendation(value);
    value.logs[0] = { ...value.logs[0]!, outcome: 'partial' };
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(first.evidenceFingerprint);
  });

  it.each([
    { name: 'RPE', patch: { perceivedEffort: 4 } },
    { name: 'duration', patch: { durationMinutes: 29 } },
  ])('binds selected log $name content even when result and updatedAt stay unchanged', ({ patch }) => {
    const value = input();
    const before = buildRecommendation(value);
    value.logs[0] = { ...value.logs[0]!, ...patch };
    const after = buildRecommendation(value);
    expect(after.action).toBe(before.action);
    expect(after.cohortEvaluations).toEqual(before.cohortEvaluations);
    expect(after.previewFingerprint).not.toBe(before.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(before.evidenceFingerprint);
  });

  it('binds selected workout content in both fingerprints even when result and updatedAt stay unchanged', () => {
    const value = input();
    const before = buildRecommendation(value);
    value.workouts[0] = { ...value.workouts[0]!, description: 'Updated workout description' };
    const after = buildRecommendation(value);
    expect(after.action).toBe(before.action);
    expect(after.cohortEvaluations[0]?.evaluation).toBe('green');
    expect(after.previewFingerprint).not.toBe(before.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(before.evidenceFingerprint);
  });

  it('canonicalizes selected workout and log object key order in both fingerprints', () => {
    const value = input();
    const first = buildRecommendation(value);
    value.workouts[0] = Object.fromEntries(Object.entries(value.workouts[0]!).reverse()) as unknown as RecommendationWorkout;
    value.logs[0] = Object.fromEntries(Object.entries(value.logs[0]!).reverse()) as unknown as RecommendationLog;
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).toBe(first.evidenceFingerprint);
  });

  it('binds the exact future-workout diff only in the preview fingerprint', () => {
    const cohort = greenCohort();
    const future = workout('future-run', '2026-11-09', 0, { weekNumber: 2, dayIndex: 1 });
    const value = input({ workouts: [...cohort.workouts, future], logs: cohort.logs });
    const before = buildRecommendation(value);
    value.workouts.at(-1)!.plannedDurationMinutes = 29;
    const after = buildRecommendation(value);
    expect(after.futureWorkoutDiff).not.toEqual(before.futureWorkoutDiff);
    expect(after.previewFingerprint).not.toBe(before.previewFingerprint);
    expect(after.evidenceFingerprint).toBe(before.evidenceFingerprint);
  });

  it('keeps evidence stable across date and schedule-version changes while preview binds both', () => {
    const value = input();
    const first = buildRecommendation(value);
    const laterDate = buildRecommendation(input({ asOfDate: '2026-11-07' }));
    const nextVersion = buildRecommendation(input({ plan: plan(0, { scheduleVersion: 8 }) }));
    const laterPlanUpdate = buildRecommendation(input({ plan: plan(0, { updatedAt: '2026-11-06T12:01:00.000Z' }) }));

    expect(laterDate.evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(nextVersion.evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(laterPlanUpdate.evidenceFingerprint).toBe(first.evidenceFingerprint);
    expect(laterDate.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(nextVersion.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(laterPlanUpdate.previewFingerprint).not.toBe(first.previewFingerprint);
  });

  it.each(['archived', 'completed'] as const)('invalidates only the preview fingerprint when status becomes %s', (status) => {
    const value = applicableInput();
    const first = buildRecommendation(value);
    const after = buildRecommendation({
      ...value,
      plan: plan(0, { status }),
    });

    expect(after.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).toBe(first.evidenceFingerprint);
  });

  it('ignores updates to workouts and logs outside the selected cohort', () => {
    const value = input({
      workouts: [
        workout('w-old', '2026-10-26'),
        ...greenCohort().workouts,
        workout('w-future', '2026-11-09'),
      ],
      logs: [
        log(workout('w-old', '2026-10-26'), { updatedAt: '2026-11-06T12:00:00.000Z' }),
        ...greenCohort().logs,
        log(workout('w-future', '2026-11-09')),
      ],
    });
    const first = buildRecommendation(value);
    value.workouts[0] = { ...value.workouts[0]!, updatedAt: '2026-11-06T13:00:00.000Z' };
    value.logs[0] = { ...value.logs[0]!, notes: 'ignored', updatedAt: '2026-11-06T13:00:00.000Z' } as RecommendationLog;
    value.workouts.at(-1)!.updatedAt = '2026-11-06T13:00:00.000Z';
    value.logs.at(-1)!.updatedAt = '2026-11-06T13:00:00.000Z';
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).toBe(first.evidenceFingerprint);
  });

  it('includes active lock identity and creation time in both fingerprints', () => {
    const value = input({ activeSafetyLock: lock({ sourceLogId: null }) });
    const first = buildRecommendation(value);
    value.activeSafetyLock = lock({ sourceLogId: null, createdAt: '2026-11-06T13:01:00.000Z' });
    const after = buildRecommendation(value);
    expect(after.previewFingerprint).not.toBe(first.previewFingerprint);
    expect(after.evidenceFingerprint).not.toBe(first.evidenceFingerprint);
  });

  it.each(['2024-02-29', '2026-11-06'])('accepts valid UTC date %s', (date) => {
    expect(isUtcCalendarDate(date)).toBe(true);
  });

  it.each(['2026-02-29', '2026-02-30', '2026-13-01', '2026-11-06T00:00:00.000Z', '11/06/2026', ''])('rejects invalid UTC date %s', (date) => {
    expect(isUtcCalendarDate(date)).toBe(false);
  });
});
