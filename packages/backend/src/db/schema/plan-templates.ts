import { pgTable, uuid, text, timestamp, decimal, integer, jsonb, unique } from 'drizzle-orm/pg-core';

export type TemplateConfig = {
  phases: {
    base: { percentage: number; weeklyMileageIncrease: number };
    build: { percentage: number; weeklyMileageIncrease: number };
    peak: { percentage: number; weeklyMileageIncrease: number };
    taper: { percentage: number; weeklyMileageDecrease: number };
  };
  intensityZones: {
    easy: { paceBufferPerKm: string };
    tempo: { paceOffsetPerKm: string };
    interval: { paceOffsetPerKm: string; repetitions?: number[] };
    longRun: { paceBufferPerKm: string };
  };
  defaultDurationWeeks: number;
  defaultDaysPerWeek: number;
};

export type BeginnerPrescriptionSegment = {
  type: 'walk' | 'run';
  durationSeconds: number;
};

export type BeginnerStage = {
  index: number;
  label: string;
  mainWork: BeginnerPrescriptionSegment[];
};

export type BeginnerPlanConfig = {
  schemaVersion: 1;
  generatorVersion: 'beginner-5k-v1';
  sessionsPerWeek: 3;
  sessionDays: [1, 3, 5];
  warmupMinutes: 5;
  cooldownMinutes: 5;
  initialStage: 0;
  targetRpe: { min: 2; max: 4 };
  stages: BeginnerStage[];
};

export type BeginnerPrescription = {
  schemaVersion: 1;
  generatorVersion: 'beginner-5k-v1';
  stageIndex: number;
  segments: BeginnerPrescriptionSegment[];
};

export type IntermediatePlanConfig = TemplateConfig & {
  tier: 'intermediate';
  qualitySessionsPerWeek: 2;
  longRunProgression: 'moderate' | 'aggressive';
  maxWeeklyMileage: number;
  cohortWindowSessions: 4;
};

export type AdvancedPlanConfig = TemplateConfig & {
  tier: 'advanced';
  qualitySessionsPerWeek: 3;
  longRunProgression: 'aggressive';
  maxWeeklyMileage: number;
  includesDoubleDays: boolean;
  cohortWindowSessions: 5;
};

export function createIntermediateConfig(
  baseConfig: TemplateConfig,
  overrides: Partial<IntermediatePlanConfig> = {}
): IntermediatePlanConfig {
  return {
    ...baseConfig,
    tier: 'intermediate',
    qualitySessionsPerWeek: 2,
    longRunProgression: 'moderate',
    maxWeeklyMileage: 55,
    cohortWindowSessions: 4,
    ...overrides,
  } as IntermediatePlanConfig;
}

export function createAdvancedConfig(
  baseConfig: TemplateConfig,
  overrides: Partial<AdvancedPlanConfig> = {}
): AdvancedPlanConfig {
  return {
    ...baseConfig,
    tier: 'advanced',
    qualitySessionsPerWeek: 3,
    longRunProgression: 'aggressive',
    maxWeeklyMileage: 85,
    includesDoubleDays: false,
    cohortWindowSessions: 5,
    ...overrides,
  } as AdvancedPlanConfig;
}

export function isIntermediatePlanConfig(value: unknown): value is IntermediatePlanConfig {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.tier === 'intermediate' &&
    typeof v.qualitySessionsPerWeek === 'number' &&
    (v.longRunProgression === 'moderate' || v.longRunProgression === 'aggressive') &&
    typeof v.maxWeeklyMileage === 'number' &&
    v.cohortWindowSessions === 4
  );
}

export function isAdvancedPlanConfig(value: unknown): value is AdvancedPlanConfig {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    v.tier === 'advanced' &&
    v.qualitySessionsPerWeek === 3 &&
    v.longRunProgression === 'aggressive' &&
    typeof v.maxWeeklyMileage === 'number' &&
    typeof v.includesDoubleDays === 'boolean' &&
    v.cohortWindowSessions === 5
  );
}

export const planTemplates = pgTable('plan_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull(),
  version: integer('version').default(1).notNull(),
  generatorVersion: text('generator_version').default('legacy').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  defaultDurationWeeks: integer('default_duration_weeks').notNull(),
  defaultDaysPerWeek: integer('default_days_per_week').notNull(),
  config: jsonb('config').$type<TemplateConfig | BeginnerPlanConfig | IntermediatePlanConfig | AdvancedPlanConfig>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  uniqueSlugVersion: unique().on(table.slug, table.version),
}));