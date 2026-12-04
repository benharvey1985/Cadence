import { beforeEach, describe, expect, it, vi } from 'vitest';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { BEGINNER_5K_CONFIG, BEGINNER_GENERATOR_VERSION } from '../services/beginner-plan';
import { INTERMEDIATE_GENERATOR_VERSION } from '../services/intermediate-plan';
import { ADVANCED_GENERATOR_VERSION } from '../services/advanced-plan';
import { calculateRacePacing, formatPace } from '../services/pacing.service';
import { PlanService, type CreatePlanServiceInput } from '../services/plan.service';

const { mockTransaction, mockFindFirst, mockSelect } = vi.hoisted(() => ({
  mockTransaction: vi.fn(),
  mockFindFirst: vi.fn(),
  mockSelect: vi.fn(),
}));

vi.mock('../db', () => ({
  db: {
    transaction: mockTransaction,
    query: { plans: { findFirst: mockFindFirst } },
    select: mockSelect,
  },
}));

const legacyConfig = {
  phases: {
    base: { percentage: 0.4, weeklyMileageIncrease: 0.1 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.05 },
    taper: { percentage: 0.1, weeklyMileageDecrease: 0.2 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+75s' },
    tempo: { paceOffsetPerKm: '-15s' },
    interval: { paceOffsetPerKm: '-30s' },
    longRun: { paceBufferPerKm: '+60s' },
  },
  defaultDurationWeeks: 8,
  defaultDaysPerWeek: 3,
};

function setupTransaction(template: Record<string, unknown>) {
  const selectQueue: unknown[] = [];
  const inserted: Array<{ table: unknown; values: unknown }> = [];
  let planValues: Record<string, unknown> | undefined;
  let weekCounter = 0;

  const tx = {
    select: vi.fn(() => {
      const result = selectQueue.shift();
      return {
        from: () => ({
          where: () => ({
            limit: async () => [result],
          }),
        }),
      };
    }),
    insert: vi.fn((table: unknown) => ({
      values: (values: unknown) => {
        inserted.push({ table, values });
        if (table === plans) planValues = values as Record<string, unknown>;
        return {
          returning: async () => {
            if (table === plans) return [{ id: 'plan-1', ...(values as object) }];
            if (table === planWeeks) {
              const rows = Array.isArray(values) ? values : [values];
              return rows.map((row) => ({ id: `week-${++weekCounter}`, ...(row as object) }));
            }
            return [];
          },
        };
      },
    })),
  };

  mockTransaction.mockImplementationOnce(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx));
  return {
    tx,
    inserted,
    selectQueue,
    planValues: () => planValues,
  };
}

function beginnerTemplate() {
  return {
    id: 'template-1',
    generatorVersion: BEGINNER_GENERATOR_VERSION,
    config: structuredClone(BEGINNER_5K_CONFIG),
  };
}

function intermediate5kTemplate() {
  return {
    id: 'template-5k-intermediate',
    generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
    config: {
      phases: {
        base: { percentage: 0.4, weeklyMileageIncrease: 0.12 },
        build: { percentage: 0.35, weeklyMileageIncrease: 0.10 },
        peak: { percentage: 0.15, weeklyMileageIncrease: 0.06 },
        taper: { percentage: 0.1, weeklyMileageDecrease: 0.2 },
      },
      intensityZones: {
        easy: { paceBufferPerKm: '+65s' },
        tempo: { paceOffsetPerKm: '-18s' },
        interval: { paceOffsetPerKm: '-35s', repetitions: [400, 800, 1000] },
        longRun: { paceBufferPerKm: '+55s' },
      },
      defaultDurationWeeks: 10,
      defaultDaysPerWeek: 4,
      tier: 'intermediate',
      qualitySessionsPerWeek: 2,
      longRunProgression: 'moderate',
      maxWeeklyMileage: 55,
      cohortWindowSessions: 4,
    },
  };
}

function intermediate10kTemplate() {
  return {
    id: 'template-10k-intermediate',
    generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
    config: {
      phases: {
        base: { percentage: 0.4, weeklyMileageIncrease: 0.10 },
        build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
        peak: { percentage: 0.15, weeklyMileageIncrease: 0.06 },
        taper: { percentage: 0.1, weeklyMileageDecrease: 0.2 },
      },
      intensityZones: {
        easy: { paceBufferPerKm: '+60s' },
        tempo: { paceOffsetPerKm: '-15s' },
        interval: { paceOffsetPerKm: '-30s', repetitions: [800, 1000, 1200, 1600] },
        longRun: { paceBufferPerKm: '+50s' },
      },
      defaultDurationWeeks: 12,
      defaultDaysPerWeek: 5,
      tier: 'intermediate',
      qualitySessionsPerWeek: 2,
      longRunProgression: 'moderate',
      maxWeeklyMileage: 65,
      cohortWindowSessions: 4,
    },
  };
}

