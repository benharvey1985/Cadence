import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../db';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import type { IntermediatePlanConfig } from '../db/schema/plan-templates';
import { isIntermediatePlanConfig } from '../db/schema/plan-templates';
import { buildWeeklyWorkoutTypes, distributeWeeklyMileage, getLongRunDay } from './plan-schedule';
import type { TemplateConfig } from '../db/schema/plan-templates';

export const INTERMEDIATE_GENERATOR_VERSION = 'intermediate-v1' as const;

export { isIntermediatePlanConfig } from '../db/schema/plan-templates';

export interface IntermediateScheduleWeek {
  weekNumber: number;
  phase: string;
  totalMileage: string;
  isRecoveryWeek: boolean;
  workouts: IntermediateScheduleWorkout[];
}

export interface IntermediateScheduleWorkout {
  dayIndex: number;
  workoutType: 'easy_run' | 'tempo' | 'interval' | 'long_run' | 'rest';
  description: string;
  distanceKm: string | null;
  durationMinutes: number | null;
  plannedDurationMinutes: number | null;
  paceTarget: string | null;
  prescription: null;
}

export async function generateIntermediateSchedule(
  tx: any,
  plan: { id: string; durationWeeks: number; daysPerWeek: number; preferredLongRunDay: number | null },
  config: IntermediatePlanConfig,
): Promise<void> {
  // Compute phase boundaries using existing logic
  const phases = computePhases(plan.durationWeeks, config.phases);

  // Generate week rows for all weeks so mileage progression is correct
  const allWeekRows: Array<{
    planId: string;
    weekNumber: number;
    phase: string;
    totalMileage: string;
    isRecoveryWeek: boolean;
  }> = [];

  let baseMileage = 10;

  for (const phase of phases) {
    const isTaper = phase.name === 'taper';
    const phaseConfig = config.phases[phase.name as keyof typeof config.phases] as
      | { percentage: number; weeklyMileageIncrease: number }
      | { percentage: number; weeklyMileageDecrease: number };

    for (let w = phase.weekStart; w <= phase.weekEnd; w++) {
      const weekInPhase = w - phase.weekStart;
      const isRecovery = w % 4 === 0;

      let mileage: number;
      if (isTaper) {
        const taperConfig = phaseConfig as { percentage: number; weeklyMileageDecrease: number };
        const previousMileage = allWeekRows.length > 0
          ? Number(allWeekRows[allWeekRows.length - 1].totalMileage)
          : baseMileage;
        mileage = isRecovery
          ? previousMileage * 0.75
          : previousMileage * (1 - taperConfig.weeklyMileageDecrease);
      } else {
        const buildConfig = phaseConfig as { percentage: number; weeklyMileageIncrease: number };
        const startMileage = baseMileage * (1 + buildConfig.weeklyMileageIncrease * weekInPhase);
        mileage = isRecovery
          ? startMileage * 0.75
          : startMileage;
      }

      // Cap mileage at maxWeeklyMileage
      mileage = Math.min(mileage, config.maxWeeklyMileage);

      allWeekRows.push({
        planId: plan.id,
        weekNumber: w,
        phase: phase.name,
        totalMileage: String(Math.round(mileage * 100) / 100),
        isRecoveryWeek: isRecovery,
      });
    }

    // Set base mileage for next phase
    if (!isTaper && allWeekRows.length > 0) {
      baseMileage = Number(allWeekRows[allWeekRows.length - 1].totalMileage);
    }
  }

  const weekRows = allWeekRows;

  const insertedWeeks = await tx.insert(planWeeks).values(weekRows).returning();

  // Generate workout rows per week
  const workoutRows: Array<{
    planWeekId: string;
    dayIndex: number;
    workoutType: string;
    description: string;
    distanceKm: string | null;
    durationMinutes: number | null;
    plannedDurationMinutes: number | null;
    paceTarget: string | null;
    prescription: null;
  }> = [];

  const daysPerWeek = plan.daysPerWeek;
  const longRunDay = getLongRunDay(1, plan.preferredLongRunDay ?? 6);

  for (const week of insertedWeeks) {
    const weekPhase = week.phase;
    const weekLongRunDay = getLongRunDay(week.weekNumber, plan.preferredLongRunDay ?? 6);
    const weeklyWorkoutTypes = buildWeeklyWorkoutTypes(
      weekPhase,
      daysPerWeek,
      weekLongRunDay,
    );

    const weeklyMileage = Number(week.totalMileage);
    const workoutDistances = distributeWeeklyMileage(
      weeklyMileage,
      weeklyWorkoutTypes,
    );

    const easyPace = config.intensityZones.easy.paceBufferPerKm;
    const tempoPace = config.intensityZones.tempo.paceOffsetPerKm;
    const intervalPace = config.intensityZones.interval.paceOffsetPerKm;
    const longRunPace = config.intensityZones.longRun.paceBufferPerKm;

    for (let day = 0; day < weeklyWorkoutTypes.length; day++) {
      const type = weeklyWorkoutTypes[day];
      const workoutDistance = workoutDistances[day];
      let distance: string | null = null;
      let pace: string | null = null;
      let description: string;

      switch (type) {
        case 'long_run':
          distance = String(workoutDistance);
          pace = longRunPace;
          description = `${workoutDistance.toFixed(1)}K long run`;
          break;
        case 'easy_run':
          distance = String(workoutDistance);
          pace = easyPace;
          description = `${workoutDistance.toFixed(1)}K easy run`;
          break;
        case 'tempo':
          distance = String(workoutDistance);
          pace = tempoPace;
          description = `${workoutDistance.toFixed(1)}K tempo run`;
          break;
        case 'interval':
          distance = String(workoutDistance);
          pace = intervalPace;
          const reps = config.intensityZones.interval.repetitions?.join(', ') ?? '';
          description = `${workoutDistance.toFixed(1)}K interval session (${reps})`;
          break;
        case 'rest':
          description = 'Rest day';
          break;
      }

      workoutRows.push({
        planWeekId: week.id,
        dayIndex: day,
        workoutType: type,
        description,
        distanceKm: distance,
        durationMinutes: null,
        plannedDurationMinutes: null,
        paceTarget: pace,
        prescription: null,
      });
    }
  }

  await tx.insert(planWorkouts).values(workoutRows);
}

// Reuse computePhases from plan.service.ts (private static)
// We'll duplicate it here for isolation, but in production would import
function computePhases(
  totalWeeks: number,
  phaseConfig: TemplateConfig['phases'],
): Array<{ name: string; weekStart: number; weekEnd: number }> {
  const baseWeeks = Math.round(totalWeeks * phaseConfig.base.percentage);
  const buildWeeks = Math.round(totalWeeks * phaseConfig.build.percentage);
  const peakWeeks = Math.round(totalWeeks * phaseConfig.peak.percentage);
  const taperWeeks = totalWeeks - baseWeeks - buildWeeks - peakWeeks;

  return [
    { name: 'base', weekStart: 1, weekEnd: baseWeeks },
    { name: 'build', weekStart: baseWeeks + 1, weekEnd: baseWeeks + buildWeeks },
    { name: 'peak', weekStart: baseWeeks + buildWeeks + 1, weekEnd: baseWeeks + buildWeeks + peakWeeks },
    { name: 'taper', weekStart: totalWeeks - taperWeeks + 1, weekEnd: totalWeeks },
  ];
}