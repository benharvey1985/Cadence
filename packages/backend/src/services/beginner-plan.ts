import type {
  BeginnerPlanConfig,
  BeginnerPrescription,
  BeginnerPrescriptionSegment,
  BeginnerStage,
} from '../db/schema/plan-templates';

export const BEGINNER_GENERATOR_VERSION = 'beginner-5k-v1' as const;

const intervalStage = (
  index: number,
  label: string,
  runSeconds: number,
  walkSeconds: number,
  repetitions: number,
): BeginnerStage => ({
  index,
  label,
  mainWork: Array.from({ length: repetitions * 2 }, (_, segmentIndex) => ({
    type: (segmentIndex % 2 === 0 ? 'run' : 'walk') as 'run' | 'walk',
    durationSeconds: segmentIndex % 2 === 0 ? runSeconds : walkSeconds,
  })),
});

export const BEGINNER_5K_STAGES: BeginnerStage[] = [
  intervalStage(0, '6 × (1 min run / 2 min walk)', 60, 120, 6),
  intervalStage(1, '8 × (1 min run / 90 sec walk)', 60, 90, 8),
  intervalStage(2, '6 × (90 sec run / 2 min walk)', 90, 120, 6),
  intervalStage(3, '4 × (3 min run / 2 min walk)', 180, 120, 4),
  intervalStage(4, '3 × (5 min run / 3 min walk)', 300, 180, 3),
  intervalStage(5, '2 × (8 min run / 3 min walk)', 480, 180, 2),
  { index: 6, label: '20 min continuous easy run', mainWork: [{ type: 'run', durationSeconds: 1200 }] },
  { index: 7, label: '25 min continuous easy run', mainWork: [{ type: 'run', durationSeconds: 1500 }] },
  { index: 8, label: '30 min continuous easy run', mainWork: [{ type: 'run', durationSeconds: 1800 }] },
];

export const BEGINNER_5K_CONFIG: BeginnerPlanConfig = {
  schemaVersion: 1,
  generatorVersion: BEGINNER_GENERATOR_VERSION,
  sessionsPerWeek: 3,
  sessionDays: [1, 3, 5],
  warmupMinutes: 5,
  cooldownMinutes: 5,
  initialStage: 0,
  targetRpe: { min: 2, max: 4 },
  stages: BEGINNER_5K_STAGES,
};

export type SupportedBeginnerPlan = {
  generatorVersion: typeof BEGINNER_GENERATOR_VERSION;
  rulesSnapshot: BeginnerPlanConfig;
  currentStage: number;
  startDate?: string;
};

export interface BeginnerScheduleWorkout {
  dayIndex: number;
  workoutType: 'rest' | 'run_walk' | 'easy_run';
  description: string;
  distanceKm: null;
  durationMinutes: null;
  plannedDurationMinutes: number | null;
  paceTarget: null;
  prescription: BeginnerPrescription | null;
}