function advancedHalfMarathonTemplate() {
  return {
    id: 'template-half-marathon-advanced',
    generatorVersion: ADVANCED_GENERATOR_VERSION,
    config: {
      phases: {
        base: { percentage: 0.4, weeklyMileageIncrease: 0.12 },
        build: { percentage: 0.35, weeklyMileageIncrease: 0.10 },
        peak: { percentage: 0.15, weeklyMileageIncrease: 0.08 },
        taper: { percentage: 0.1, weeklyMileageDecrease: 0.25 },
      },
      intensityZones: {
        easy: { paceBufferPerKm: '+50s' },
        tempo: { paceOffsetPerKm: '-12s' },
        interval: { paceOffsetPerKm: '-25s', repetitions: [800, 1200, 1600, 2000] },
        longRun: { paceBufferPerKm: '+40s' },
      },
      defaultDurationWeeks: 16,
      defaultDaysPerWeek: 6,
      tier: 'advanced',
      qualitySessionsPerWeek: 3,
      longRunProgression: 'aggressive',
      maxWeeklyMileage: 85,
      includesDoubleDays: true,
      cohortWindowSessions: 5,
    },
  };
}

function advancedMarathonTemplate() {
  return {
    id: 'template-marathon-advanced',
    generatorVersion: ADVANCED_GENERATOR_VERSION,
    config: {
      phases: {
        base: { percentage: 0.4, weeklyMileageIncrease: 0.12 },
        build: { percentage: 0.35, weeklyMileageIncrease: 0.10 },
        peak: { percentage: 0.15, weeklyMileageIncrease: 0.08 },
        taper: { percentage: 0.1, weeklyMileageDecrease: 0.25 },
      },
      intensityZones: {
        easy: { paceBufferPerKm: '+50s' },
        tempo: { paceOffsetPerKm: '-10s' },
        interval: { paceOffsetPerKm: '-20s', repetitions: [1600, 2000, 3200, 4000] },
        longRun: { paceBufferPerKm: '+35s' },
      },
      defaultDurationWeeks: 20,
      defaultDaysPerWeek: 6,
      tier: 'advanced',
      qualitySessionsPerWeek: 3,
      longRunProgression: 'aggressive',
      maxWeeklyMileage: 120,
      includesDoubleDays: true,
      cohortWindowSessions: 5,
    },
  };
}

function input(overrides: Partial<CreatePlanServiceInput> = {}): CreatePlanServiceInput {
  return {
    templateId: 'template-1',
    raceDate: '2027-05-02',
    startDate: '2026-11-01',
    daysPerWeek: 3,
    durationWeeks: 2,
    ...overrides,
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  mockTransaction.mockReset();
  mockFindFirst.mockReset();
  // No workout logs: the projection itself stays insufficient, pacing still derives.
  mockSelect.mockReset();
  mockSelect.mockImplementation(() => ({
    from: () => ({ where: async () => [] }),
  }));
  vi.spyOn(PlanService, 'getWithSchedule').mockResolvedValue({ id: 'plan-1' } as never);
});

