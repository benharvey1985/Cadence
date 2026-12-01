import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { planRevisions } from '../db/schema/plan-revisions';
import { workoutLogs } from '../db/schema/workout-logs';
import { planSafetyLocks } from '../db/schema/plan-safety-locks';
import { AppError } from '../middleware/error.middleware';
import { isSundayUtcDate, isSupportedBeginnerPlan } from './beginner-plan';
import { getScheduledDate } from './plan-dates';
import {
  buildRecommendation,
  isUtcCalendarDate,
  isSupportedPlan,
  type RecommendationLog,
  type RecommendationPlan,
  type RecommendationWorkout,
} from './recommendation';

export type RecommendationExecutor = Pick<typeof db, 'select'>;

/** Read-only preview loader usable with the global pool or an apply transaction. */
export async function getRecommendationInTransaction(
  executor: RecommendationExecutor,
  planId: string,
  userId: string,
  asOfDate: string,
  serverDate?: string,
) {
  if (!isUtcCalendarDate(asOfDate)) {
    throw new AppError(400, 'INVALID_AS_OF_DATE', 'asOf must be a valid UTC date (YYYY-MM-DD)');
  }

  const [plan] = await executor.select()
    .from(plans)
    .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
    .limit(1);

  if (!plan) {
    throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
  }
  if (!isSupportedPlan(plan as any)
    || !isSundayUtcDate(plan.startDate)
    || !Number.isInteger(plan.scheduleVersion)
    || plan.scheduleVersion < 1) {
    throw new AppError(422, 'UNSUPPORTED_PLAN', 'Recommendations require a supported plan');
  }

  const workoutRows = await executor.select({
    id: planWorkouts.id,
    planWeekId: planWorkouts.planWeekId,
    dayIndex: planWorkouts.dayIndex,
    weekNumber: planWeeks.weekNumber,
    workoutType: planWorkouts.workoutType,
    description: planWorkouts.description,
    distanceKm: planWorkouts.distanceKm,
    durationMinutes: planWorkouts.durationMinutes,
    plannedDurationMinutes: planWorkouts.plannedDurationMinutes,
    paceTarget: planWorkouts.paceTarget,
    prescription: planWorkouts.prescription,
    isCompleted: planWorkouts.isCompleted,
    createdAt: planWorkouts.createdAt,
    updatedAt: planWorkouts.updatedAt,
  })
    .from(planWorkouts)
    .innerJoin(planWeeks, eq(planWeeks.id, planWorkouts.planWeekId))
    .where(eq(planWeeks.planId, plan.id));

  let workouts: RecommendationWorkout[];
  try {
    workouts = workoutRows.map((workout) => ({
      ...workout,
      scheduledDate: getScheduledDate(plan, workout.weekNumber, workout.dayIndex),
    }));
  } catch {
    throw new AppError(422, 'UNSUPPORTED_PLAN', 'Plan schedule is not valid for recommendations');
  }

  const workoutIds = workouts.map((workout) => workout.id);
  const [logs, lockRows, revisionRows] = await Promise.all([
    workoutIds.length > 0
      ? executor.select()
          .from(workoutLogs)
          .where(and(
            inArray(workoutLogs.planWorkoutId, workoutIds),
            eq(workoutLogs.userId, userId),
          ))
      : Promise.resolve([]),
    executor.select({
      id: planSafetyLocks.id,
      reasonCode: planSafetyLocks.reasonCode,
      sourceLogId: planSafetyLocks.sourceLogId,
      createdAt: planSafetyLocks.createdAt,
    })
      .from(planSafetyLocks)
      .where(and(eq(planSafetyLocks.planId, plan.id), eq(planSafetyLocks.status, 'active')))
      .limit(1),
    executor.select({ evidenceFingerprint: planRevisions.evidenceFingerprint })
      .from(planRevisions)
      .where(eq(planRevisions.planId, plan.id)),
  ]);

  const linkedLogs: RecommendationLog[] = logs.map((log) => ({
    ...log,
    actualWorkoutType: log.actualWorkoutType ?? 'easy_run',
  }));
  const resolvedServerDate = serverDate === undefined
    ? new Date().toISOString().slice(0, 10)
    : serverDate;

  const recommendationPlan = {
    id: plan.id,
    status: plan.status,
    generatorVersion: plan.generatorVersion,
    scheduleVersion: plan.scheduleVersion,
    currentStage: plan.currentStage,
    startDate: plan.startDate,
    updatedAt: plan.updatedAt,
    experienceLevel: plan.experienceLevel,
    rulesSnapshot: plan.rulesSnapshot,
  };

  return buildRecommendation({
    plan: recommendationPlan as RecommendationPlan,
    asOfDate,
    serverDate: resolvedServerDate,
    appliedEvidenceFingerprints: revisionRows.map((revision) => revision.evidenceFingerprint),
    workouts,
    logs: linkedLogs,
    activeSafetyLock: lockRows[0] ?? null,
  });
}

export class RecommendationService {
  /** Read-only preview. This service intentionally performs SELECT queries only. */
  static async getRecommendation(planId: string, userId: string, asOfDate: string, serverDate?: string) {
    return getRecommendationInTransaction(db, planId, userId, asOfDate, serverDate);
  }

  static getRecommendationInTransaction(
    executor: RecommendationExecutor,
    planId: string,
    userId: string,
    asOfDate: string,
    serverDate?: string,
  ) {
    return getRecommendationInTransaction(executor, planId, userId, asOfDate, serverDate);
  }
}
