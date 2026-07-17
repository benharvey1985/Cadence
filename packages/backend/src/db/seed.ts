import 'dotenv/config';
import { db } from './index';
import { planTemplates } from './schema/plan-templates';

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

export async function seed() {
  const existing = await db.select({ id: planTemplates.id }).from(planTemplates).limit(1);
  if (existing.length > 0) {
    console.log('Templates already seeded — skipping');
    return;
  }

  await db.insert(planTemplates).values([
    {
      name: '5K Beginner',
      description: 'Build from couch to 5K in 8 weeks',
      distanceKm: '5.00',
      defaultDurationWeeks: 8,
      defaultDaysPerWeek: 3,
      config: fiveKConfig,
    },
    {
      name: '10K Beginner',
      description: 'Step up to 10K in 10 weeks',
      distanceKm: '10.00',
      defaultDurationWeeks: 10,
      defaultDaysPerWeek: 4,
      config: tenKConfig,
    },
    {
      name: 'Half Marathon',
      description: 'Conquer the half marathon in 14 weeks',
      distanceKm: '21.10',
      defaultDurationWeeks: 14,
      defaultDaysPerWeek: 5,
      config: halfMarathonConfig,
    },
    {
      name: 'Marathon',
      description: 'Full marathon preparation in 18 weeks',
      distanceKm: '42.20',
      defaultDurationWeeks: 18,
      defaultDaysPerWeek: 5,
      config: marathonConfig,
    },
    {
      name: 'Custom',
      description: 'Build your own training plan with a generic periodized schedule',
      distanceKm: '10.00',
      defaultDurationWeeks: 12,
      defaultDaysPerWeek: 4,
      config: customConfig,
    },
  ]);

  console.log('Seed complete — templates inserted');
}

seed().catch((err: Error) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