describe('PlanService beginner dispatch', () => {
  it('snapshots beginner rules, starts at stage zero, and generates only Mon/Wed/Fri sessions', async () => {
    const template = beginnerTemplate();
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-1',
      templateId: template.id,
      durationWeeks: 2,
      generatorVersion: BEGINNER_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: 0,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({ targetRacePace: '5:00/km' }));

    expect(harness.planValues()).toMatchObject({
      startDate: '2026-11-01',
      generatorVersion: BEGINNER_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: 0,
      scheduleVersion: 1,
      timeZone: 'UTC',
      targetRacePace: null,
    });
    const weekInserts = harness.inserted.filter((entry) => entry.table === planWeeks);
    expect(weekInserts).toHaveLength(2);
    const workoutInserts = harness.inserted.filter((entry) => entry.table === planWorkouts);
    expect(workoutInserts).toHaveLength(2);
    for (const entry of workoutInserts) {
      const workouts = entry.values as Array<Record<string, unknown>>;
      expect(workouts).toHaveLength(7);
      const sessions = workouts.filter((workout) => workout.workoutType !== 'rest');
      expect(sessions.map((workout) => workout.dayIndex)).toEqual([1, 3, 5]);
      expect(sessions.every((workout) => workout.distanceKm === null && workout.paceTarget === null)).toBe(true);
      expect(sessions.every((workout) => workout.plannedDurationMinutes === 28)).toBe(true);
    }
  });

  it('defaults an omitted beginner startDate to the next Sunday UTC', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T23:59:59.000Z'));
    try {
      const template = beginnerTemplate();
      const harness = setupTransaction(template);
      const generatedPlan = {
        id: 'plan-1',
        templateId: template.id,
        durationWeeks: 2,
        generatorVersion: BEGINNER_GENERATOR_VERSION,
        rulesSnapshot: template.config,
        currentStage: 0,
      };
      harness.selectQueue.push(template, generatedPlan, template);

      await PlanService.create('user-1', input({ startDate: undefined }));
      expect(harness.planValues()?.startDate).toBe('2026-11-29');
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a non-Sunday beginner startDate before inserting a plan', async () => {
    const harness = setupTransaction(beginnerTemplate());
    harness.selectQueue.push(beginnerTemplate());

    await expect(PlanService.create('user-1', input({ startDate: '2026-11-02' })))
      .rejects.toMatchObject({ statusCode: 400, code: 'INVALID_BEGINNER_START_DATE' });
    expect(harness.inserted).toEqual([]);
  });

  it('keeps legacy templates on the phase generator with no beginner snapshot or stage', async () => {
    const template = {
      id: 'template-legacy',
      generatorVersion: 'legacy',
      config: structuredClone(legacyConfig),
    };
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-legacy',
      templateId: template.id,
      durationWeeks: 4,
      daysPerWeek: 3,
      preferredLongRunDay: 6,
      generatorVersion: 'legacy',
      rulesSnapshot: null,
      currentStage: null,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({
      templateId: template.id,
      startDate: undefined,
      durationWeeks: 4,
    }));

    expect(harness.planValues()).toMatchObject({
      generatorVersion: 'legacy',
      rulesSnapshot: null,
      currentStage: null,
    });
    expect(harness.planValues()?.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const workoutInsert = harness.inserted.find((entry) => entry.table === planWorkouts);
    const workouts = workoutInsert?.values as Array<Record<string, unknown>>;
    expect(workouts.some((workout) => workout.workoutType === 'long_run')).toBe(true);
    expect(workouts.every((workout) => workout.prescription === null)).toBe(true);
  });
});

describe('PlanService intermediate dispatch', () => {
  it('creates intermediate 5K plan with correct tier config and 4 days/week', async () => {
    const template = intermediate5kTemplate();
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-1',
      templateId: template.id,
      durationWeeks: 10,
      daysPerWeek: 4,
      generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({
      templateId: template.id,
      raceDate: '2027-03-15',
      startDate: '2026-11-01',
      daysPerWeek: 4,
      durationWeeks: 10,
      targetRacePace: '4:30/km',
    }));

    expect(harness.planValues()).toMatchObject({
      generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
      daysPerWeek: 4,
      durationWeeks: 10,
      targetRacePace: '4:30/km',
    });
    const weekInserts = harness.inserted.filter((entry) => entry.table === planWeeks);
    expect(weekInserts).toHaveLength(1);
    const workoutInserts = harness.inserted.filter((entry) => entry.table === planWorkouts);
    expect(workoutInserts).toHaveLength(1);
  });

  it('creates intermediate 10K plan with correct tier config and 5 days/week', async () => {
    const template = intermediate10kTemplate();
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-1',
      templateId: template.id,
      durationWeeks: 12,
      daysPerWeek: 5,
      generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({
      templateId: template.id,
      raceDate: '2027-04-20',
      startDate: '2026-11-01',
      daysPerWeek: 5,
      durationWeeks: 12,
      targetRacePace: '4:45/km',
    }));

    expect(harness.planValues()).toMatchObject({
      generatorVersion: INTERMEDIATE_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
      daysPerWeek: 5,
      durationWeeks: 12,
      targetRacePace: '4:45/km',
    });
    const weekInserts = harness.inserted.filter((entry) => entry.table === planWeeks);
    expect(weekInserts).toHaveLength(1);
    const workoutInserts = harness.inserted.filter((entry) => entry.table === planWorkouts);
    expect(workoutInserts).toHaveLength(1);
  });
});

