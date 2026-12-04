import { eq, and, sql, ne, or, isNull, isNotNull, inArray, gt } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planTemplates } from '../db/schema/plan-templates';
import { planRevisions } from '../db/schema/plan-revisions';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { workoutLogs } from '../db/schema/workout-logs';
import { users } from '../db/schema/users';
import { AppError } from '../middleware/error.middleware';
import type { CreatePlanInput, SharePlanInput, UpdatePlanInput } from '../config/schemas';
import type { TemplateConfig, BeginnerPlanConfig, BeginnerPrescription, IntermediatePlanConfig, AdvancedPlanConfig } from '../db/schema/plan-templates';
import {
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerSchedule,
  getDefaultBeginnerStartDate,
  isBeginnerPlanConfig,
  isSundayUtcDate,
  isSupportedBeginnerPlan,
} from './beginner-plan';
import {
  INTERMEDIATE_GENERATOR_VERSION,
  generateIntermediateSchedule,
  isIntermediatePlanConfig,
} from './intermediate-plan';
import {
  ADVANCED_GENERATOR_VERSION,
  generateAdvancedSchedule,
  isAdvancedPlanConfig,
} from './advanced-plan';
import {
  buildWeeklyWorkoutTypes,
  distributeWeeklyMileage,
  getLongRunDay,
} from './plan-schedule';
import { calculateRacePacing, formatPace } from './pacing.service';
import {
  compareProjection,
  formatDuration,
  parseDuration,
  projectFinishTime,
  type ProjectionLog,
  type ProjectionResult,
} from './projection.service';
import { insertTombstones } from './sync-tombstone.service';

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