export interface BeginnerScheduleWeek {
  weekNumber: number;
  phase: 'base';
  totalMileage: null;
  isRecoveryWeek: false;
  workouts: BeginnerScheduleWorkout[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function segmentsMatch(expected: BeginnerPrescriptionSegment[], actual: unknown): boolean {
  return Array.isArray(actual) && actual.length === expected.length && actual.every((segment, index) => {
    const expectedSegment = expected[index]!;
    return isRecord(segment) && segment.type === expectedSegment.type &&
      segment.durationSeconds === expectedSegment.durationSeconds;
  });
}

export function isBeginnerPlanConfig(value: unknown): value is BeginnerPlanConfig {
  if (!isRecord(value) || value.schemaVersion !== 1 ||
    value.generatorVersion !== BEGINNER_GENERATOR_VERSION ||
    value.sessionsPerWeek !== 3 || value.warmupMinutes !== 5 || value.cooldownMinutes !== 5 ||
    value.initialStage !== 0 || !isRecord(value.targetRpe) ||
    value.targetRpe.min !== 2 || value.targetRpe.max !== 4 ||
    !Array.isArray(value.sessionDays) || value.sessionDays.length !== 3 ||
    value.sessionDays[0] !== 1 || value.sessionDays[1] !== 3 || value.sessionDays[2] !== 5 ||
    !Array.isArray(value.stages) || value.stages.length !== BEGINNER_5K_STAGES.length) {
    return false;
  }

  return value.stages.every((stage, index) => {
    const expected = BEGINNER_5K_STAGES[index]!;
    return isRecord(stage) && stage.index === expected.index &&
      typeof stage.label === 'string' && stage.label.length > 0 &&
      segmentsMatch(expected.mainWork, stage.mainWork);
  });
}

export function isSupportedBeginnerPlan<T>(plan: T): plan is T & SupportedBeginnerPlan {
  if (!isRecord(plan) || plan.generatorVersion !== BEGINNER_GENERATOR_VERSION ||
    !isBeginnerPlanConfig(plan.rulesSnapshot) || !Number.isInteger(plan.currentStage)) {
    return false;
  }
  const stage = plan.currentStage as number;
  return stage >= 0 && stage < plan.rulesSnapshot.stages.length;
}

function utcDateParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function isSundayUtcDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parts = utcDateParts(value);
  if (!parts) return false;
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  return date.getUTCDay() === 0;
}

export function getDefaultBeginnerStartDate(now: Date = new Date()): string {
  const today = new Date(0);
  today.setUTCFullYear(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysUntilSunday = (7 - today.getUTCDay()) % 7;
  today.setUTCDate(today.getUTCDate() + daysUntilSunday);
  return today.toISOString().slice(0, 10);
}

export function buildBeginnerPrescription(
  config: BeginnerPlanConfig,
  stageIndex: number,
): BeginnerPrescription {
  if (!isBeginnerPlanConfig(config) || !Number.isInteger(stageIndex) ||
    stageIndex < 0 || stageIndex >= config.stages.length) {
    throw new Error('Unsupported beginner stage');
  }
  const stage = config.stages[stageIndex]!;
  return {
    schemaVersion: 1,
    generatorVersion: BEGINNER_GENERATOR_VERSION,
    stageIndex,
    segments: [
      { type: 'walk', durationSeconds: config.warmupMinutes * 60 },
      ...stage.mainWork.map((segment) => ({ ...segment })),
      { type: 'walk', durationSeconds: config.cooldownMinutes * 60 },
    ],
  };
}

export function getPrescribedDurationMinutes(prescription: BeginnerPrescription): number {
  const totalSeconds = prescription.segments.reduce((sum, segment) => {
    if (!isPositiveInteger(segment.durationSeconds)) throw new Error('Invalid prescription segment duration');
    return sum + segment.durationSeconds;
  }, 0);
  return Math.ceil(totalSeconds / 60);
}

export function buildBeginnerSchedule(
  durationWeeks: number,
  config: BeginnerPlanConfig,
  stageIndex: number,
): BeginnerScheduleWeek[] {
  if (!isPositiveInteger(durationWeeks)) throw new Error('Beginner schedule duration must be a positive integer');
  const prescription = buildBeginnerPrescription(config, stageIndex);
  const plannedDurationMinutes = getPrescribedDurationMinutes(prescription);
  const stage = config.stages[stageIndex]!;

  return Array.from({ length: durationWeeks }, (_, index) => ({
    weekNumber: index + 1,
    phase: 'base' as const,
    totalMileage: null,
    isRecoveryWeek: false as const,
    workouts: Array.from({ length: 7 }, (_, dayIndex) => {
      if (!config.sessionDays.includes(dayIndex as 1 | 3 | 5)) {
        return {
          dayIndex,
          workoutType: 'rest' as const,
          description: 'Rest day',
          distanceKm: null,
          durationMinutes: null,
          plannedDurationMinutes: null,
          paceTarget: null,
          prescription: null,
        };
      }
      return {
        dayIndex,
        workoutType: stageIndex < 6 ? 'run_walk' as const : 'easy_run' as const,
        description: `${stage.label}; 5-min easy walk warm-up and cool-down`,
        distanceKm: null,
        durationMinutes: null,
        plannedDurationMinutes,
        paceTarget: null,
        prescription: { ...prescription, segments: prescription.segments.map((segment) => ({ ...segment })) },
      };
      }),
  }));
}
