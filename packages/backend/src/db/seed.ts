import 'dotenv/config';
import { db } from './index';
import { planTemplates } from './schema/plan-templates';
import { BEGINNER_5K_CONFIG } from '../services/beginner-plan';
import { createIntermediateConfig, createAdvancedConfig } from './schema/plan-templates';

const fiveKConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.10 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.05 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+75s' },
    tempo: { paceOffsetPerKm: '-15s' },
    interval: { paceOffsetPerKm: '-30s', repetitions: [400, 800] },
    longRun: { paceBufferPerKm: '+60s' },
  },
  defaultDurationWeeks: 8,
  defaultDaysPerWeek: 3,
};

const tenKConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.12 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.10 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.06 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+70s' },
    tempo: { paceOffsetPerKm: '-12s' },
    interval: { paceOffsetPerKm: '-25s', repetitions: [800, 1200, 1600] },
    longRun: { paceBufferPerKm: '+55s' },
  },
  defaultDurationWeeks: 10,
  defaultDaysPerWeek: 4,
};

const halfMarathonConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.15 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.12 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.08 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.25 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+60s' },
    tempo: { paceOffsetPerKm: '-10s' },
    interval: { paceOffsetPerKm: '-20s', repetitions: [800, 1600, 2000] },
    longRun: { paceBufferPerKm: '+50s' },
  },
  defaultDurationWeeks: 14,
  defaultDaysPerWeek: 5,
};

const marathonConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.18 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.15 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.10 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.30 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+60s' },
    tempo: { paceOffsetPerKm: '-8s' },
    interval: { paceOffsetPerKm: '-15s', repetitions: [1600, 2000, 3200] },
    longRun: { paceBufferPerKm: '+45s' },
  },
  defaultDurationWeeks: 18,
  defaultDaysPerWeek: 5,
};

const customConfig = {
  phases: {
    base: { percentage: 0.40, weeklyMileageIncrease: 0.12 },
    build: { percentage: 0.35, weeklyMileageIncrease: 0.10 },
    peak: { percentage: 0.15, weeklyMileageIncrease: 0.06 },
    taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
  },
  intensityZones: {
    easy: { paceBufferPerKm: '+65s' },
    tempo: { paceOffsetPerKm: '-12s' },
    interval: { paceOffsetPerKm: '-25s', repetitions: [800, 1200] },
    longRun: { paceBufferPerKm: '+55s' },
  },
  defaultDurationWeeks: 12,
  defaultDaysPerWeek: 4,
};

