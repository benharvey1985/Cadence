import { eq, and } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { AppError } from '../middleware/error.middleware';
import type { CreatePlanInput, UpdatePlanInput } from '../config/schemas';
import type { TemplateConfig } from '../db/schema/plan-templates';

export class PlanService {
  static async create(userId: string, input: CreatePlanInput) {
    return db.transaction(async (tx) => {
      const [plan] = await tx.insert(plans).values({
        userId,
        templateId: input.templateId,
        name: input.name ?? 'My Plan',
        raceDate: input.raceDate,
        daysPerWeek: input.daysPerWeek,
        durationWeeks: input.durationWeeks,
        experienceLevel: input.experienceLevel ?? null,
        preferredLongRunDay: input.preferredLongRunDay ?? null,
        targetRacePace: input.targetRacePace ?? null,
      }).returning();

      await this.generateSchedule(tx, plan.id);

      return this.getWithSchedule(plan.id, userId);
    });
  }

  static async listByUser(userId: string) {
    return db.select()
      .from(plans)
      .where(eq(plans.userId, userId))
      .orderBy(plans.createdAt);
  }

  static async getWithSchedule(planId: string, userId: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const plan: any = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
      with: {
        template: true,
        weeks: {
          orderBy: (w: Record<string, any>, { asc }: { asc: (...args: any[]) => any }) => [asc(w.weekNumber)],
          with: {
            workouts: {
              orderBy: (wo: Record<string, any>, { asc }: { asc: (...args: any[]) => any }) => [asc(wo.dayIndex)],
            },
          },
        },
      },
    });

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  static async update(planId: string, userId: string, input: UpdatePlanInput) {
    const [plan] = await db.update(plans)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.status !== undefined && { status: input.status }),
      })
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  static async delete(planId: string, userId: string) {
    const [plan] = await db.delete(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }
  }

  static async getProgressStats(planId: string, userId: string) {
    const plan = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
    });

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    const weeks: Array<{
      weekNumber: number;
      phase: string;
      totalMileage: string | null;
      workouts: Array<{ isCompleted: boolean }>;
    }> = await db.query.planWeeks.findMany({
      where: eq(planWeeks.planId, planId),
      with: {
        workouts: true,
      },
    }) as any;

    const totalWorkouts = weeks.reduce((sum, w) => sum + w.workouts.length, 0);
    const completedWorkouts = weeks.reduce(
      (sum, w) => sum + w.workouts.filter((wo: { isCompleted: boolean }) => wo.isCompleted).length,
      0,
    );
    const totalPlannedDistance = weeks.reduce(
      (sum, w) => sum + Number(w.totalMileage),
      0,
    );

    const today = new Date();
    const raceDate = new Date(plan.raceDate);
    const daysUntilRace = Math.ceil((raceDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

    const weeksElapsed = Math.floor(
      (today.getTime() - new Date(plan.createdAt).getTime()) / (7 * 24 * 60 * 60 * 1000),
    );
    const currentWeek = weeks.find((w) => w.weekNumber === weeksElapsed + 1);
    const currentPhase = weeksElapsed >= plan.durationWeeks ? 'completed' : (currentWeek?.phase ?? 'base');

    return {
      totalPlannedWorkouts: totalWorkouts,
      completedWorkouts,
      completionPercentage: totalWorkouts > 0
        ? Math.round((completedWorkouts / totalWorkouts) * 100)
        : 0,
      totalPlannedDistance,
      totalCompletedDistance: null,
      weeksRemaining: Math.max(0, plan.durationWeeks - weeksElapsed),
      currentPhase,
      daysUntilRace: Math.max(0, daysUntilRace),
    };
  }

  private static async generateSchedule(tx: any, planId: string) {
    const [plan] = await tx.select().from(plans).where(eq(plans.id, planId)).limit(1);
    const [template] = await tx.select().from(planTemplates).where(eq(planTemplates.id, plan.templateId)).limit(1);
    const config = template.config as TemplateConfig;

    // Compute phase boundaries
    const phases = this.computePhases(plan.durationWeeks, config.phases);

    // Generate week rows
    const weekRows: Array<{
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
          const previousMileage = weekRows.length > 0
            ? Number(weekRows[weekRows.length - 1].totalMileage)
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

        weekRows.push({
          planId,
          weekNumber: w,
          phase: phase.name,
          totalMileage: String(Math.round(mileage * 100) / 100),
          isRecoveryWeek: isRecovery,
        });
      }

      // Set base mileage for next phase
      if (!isTaper && weekRows.length > 0) {
        baseMileage = Number(weekRows[weekRows.length - 1].totalMileage);
      }
    }

    const insertedWeeks = await tx.insert(planWeeks).values(weekRows).returning();

    // Map weekNumber → inserted week.id
    const weekIdMap = new Map(insertedWeeks.map((w: { weekNumber: number; id: string }) => [w.weekNumber, w.id]));

    // Generate workout rows per week
    const workoutRows: Array<{
      planWeekId: string;
      dayIndex: number;
      workoutType: string;
      description: string;
      distanceKm: string | null;
      durationMinutes: number | null;
      paceTarget: string | null;
    }> = [];

    for (const week of insertedWeeks) {
      const weekPhase = week.phase;
      const daysPerWeek = plan.daysPerWeek;
      const preferredLongRunDay = plan.preferredLongRunDay ?? 6; // default Saturday

      // Determine workout type distribution based on phase
      const workoutTypes = this.getWorkoutTypesForPhase(weekPhase, daysPerWeek);

      // Compute long run distance (~35% of weekly mileage)
      const weeklyMileage = Number(week.totalMileage);
      const longRunDistance = Math.round(weeklyMileage * 0.35 * 100) / 100;
      const remainingMileage = weeklyMileage - longRunDistance;
      const nonRestDays = workoutTypes.filter((t) => t !== 'rest').length;
      const perWorkoutDistance = nonRestDays > 1
        ? Math.round((remainingMileage / (nonRestDays - 1)) * 100) / 100
        : 0;

      // Distribute workouts across days
      // Long run day rotates between Saturday(6) and Sunday(0)
      const longRunDay = week.weekNumber % 2 === 1 ? preferredLongRunDay : (preferredLongRunDay === 6 ? 0 : 6);

      const usedDays = new Set<number>();
      usedDays.add(longRunDay);

      // Assign other workout days
      const otherTypes = workoutTypes.filter((t) => t !== 'long_run' && t !== 'rest');
      for (let i = 0; i < otherTypes.length; i++) {
        let day = (longRunDay + 1 + i) % 7;
        while (usedDays.has(day)) {
          day = (day + 1) % 7;
        }
        usedDays.add(day);
      }

      // Fill rest days
      for (let d = 0; d < 7; d++) {
        if (!usedDays.has(d)) {
          usedDays.add(d);
        }
      }

      // Assign pace targets from config
      const easyPace = config.intensityZones.easy.paceBufferPerKm;
      const tempoPace = config.intensityZones.tempo.paceOffsetPerKm;
      const intervalPace = config.intensityZones.interval.paceOffsetPerKm;
      const longRunPace = config.intensityZones.longRun.paceBufferPerKm;

      // Create workout objects
      let workoutIndex = 0;
      const sortedDays = Array.from(usedDays).sort((a, b) => a - b);

      for (const day of sortedDays) {
        const type = day === longRunDay
          ? 'long_run'
          : (workoutTypes[workoutIndex] ?? 'rest');

        let distance: string | null = null;
        let pace: string | null = null;
        let description: string;

        switch (type) {
          case 'long_run':
            distance = String(longRunDistance);
            pace = longRunPace;
            description = `${longRunDistance.toFixed(1)}K long run`;
            break;
          case 'easy_run':
            distance = String(perWorkoutDistance);
            pace = easyPace;
            description = `${perWorkoutDistance.toFixed(1)}K easy run`;
            break;
          case 'tempo':
            distance = String(perWorkoutDistance);
            pace = tempoPace;
            description = `${perWorkoutDistance.toFixed(1)}K tempo run`;
            break;
          case 'interval':
            distance = String(perWorkoutDistance);
            pace = intervalPace;
            description = `${perWorkoutDistance.toFixed(1)}K interval session`;
            break;
          case 'rest':
            description = 'Rest day';
            break;
        }

        if (type !== 'rest' || day === longRunDay) {
          workoutRows.push({
            planWeekId: week.id,
            dayIndex: day,
            workoutType: type,
            description: description!,
            distanceKm: distance,
            durationMinutes: null,
            paceTarget: pace,
          });
        }

        if (type !== 'rest' && day !== longRunDay) {
          workoutIndex++;
        }
      }

      // Fill any remaining days with rest
      const assignedDays = new Set(workoutRows.filter((w) => w.planWeekId === week.id).map((w) => w.dayIndex));
      for (let d = 0; d < 7; d++) {
        if (!assignedDays.has(d)) {
          workoutRows.push({
            planWeekId: week.id,
            dayIndex: d,
            workoutType: 'rest',
            description: 'Rest day',
            distanceKm: null,
            durationMinutes: null,
            paceTarget: null,
          });
        }
      }
    }

    await tx.insert(planWorkouts).values(workoutRows);
  }

  private static computePhases(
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

  private static getWorkoutTypesForPhase(phase: string, daysPerWeek: number): string[] {
    const patterns: Record<string, string[]> = {
      base: ['easy_run', 'easy_run', 'long_run'],
      build: ['interval', 'easy_run', 'tempo', 'long_run'],
      peak: ['interval', 'tempo', 'easy_run', 'long_run'],
      taper: ['easy_run', 'easy_run', 'easy_run', 'long_run'],
    };

    const phasePattern = patterns[phase] ?? patterns.base;
    const workoutTypes: string[] = [];

    // Distribute workouts across the week based on daysPerWeek
    const nonRestCount = daysPerWeek;
    for (let i = 0; i < nonRestCount; i++) {
      workoutTypes.push(phasePattern[i % phasePattern.length]);
    }

    return workoutTypes;
  }
}