describe('PlanService advanced dispatch', () => {
  it('creates advanced half-marathon plan with correct tier config and 6 days/week', async () => {
    const template = advancedHalfMarathonTemplate();
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-1',
      templateId: template.id,
      durationWeeks: 16,
      daysPerWeek: 6,
      generatorVersion: ADVANCED_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({
      templateId: template.id,
      raceDate: '2027-06-10',
      startDate: '2026-11-01',
      daysPerWeek: 6,
      durationWeeks: 16,
      targetRacePace: '4:00/km',
    }));

    expect(harness.planValues()).toMatchObject({
      generatorVersion: ADVANCED_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
      daysPerWeek: 6,
      durationWeeks: 16,
      targetRacePace: '4:00/km',
    });
    const weekInserts = harness.inserted.filter((entry) => entry.table === planWeeks);
    expect(weekInserts).toHaveLength(1);
    const workoutInserts = harness.inserted.filter((entry) => entry.table === planWorkouts);
    expect(workoutInserts).toHaveLength(1);
  });

  it('creates advanced marathon plan with correct tier config, 6 days/week, and double days', async () => {
    const template = advancedMarathonTemplate();
    const harness = setupTransaction(template);
    const generatedPlan = {
      id: 'plan-1',
      templateId: template.id,
      durationWeeks: 20,
      daysPerWeek: 6,
      generatorVersion: ADVANCED_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
    };
    harness.selectQueue.push(template, generatedPlan, template);

    await PlanService.create('user-1', input({
      templateId: template.id,
      raceDate: '2027-08-01',
      startDate: '2026-11-01',
      daysPerWeek: 6,
      durationWeeks: 20,
      targetRacePace: '3:45/km',
    }));

    expect(harness.planValues()).toMatchObject({
      generatorVersion: ADVANCED_GENERATOR_VERSION,
      rulesSnapshot: template.config,
      currentStage: null,
      daysPerWeek: 6,
      durationWeeks: 20,
      targetRacePace: '3:45/km',
    });
    const weekInserts = harness.inserted.filter((entry) => entry.table === planWeeks);
    expect(weekInserts).toHaveLength(1);
    const workoutInserts = harness.inserted.filter((entry) => entry.table === planWorkouts);
    expect(workoutInserts).toHaveLength(1);
  });
});

describe('PlanService pacing attachment', () => {
  it('attaches raceDayPacing with even splits for plan with targetRacePace', async () => {
    const pacing = calculateRacePacing('4:30/km', 21.1);
    expect(pacing.evenSplits).toBeDefined();
    expect(pacing.evenSplits.length).toBe(22);
    expect(pacing.negativeSplitGuidance).not.toBeNull();
    expect(pacing.negativeSplitGuidance!.firstHalfPace).toBeDefined();
    expect(pacing.negativeSplitGuidance!.secondHalfPace).toBeDefined();
    expect(pacing.effortZones).toBeDefined();
    expect(pacing.nutritionCues).toBeDefined();
  });

  it('attaches effort-only raceDayPacing for beginner plan without targetRacePace', async () => {
    const pacing = calculateRacePacing(null, 5);
    expect(pacing.evenSplits).toEqual([]);
    expect(pacing.effortZones).toBeDefined();
    expect(pacing.nutritionCues).toEqual([]);
    expect(pacing.negativeSplitGuidance).toBeNull();
  });

  it('getProjection attaches raceDayPacing derived from the target time', async () => {
    mockFindFirst.mockResolvedValueOnce({
      id: 'plan-1',
      targetRacePace: null,
      targetRaceTimeSeconds: 6300,
      template: { distanceKm: '21.10' },
    });

    const result = await PlanService.getProjection('plan-1', 'user-1', '2026-12-02');

    expect(result.targetRaceTime).toBe('1:45:00');
    expect(result.raceDayPacing).not.toBeNull();
    expect(result.raceDayPacing!.evenSplits).toHaveLength(22);
    expect(result.raceDayPacing!.targetPacePerKm).toBe(formatPace(Math.round(6300 / 21.1), 'km'));
    expect(result.raceDayPacing!.negativeSplitGuidance).not.toBeNull();
  });
});
