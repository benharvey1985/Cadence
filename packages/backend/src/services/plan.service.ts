import { eq, and, sql } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { workoutLogs } from '../db/schema/workout-logs';
import { AppError } from '../middleware/error.middleware';
import type { CreatePlanInput, UpdatePlanInput } from '../config/schemas';
import type { TemplateConfig, BeginnerPlanConfig, BeginnerPrescription } from '../db/schema/plan-templates';
import {
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerSchedule,
  getDefaultBeginnerStartDate,
  isBeginnerPlanConfig,
  isSundayUtcDate,
  isSupportedBeginnerPlan,
} from './beginner-plan';
import {
  buildWeeklyWorkoutTypes,
  distributeWeeklyMileage,
  getLongRunDay,
} from './plan-schedule';

export type CreatePlanServiceInput = CreatePlanInput & {
  startDate?: string;
  timeZone?: string;
};

function isDeletionConstraintError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === '23503' || code === '23514') return true;
  const cause = (error as { cause?: unknown }).cause;
  return cause !== error && isDeletionConstraintError(cause);
}

function isPlanBusyError(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === '40P01' || code === '55P03') return true;
  const cause = (error as { cause?: unknown }).cause;
  return cause !== error && isPlanBusyError(cause);
}

export class PlanService {
  static async create(userId: string, input: CreatePlanServiceInput) {
    const planId = await db.transaction(async (tx) => {
      const [template] = await tx.select().from(planTemplates)
        .where(eq(planTemplates.id, input.templateId)).limit(1);
      if (!template) {
        throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found');
      }

      const isBeginnerTemplate = template.generatorVersion === BEGINNER_GENERATOR_VERSION;
      let generatorVersion: string = 'legacy';
      let rulesSnapshot: BeginnerPlanConfig | null = null;
      let currentStage: number | null = null;
      let startDate = input.startDate ?? new Date().toISOString().slice(0, 10);

      if (isBeginnerTemplate) {
        if (!isBeginnerPlanConfig(template.config)) {
          throw new AppError(422, 'INVALID_BEGINNER_TEMPLATE', 'Beginner template rules are invalid');
        }
        if (input.daysPerWeek !== template.config.sessionsPerWeek) {
          throw new AppError(400, 'INVALID_BEGINNER_FREQUENCY', 'Beginner 5K plans require exactly three sessions per week');
        }
        startDate = input.startDate ?? getDefaultBeginnerStartDate();
        if (!isSundayUtcDate(startDate)) {
          throw new AppError(400, 'INVALID_BEGINNER_START_DATE', 'Beginner plans must start on a Sunday UTC date (YYYY-MM-DD)');
        }
        generatorVersion = BEGINNER_GENERATOR_VERSION;
        rulesSnapshot = template.config;
        currentStage = template.config.initialStage;
      }

      const [plan] = await tx.insert(plans).values({
        userId,
        templateId: input.templateId,
        name: input.name ?? 'My Plan',
        raceDate: input.raceDate,
        startDate,
        daysPerWeek: input.daysPerWeek,
        durationWeeks: input.durationWeeks,
        experienceLevel: input.experienceLevel ?? null,
        preferredLongRunDay: input.preferredLongRunDay ?? null,
        targetRacePace: isBeginnerTemplate ? null : (input.targetRacePace ?? null),
        scheduleVersion: 1,
        generatorVersion,
        rulesSnapshot,
        currentStage,
        timeZone: input.timeZone ?? 'UTC',
      }).returning();

      await this.generateSchedule(tx, plan.id);

      return plan.id;
    });

    return this.getWithSchedule(planId, userId);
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
        ...(input.raceDate !== undefined && { raceDate: input.raceDate }),
        ...(input.startDate !== undefined && { startDate: input.startDate }),
        ...(input.daysPerWeek !== undefined && { daysPerWeek: input.daysPerWeek }),
        ...(input.durationWeeks !== undefined && { durationWeeks: input.durationWeeks }),
        ...(input.preferredLongRunDay !== undefined && { preferredLongRunDay: input.preferredLongRunDay }),
        ...(input.targetRacePace !== undefined && { targetRacePace: input.targetRacePace }),
        ...(input.experienceLevel !== undefined && { experienceLevel: input.experienceLevel }),
        ...((input.name !== undefined || input.status !== undefined || input.raceDate !== undefined || input.startDate !== undefined || input.daysPerWeek !== undefined || input.durationWeeks !== undefined || input.preferredLongRunDay !== undefined || input.targetRacePace !== undefined || input.experienceLevel !== undefined) && { updatedAt: new Date() }),
      })
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .returning();

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return plan;
  }

  static async delete(planId: string, userId: string) {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);

        // Serialize with workout-log writes, which lock the same plan row.
        const [ownedPlan] = await tx.select({ id: plans.id })
          .from(plans)
          .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
          .for('update');
        if (!ownedPlan) {
          throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
        }

        const [v1Log] = await tx.select({ id: workoutLogs.id })
          .from(workoutLogs)
          .innerJoin(planWorkouts, eq(planWorkouts.id, workoutLogs.planWorkoutId))
          .innerJoin(planWeeks, eq(planWeeks.id, planWorkouts.planWeekId))
          .where(and(eq(planWeeks.planId, planId), eq(workoutLogs.outcomeVersion, 1)))
          .limit(1);
        if (v1Log) {
          throw new AppError(
            409,
            'PLAN_HAS_V1_LOGS',
            'Plan cannot be deleted because it contains V1 workout logs. Archive the plan instead, or resolve the logs through the supported workout workflow before deleting.',
          );
        }

        try {
          const [deleted] = await tx.delete(plans)
            .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
            .returning();
          if (!deleted) {
            throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
          }
        } catch (error) {
          if (isDeletionConstraintError(error)) {
            throw new AppError(
              409,
              'PLAN_DELETE_CONSTRAINT',
              'Plan cannot be deleted because related records or a database constraint still reference it. Archive the plan or resolve the conflicting records before deleting.',
            );
          }
          throw error;
        }
      });
    } catch (error) {
      if (isPlanBusyError(error)) {
        throw new AppError(409, 'PLAN_BUSY', 'Plan is busy; retry the request');
      }
      throw error;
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

    if (isSupportedBeginnerPlan(plan)) {
      await this.generateBeginnerSchedule(tx, {
        id: plan.id,
        durationWeeks: plan.durationWeeks,
        currentStage: plan.currentStage,
      }, plan.rulesSnapshot);
      return;
    }

    await this.generateLegacySchedule(tx, plan, template.config as TemplateConfig);
  }

  private static async generateBeginnerSchedule(
    tx: any,
    plan: { id: string; durationWeeks: number; currentStage: number },
    config: BeginnerPlanConfig,
  ) {
    const schedule = buildBeginnerSchedule(plan.durationWeeks, config, plan.currentStage);
    for (const weekSpec of schedule) {
      const [week] = await tx.insert(planWeeks).values({
        planId: plan.id,
        weekNumber: weekSpec.weekNumber,
        phase: weekSpec.phase,
        totalMileage: weekSpec.totalMileage,
        isRecoveryWeek: weekSpec.isRecoveryWeek,
      }).returning();

      await tx.insert(planWorkouts).values(weekSpec.workouts.map((workout) => ({
        planWeekId: week.id,
        ...workout,
      })));
    }
  }

  private static async generateLegacySchedule(
    tx: any,
    plan: typeof plans.$inferSelect,
    config: TemplateConfig,
  ) {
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
          planId: plan.id,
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
      prescription: BeginnerPrescription | null;
    }> = [];

    for (const week of insertedWeeks) {
      const weekPhase = week.phase;
      const daysPerWeek = plan.daysPerWeek;
      const longRunDay = getLongRunDay(
        week.weekNumber,
        plan.preferredLongRunDay ?? 6,
      );
      const weeklyWorkoutTypes = buildWeeklyWorkoutTypes(
        weekPhase,
        daysPerWeek,
        longRunDay,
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
            description = `${workoutDistance.toFixed(1)}K interval session`;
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
}