const templates = [
  {
    slug: '5k-beginner-distance',
    version: 1,
    generatorVersion: 'legacy',
    name: '5K Beginner',
    description: 'Build from couch to 5K in 8 weeks',
    distanceKm: '5.00',
    defaultDurationWeeks: 8,
    defaultDaysPerWeek: 3,
    config: fiveKConfig,
  },
  {
    slug: '10k-beginner-distance',
    version: 1,
    generatorVersion: 'legacy',
    name: '10K Beginner',
    description: 'Step up to 10K in 10 weeks',
    distanceKm: '10.00',
    defaultDurationWeeks: 10,
    defaultDaysPerWeek: 4,
    config: tenKConfig,
  },
  {
    slug: 'half-marathon-distance',
    version: 1,
    generatorVersion: 'legacy',
    name: 'Half Marathon',
    description: 'Conquer the half marathon in 14 weeks',
    distanceKm: '21.10',
    defaultDurationWeeks: 14,
    defaultDaysPerWeek: 5,
    config: halfMarathonConfig,
  },
  {
    slug: 'marathon-distance',
    version: 1,
    generatorVersion: 'legacy',
    name: 'Marathon',
    description: 'Full marathon preparation in 18 weeks',
    distanceKm: '42.20',
    defaultDurationWeeks: 18,
    defaultDaysPerWeek: 5,
    config: marathonConfig,
  },
  {
    slug: 'custom-distance',
    version: 1,
    generatorVersion: 'legacy',
    name: 'Custom',
    description: 'Build your own training plan with a generic periodized schedule',
    distanceKm: '10.00',
    defaultDurationWeeks: 12,
    defaultDaysPerWeek: 4,
    config: customConfig,
  },
  {
    slug: 'beginner-5k-time',
    version: 1,
    generatorVersion: 'beginner-5k-v1',
    name: 'Beginner 5K Time',
    description: 'Adaptive walk/run plan with rest days and repeatable stages',
    distanceKm: '5.00',
    defaultDurationWeeks: 12,
    defaultDaysPerWeek: 3,
    config: BEGINNER_5K_CONFIG,
  },
  {
    slug: '5k-intermediate',
    version: 1,
    generatorVersion: 'intermediate-v1',
    name: '5K Intermediate',
    description: 'Intermediate 5K plan with 2 quality sessions/week and moderate progression',
    distanceKm: '5.00',
    defaultDurationWeeks: 10,
    defaultDaysPerWeek: 4,
    config: createIntermediateConfig(fiveKConfig, {
      intensityZones: {
        easy: { paceBufferPerKm: '+65s' },
        tempo: { paceOffsetPerKm: '-18s' },
        interval: { paceOffsetPerKm: '-35s', repetitions: [400, 800, 1000] },
        longRun: { paceBufferPerKm: '+55s' },
      },
      maxWeeklyMileage: 55,
    }),
  },
  {
    slug: '10k-intermediate',
    version: 1,
    generatorVersion: 'intermediate-v1',
    name: '10K Intermediate',
    description: 'Intermediate 10K plan with 2 quality sessions/week and moderate progression',
    distanceKm: '10.00',
    defaultDurationWeeks: 12,
    defaultDaysPerWeek: 5,
    config: createIntermediateConfig(tenKConfig, {
      intensityZones: {
        easy: { paceBufferPerKm: '+60s' },
        tempo: { paceOffsetPerKm: '-15s' },
        interval: { paceOffsetPerKm: '-30s', repetitions: [800, 1000, 1200, 1600] },
        longRun: { paceBufferPerKm: '+50s' },
      },
      maxWeeklyMileage: 65,
    }),
  },
  {
    slug: 'half-marathon-advanced',
    version: 1,
    generatorVersion: 'advanced-v1',
    name: 'Half Marathon Advanced',
    description: 'Advanced half marathon plan with 3 quality sessions/week, aggressive progression, and double days',
    distanceKm: '21.10',
    defaultDurationWeeks: 16,
    defaultDaysPerWeek: 6,
    config: createAdvancedConfig(halfMarathonConfig, {
      intensityZones: {
        easy: { paceBufferPerKm: '+50s' },
        tempo: { paceOffsetPerKm: '-12s' },
        interval: { paceOffsetPerKm: '-25s', repetitions: [800, 1200, 1600, 2000] },
        longRun: { paceBufferPerKm: '+40s' },
      },
      maxWeeklyMileage: 85,
      includesDoubleDays: true,
    }),
  },
  {
    slug: 'marathon-advanced',
    version: 1,
    generatorVersion: 'advanced-v1',
    name: 'Marathon Advanced',
    description: 'Advanced marathon plan with 3 quality sessions/week, aggressive progression, and double days',
    distanceKm: '42.20',
    defaultDurationWeeks: 20,
    defaultDaysPerWeek: 6,
    config: createAdvancedConfig(marathonConfig, {
      intensityZones: {
        easy: { paceBufferPerKm: '+50s' },
        tempo: { paceOffsetPerKm: '-10s' },
        interval: { paceOffsetPerKm: '-20s', repetitions: [1600, 2000, 3200, 4000] },
        longRun: { paceBufferPerKm: '+35s' },
      },
      maxWeeklyMileage: 120,
      includesDoubleDays: true,
    }),
  },
];

export async function seedTemplates(database: Pick<typeof db, 'insert'> = db) {
  await database.insert(planTemplates).values(templates).onConflictDoNothing({
    target: [planTemplates.slug, planTemplates.version],
  });
}

export async function seed() {
  await seedTemplates();
  console.log('Seed complete — missing templates inserted');
}

if (require.main === module) {
  seed().catch((err: Error) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}