function addDaysUtc(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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
      const isIntermediateTemplate = template.generatorVersion === INTERMEDIATE_GENERATOR_VERSION;
      const isAdvancedTemplate = template.generatorVersion === ADVANCED_GENERATOR_VERSION;
      let generatorVersion: string = 'legacy';
      let rulesSnapshot: BeginnerPlanConfig | IntermediatePlanConfig | AdvancedPlanConfig | null = null;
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
      } else if (isIntermediateTemplate) {
        if (!isIntermediatePlanConfig(template.config)) {
          throw new AppError(422, 'INVALID_INTERMEDIATE_TEMPLATE', 'Intermediate template rules are invalid');
        }
        generatorVersion = INTERMEDIATE_GENERATOR_VERSION;
        rulesSnapshot = template.config;
        currentStage = null;
      } else if (isAdvancedTemplate) {
        if (!isAdvancedPlanConfig(template.config)) {
          throw new AppError(422, 'INVALID_ADVANCED_TEMPLATE', 'Advanced template rules are invalid');
        }
        generatorVersion = ADVANCED_GENERATOR_VERSION;
        rulesSnapshot = template.config;
        currentStage = null;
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
        targetRaceTimeSeconds: input.targetRaceTime ? parseDuration(input.targetRaceTime) : null,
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

    // Race-day pacing derives from the stored pace, or from the target time when no pace is set.
    const distanceKm = Number(plan.template?.distanceKm ?? 0);
    const effectivePace = plan.targetRacePace
      ?? (plan.targetRaceTimeSeconds && distanceKm > 0
        ? formatPace(Math.round(plan.targetRaceTimeSeconds / distanceKm), 'km')
        : null);

    if (effectivePace && distanceKm > 0) {
      try {
        plan.raceDayPacing = calculateRacePacing(effectivePace, distanceKm);
      } catch {
        // Legacy malformed stored pace must not 500 the read path (T-10-INPUT-01).
        plan.raceDayPacing = null;
      }
    }

    plan.targetProjection = plan.targetRaceTimeSeconds
      ? await this.buildProjection(plan, userId, new Date().toISOString().slice(0, 10))
      : null;

    return plan;
  }

  static async getProjection(planId: string, userId: string, asOfDate?: string) {
    const plan = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
      with: { template: true },
    });

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return this.buildProjection(plan, userId, asOfDate ?? new Date().toISOString().slice(0, 10));
  }

  private static async buildProjection(
    plan: { id: string; template?: { distanceKm: unknown } | null; targetRaceTimeSeconds?: number | null },
    userId: string,
    asOfDate: string,
  ) {
    const targetDistanceKm = Number(plan.template?.distanceKm ?? 0);
    const targetRaceTimeSeconds = plan.targetRaceTimeSeconds ?? null;

    let projection: ProjectionResult | null = null;
    if (targetDistanceKm > 0) {
      const logs = await db.select({
        id: workoutLogs.id,
        date: workoutLogs.date,
        distanceKm: workoutLogs.distanceKm,
        durationMinutes: workoutLogs.durationMinutes,
      })
        .from(workoutLogs)
        .where(and(
          eq(workoutLogs.userId, userId),
          or(isNull(workoutLogs.outcome), ne(workoutLogs.outcome, 'skipped')),
          gt(workoutLogs.distanceKm, '0'),
          isNotNull(workoutLogs.durationMinutes),
        ));

      const projectionLogs: ProjectionLog[] = logs
        .filter((log): log is typeof log & { durationMinutes: number } => log.durationMinutes !== null)
        .map((log) => ({
          id: log.id,
          date: log.date,
          distanceKm: Number(log.distanceKm),
          durationMinutes: log.durationMinutes,
        }));

      projection = projectFinishTime(projectionLogs, targetDistanceKm, asOfDate);
    }

    const comparison = projection?.sufficient && projection.projectedSeconds !== null && targetRaceTimeSeconds !== null
      ? compareProjection(projection.projectedSeconds, targetRaceTimeSeconds)
      : null;

    return {
      planId: plan.id,
      asOfDate,
      targetDistanceKm,
      targetRaceTimeSeconds,
      targetRaceTime: targetRaceTimeSeconds !== null ? formatDuration(targetRaceTimeSeconds) : null,
      projection,
      comparison,
    };
  }

  static async update(planId: string, userId: string, input: UpdatePlanInput) {
    const row = await db.query.plans.findFirst({
      where: and(eq(plans.id, planId), eq(plans.userId, userId)),
    });

    if (!row) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    if (isSupportedBeginnerPlan(row) && input.daysPerWeek !== undefined && input.daysPerWeek !== 3) {
      throw new AppError(400, 'INVALID_BEGINNER_FREQUENCY', 'Beginner 5K plans require exactly three sessions per week');
    }

    return db.transaction(async (tx) => {
      // Single-active plan enforcement: when setting status to 'active',
      // archive all other active plans for the same user.
      if (input.status === 'active') {
        const otherActivePlans = await tx.select()
          .from(plans)
          .where(
            and(
              eq(plans.userId, userId),
              ne(plans.id, planId),
              eq(plans.status, 'active'),
            ),
          )
          .limit(1000)
          .for('update');

        if (otherActivePlans.length > 0) {
          for (const other of otherActivePlans) {
            await tx.update(plans)
              .set({ status: 'archived', updatedAt: sql`now()` })
              .where(eq(plans.id, other.id));
          }
        }
      }

      // Fields to update — keep existing values when input fields are undefined
      const fieldsToUpdate: Record<string, unknown> = {};
      if (input.name !== undefined) fieldsToUpdate.name = input.name;
      if (input.status !== undefined) fieldsToUpdate.status = input.status;
      if (input.raceDate !== undefined) fieldsToUpdate.raceDate = input.raceDate;
      if (input.startDate !== undefined) fieldsToUpdate.startDate = input.startDate;
      if (input.daysPerWeek !== undefined) fieldsToUpdate.daysPerWeek = input.daysPerWeek;
      if (input.durationWeeks !== undefined) fieldsToUpdate.durationWeeks = input.durationWeeks;
      if (input.preferredLongRunDay !== undefined) fieldsToUpdate.preferredLongRunDay = input.preferredLongRunDay;
      if (input.targetRacePace !== undefined) fieldsToUpdate.targetRacePace = input.targetRacePace;
      // Target time is not schedule-relevant: no scheduleVersion bump, no plan_revisions row.
      if (input.targetRaceTime !== undefined) {
        fieldsToUpdate.targetRaceTimeSeconds = input.targetRaceTime === null
          ? null
          : parseDuration(input.targetRaceTime);
      }
      if (input.experienceLevel !== undefined) fieldsToUpdate.experienceLevel = input.experienceLevel;
      if (input.timeZone !== undefined) fieldsToUpdate.timeZone = input.timeZone;

      if (Object.keys(fieldsToUpdate).length === 0) {
        return row;
      }

      fieldsToUpdate.updatedAt = new Date();

      // Bump schedule version when schedule-relevant fields changed
      const scheduleRelevantChanged =
        (input.raceDate !== undefined && input.raceDate !== row.raceDate) ||
        (input.startDate !== undefined && input.startDate !== row.startDate) ||
        (input.daysPerWeek !== undefined && input.daysPerWeek !== row.daysPerWeek) ||
        (input.durationWeeks !== undefined && input.durationWeeks !== row.durationWeeks) ||
        (input.preferredLongRunDay !== undefined && input.preferredLongRunDay !== row.preferredLongRunDay);

      const newScheduleVersion = scheduleRelevantChanged
        ? Number(row.scheduleVersion) + 1
        : Number(row.scheduleVersion);

      if (scheduleRelevantChanged) {
        fieldsToUpdate.scheduleVersion = newScheduleVersion;
        await tx.insert(planRevisions).values({
          planId: row.id,
          actorUserId: userId,
          fromScheduleVersion: Number(row.scheduleVersion),
          toScheduleVersion: newScheduleVersion,
          generatorVersion: row.generatorVersion,
          rulesVersion: '1',
          // The revision table only admits progress/repeat/reduce, and a
          // schedule edit leaves the stage unchanged, so it records 'repeat'.
          action: 'repeat',
          reasonCodes: ['schedule_edit'],
          asOfDate: new Date().toISOString().slice(0, 10),
          currentStageBefore: row.currentStage,
          currentStageAfter: row.currentStage,
          sourceWorkoutIds: [],
          sourceLogIds: [],
          previewFingerprint: '',
          evidenceFingerprint: '',
          changes: { ...fieldsToUpdate },
          idempotencyKey: `plan-${planId}-schedule-edit-${newScheduleVersion}`,
          requestHash: '',
        } as any);
      }

      // Update the plan first so regeneration uses the new schedule parameters
      const [updatedPlan] = await tx.update(plans)
        .set(fieldsToUpdate as any)
        .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
        .returning();

      // Regenerate future weeks if schedule-relevant fields changed
      if (scheduleRelevantChanged) {
        const effectiveStartDate = input.startDate ?? row.startDate;
        const todayUtc = new Date().toISOString().slice(0, 10);
        const startDate = new Date(effectiveStartDate);
        const todayDate = new Date(todayUtc);
        const diffMs = todayDate.getTime() - startDate.getTime();
        const daysDiff = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        const currentWeek = Math.max(0, Math.floor(daysDiff / 7) + 1);
        await this.regenerateFutureSchedule(tx, planId, currentWeek);
      }

      return updatedPlan ?? row;
    });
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

        // Enumerate the children before the FK cascade removes them, so every
        // removed id reaches the other devices as a tombstone (T-13-13).
        const weeks = await tx.select({ id: planWeeks.id })
          .from(planWeeks)
          .where(eq(planWeeks.planId, planId));
        const weekIds = weeks.map((week) => week.id);
        const workouts = weekIds.length > 0
          ? await tx.select({ id: planWorkouts.id })
            .from(planWorkouts)
            .where(inArray(planWorkouts.planWeekId, weekIds))
          : [];
        await insertTombstones(tx, userId, [
          { table: 'plans' as const, id: planId },
          ...weekIds.map((id) => ({ table: 'plan_weeks' as const, id })),
          ...workouts.map((workout) => ({ table: 'plan_workouts' as const, id: workout.id })),
        ]);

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

  static async duplicate(planId: string, userId: string): Promise<string> {
    return db.transaction(async (tx) => {
      const [source] = await tx.select().from(plans).where(and(eq(plans.id, planId), eq(plans.userId, userId))).limit(1);
      if (!source) {
        throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
      }

      const nextStartDate = getDefaultBeginnerStartDate();
      const nextRaceDate = addDaysUtc(nextStartDate, source.durationWeeks * 7 - 1);

      const [newPlan] = await tx.insert(plans).values({
        userId,
        templateId: source.templateId,
        name: `${source.name} (Copy)`,
        raceDate: nextRaceDate,
        startDate: nextStartDate,
        daysPerWeek: source.daysPerWeek,
        durationWeeks: source.durationWeeks,
        experienceLevel: source.experienceLevel,
        preferredLongRunDay: source.preferredLongRunDay,
        targetRacePace: source.targetRacePace,
        targetRaceTimeSeconds: source.targetRaceTimeSeconds,
        status: 'active',
        scheduleVersion: 1,
        generatorVersion: source.generatorVersion,
        rulesSnapshot: source.rulesSnapshot,
        currentStage: isBeginnerPlanConfig(source.rulesSnapshot)
          ? source.rulesSnapshot.initialStage
          : source.currentStage,
        timeZone: source.timeZone,
      }).returning();

      // Duplicate weeks and workouts
      const sourceWeeks = await tx.select().from(planWeeks).where(eq(planWeeks.planId, planId)).orderBy(planWeeks.weekNumber);
      const weekIdMap = new Map<string, string>();

      for (const srcWeek of sourceWeeks) {
        const [newWeek] = await tx.insert(planWeeks).values({
          planId: newPlan.id,
          weekNumber: srcWeek.weekNumber,
          phase: srcWeek.phase,
          totalMileage: srcWeek.totalMileage,
          isRecoveryWeek: srcWeek.isRecoveryWeek,
        }).returning();
        weekIdMap.set(srcWeek.id, newWeek.id);
      }

      const sourceWorkouts = await tx.select().from(planWorkouts).where(inArray(planWorkouts.planWeekId, sourceWeeks.map(w => w.id)));
      for (const srcWorkout of sourceWorkouts) {
        const newWeekId = weekIdMap.get(srcWorkout.planWeekId);
        if (newWeekId) {
          await tx.insert(planWorkouts).values({
            planWeekId: newWeekId,
            dayIndex: srcWorkout.dayIndex,
            workoutType: srcWorkout.workoutType,
            description: srcWorkout.description,
            distanceKm: srcWorkout.distanceKm,
            durationMinutes: srcWorkout.durationMinutes,
            plannedDurationMinutes: srcWorkout.plannedDurationMinutes,
            paceTarget: srcWorkout.paceTarget,
            prescription: srcWorkout.prescription,
          });
        }
      }

      // Single-active enforcement for the new active plan
      const otherActive = await tx.select().from(plans)
        .where(and(eq(plans.userId, userId), eq(plans.status, 'active'), ne(plans.id, newPlan.id)))
        .limit(1000);
      for (const other of otherActive) {
        // Bump updated_at so the archive crosses the sync cursor (T-13-15).
        await tx.update(plans).set({ status: 'archived', updatedAt: sql`now()` }).where(eq(plans.id, other.id));
      }

      return newPlan.id;
    });
  }

  static async share(planId: string, userId: string, input: SharePlanInput): Promise<string> {
    try {
      return await db.transaction(async (tx) => {
        // Ownership lives in the WHERE clause: non-owners get the same 404 as a missing plan.
        const [source] = await tx.select().from(plans)
          .where(and(eq(plans.id, planId), eq(plans.userId, userId))).limit(1);
        if (!source) {
          throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
        }

        const recipientEmail = input.recipientEmail.trim().toLowerCase();
        const recipients = await tx.select({ id: users.id }).from(users)
          .where(and(sql`lower(${users.email}) = ${recipientEmail}`, eq(users.isActive, true)))
          .orderBy(users.createdAt, users.id)
          .limit(2);
        if (recipients.length === 0) {
          throw new AppError(404, 'RECIPIENT_NOT_FOUND', 'Recipient not found');
        }
        if (recipients.length > 1) {
          throw new AppError(409, 'RECIPIENT_AMBIGUOUS', 'Multiple accounts match this email address');
        }
        const recipient = recipients[0]!;
        if (recipient.id === userId) {
          throw new AppError(400, 'CANNOT_SHARE_WITH_SELF', 'Cannot share a plan with yourself');
        }

        // Re-sharing is idempotent: return the existing copy, whatever its status.
        // Status is deliberately not filtered: a resumed copy still owns the
        // (user_id, shared_from_plan_id) unique key, so returning it is the only
        // non-duplicating answer.
        const [existingCopy] = await tx.select({ id: plans.id }).from(plans)
          .where(and(
            eq(plans.userId, recipient.id),
            eq(plans.sharedFromPlanId, source.id),
          ))
          .limit(1);
        if (existingCopy) return existingCopy.id;

        // Preserve the source race date and rebase the weeks so the copy still ends on race day.
        const nextRaceDate = source.raceDate;
        const nextStartDate = addDaysUtc(source.raceDate, -(source.durationWeeks * 7 - 1));

        // The partial unique index is the arbiter: two concurrent shares of one
        // source plan cannot both insert a copy for the recipient.
        const [newPlan] = await tx.insert(plans).values({
          userId: recipient.id,
          templateId: source.templateId,
          name: source.name,
          raceDate: nextRaceDate,
          startDate: nextStartDate,
          daysPerWeek: source.daysPerWeek,
          durationWeeks: source.durationWeeks,
          experienceLevel: source.experienceLevel,
          preferredLongRunDay: source.preferredLongRunDay,
          targetRacePace: source.targetRacePace,
          targetRaceTimeSeconds: source.targetRaceTimeSeconds,
          status: 'paused',
          scheduleVersion: 1,
          generatorVersion: source.generatorVersion,
          rulesSnapshot: source.rulesSnapshot,
          currentStage: isBeginnerPlanConfig(source.rulesSnapshot)
            ? source.rulesSnapshot.initialStage
            : source.currentStage,
          timeZone: source.timeZone,
          sharedFromPlanId: source.id,
          sharedFromUserId: source.userId,
        }).onConflictDoNothing({
          // The predicate must repeat the index predicate or Postgres cannot
          // infer the partial unique index (T-14-10).
          target: [plans.userId, plans.sharedFromPlanId],
          where: sql`${plans.sharedFromPlanId} IS NOT NULL`,
        }).returning();

        if (!newPlan) {
          // Another share won the race inside this transaction's snapshot.
          const [winner] = await tx.select({ id: plans.id }).from(plans)
            .where(and(
              eq(plans.userId, recipient.id),
              eq(plans.sharedFromPlanId, source.id),
            ))
            .limit(1);
          if (!winner) {
            throw new AppError(409, 'SHARE_CONFLICT', 'This plan is already being shared; try again');
          }
          return winner.id;
        }

        // Copy structure only: no progress, adjustments, logs, revisions or safety locks.
        const sourceWeeks = await tx.select().from(planWeeks)
          .where(eq(planWeeks.planId, planId)).orderBy(planWeeks.weekNumber);
        const weekIdMap = new Map<string, string>();

        for (const srcWeek of sourceWeeks) {
          const [newWeek] = await tx.insert(planWeeks).values({
            planId: newPlan.id,
            weekNumber: srcWeek.weekNumber,
            phase: srcWeek.phase,
            totalMileage: srcWeek.totalMileage,
            isRecoveryWeek: srcWeek.isRecoveryWeek,
          }).returning();
          weekIdMap.set(srcWeek.id, newWeek.id);
        }

        const sourceWorkouts = await tx.select().from(planWorkouts)
          .where(inArray(planWorkouts.planWeekId, sourceWeeks.map((w) => w.id)));
        for (const srcWorkout of sourceWorkouts) {
          const newWeekId = weekIdMap.get(srcWorkout.planWeekId);
          if (newWeekId) {
            await tx.insert(planWorkouts).values({
              planWeekId: newWeekId,
              dayIndex: srcWorkout.dayIndex,
              workoutType: srcWorkout.workoutType,
              description: srcWorkout.description,
              distanceKm: srcWorkout.distanceKm,
              durationMinutes: srcWorkout.durationMinutes,
              plannedDurationMinutes: srcWorkout.plannedDurationMinutes,
              paceTarget: srcWorkout.paceTarget,
              prescription: srcWorkout.prescription,
            });
          }
        }

        // Deliberately no single-active archive: the recipient did not initiate this action.

        return newPlan.id;
      });
    } catch (error) {
      if (isDeletionConstraintError(error)) {
        throw new AppError(
          409,
          'TEMPLATE_UNAVAILABLE',
          "This plan's template is no longer available on this server, so it cannot be copied.",
        );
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

    const planRecord = plan as typeof plans.$inferSelect & { rulesSnapshot: unknown };

    if (isSupportedBeginnerPlan(planRecord)) {
      await this.generateBeginnerSchedule(tx, {
        id: planRecord.id,
        durationWeeks: planRecord.durationWeeks,
        currentStage: planRecord.currentStage,
      }, planRecord.rulesSnapshot);
      return;
    }

    if (isIntermediatePlanConfig(planRecord.rulesSnapshot)) {
      await generateIntermediateSchedule(tx, {
        id: planRecord.id,
        durationWeeks: planRecord.durationWeeks,
        daysPerWeek: planRecord.daysPerWeek,
        preferredLongRunDay: planRecord.preferredLongRunDay,
      }, planRecord.rulesSnapshot);
      return;
    }

    if (isAdvancedPlanConfig(planRecord.rulesSnapshot)) {
      await generateAdvancedSchedule(tx, {
        id: planRecord.id,
        durationWeeks: planRecord.durationWeeks,
        daysPerWeek: planRecord.daysPerWeek,
        preferredLongRunDay: planRecord.preferredLongRunDay,
      }, plan.rulesSnapshot);
      return;
    }

    await this.generateLegacySchedule(tx, plan, template.config as TemplateConfig);
  }

  private static async generateLegacyScheduleFrom(
    tx: any,
    plan: typeof plans.$inferSelect,
    config: TemplateConfig,
    currentWeek: number,
  ) {
    // Compute phase boundaries
    const phases = this.computePhases(plan.durationWeeks, config.phases);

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

    const weekRows = allWeekRows.filter((w) => w.weekNumber > currentWeek);
    if (weekRows.length === 0) {
      return;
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

  private static async regenerateFutureSchedule(tx: any, planId: string, currentWeek: number) {
    const [plan] = await tx.select().from(plans).where(eq(plans.id, planId)).limit(1);

    const futureWeeks = await tx.select({ id: planWeeks.id }).from(planWeeks)
      .where(and(eq(planWeeks.planId, planId), gt(planWeeks.weekNumber, currentWeek)))
      .limit(1000);

    if (futureWeeks.length > 0) {
      const futureWeekIds = futureWeeks.map((w: { id: string }) => w.id);
      // Tombstone the removed schedule before deleting it; replacements get new
      // ids, so a tombstone can never shadow a live row (T-13-14).
      const removedWorkouts = await tx.select({ id: planWorkouts.id }).from(planWorkouts)
        .where(inArray(planWorkouts.planWeekId, futureWeekIds));
      await insertTombstones(tx, plan.userId, [
        ...futureWeekIds.map((id: string) => ({ table: 'plan_weeks' as const, id })),
        ...removedWorkouts.map((workout: { id: string }) => ({ table: 'plan_workouts' as const, id: workout.id })),
      ]);
      await tx.delete(planWorkouts).where(inArray(planWorkouts.planWeekId, futureWeekIds));
      await tx.delete(planWeeks).where(inArray(planWeeks.id, futureWeekIds));
    }

    const [template] = await tx.select().from(planTemplates).where(eq(planTemplates.id, plan.templateId)).limit(1);

    if (isSupportedBeginnerPlan(plan)) {
      const schedule = buildBeginnerSchedule(plan.durationWeeks, plan.rulesSnapshot, plan.currentStage);
      const futureWeeksSpec = schedule.filter((weekSpec) => weekSpec.weekNumber > currentWeek);
      for (const weekSpec of futureWeeksSpec) {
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
      return;
    }

    await this.generateLegacyScheduleFrom(tx, plan, template.config as TemplateConfig, currentWeek);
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
