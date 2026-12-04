import { createHash } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { planRevisions } from '../db/schema/plan-revisions';
import type { ApplyRecommendationInput } from '../config/schemas';
import { AppError } from '../middleware/error.middleware';
import { RecommendationService } from './recommendation.service';

type ApplyAction = 'progress' | 'repeat' | 'reduce';
type ApplyPreview = Awaited<ReturnType<typeof RecommendationService.getRecommendationInTransaction>>;

interface AdjustmentMetadataAfter {
  action: ApplyAction;
  currentStageBefore: number;
  currentStageAfter: number;
  asOfDate: string;
  sourceWorkoutIds: string[];
  sourceLogIds: string[];
  previewFingerprint: string;
  evidenceFingerprint: string;
  changedWorkoutIds: string[];
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) normalized[key] = canonicalize(entry);
    }
    return normalized;
  }
  return value;
}

/** Hash the validated body only; object-key order and whitespace are irrelevant. */
export function canonicalApplyRequestHash(input: ApplyRecommendationInput): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(input)), 'utf8')
    .digest('hex');
}

function databaseErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export function mapRecommendationApplyDbError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  if (databaseErrorCode(error) === '55P03') {
    return new AppError(409, 'PLAN_BUSY', 'Plan is busy; retry the request');
  }
  return error;
}

function applyBlocked(blockers: string[]): never {
  throw new AppError(409, 'APPLY_BLOCKED', 'Recommendation cannot be applied', {
    blockers: blockers.length > 0 ? blockers : ['RECOMMENDATION_NOT_APPLICABLE'],
  });
}

function isApplyAction(action: ApplyPreview['action']): action is ApplyAction {
  return action === 'progress' || action === 'repeat' || action === 'reduce';
}

export class RecommendationApplyService {
  static async apply(
    planId: string,
    userId: string,
    input: ApplyRecommendationInput,
    idempotencyKey: string,
  ) {
    const requestHash = canonicalApplyRequestHash(input);

    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);

        const [plan] = await tx.select()
          .from(plans)
          .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
          .limit(1)
          .for('update');

        if (!plan) {
          throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
        }

        // A retry is resolved before today's date, schedule version, evidence,
        // or fingerprint can change. The plan lock makes concurrent retries
        // observe either no revision or the single committed original.
        const [existingRevision] = await tx.select()
          .from(planRevisions)
          .where(and(
            eq(planRevisions.planId, planId),
            eq(planRevisions.idempotencyKey, idempotencyKey),
          ))
          .limit(1);

        if (existingRevision) {
          if (existingRevision.requestHash !== requestHash) {
            throw new AppError(
              409,
              'IDEMPOTENCY_KEY_REUSED',
              'Idempotency key was already used for a different request',
            );
          }
          return existingRevision;
        }

        if (plan.status !== 'active') {
          throw new AppError(409, 'PLAN_NOT_ACTIVE', 'Recommendations can only be applied to an active plan');
        }

        const now = new Date();
        const today = now.toISOString().slice(0, 10);

        if (input.asOfDate !== today) {
          throw new AppError(
            409,
            'AS_OF_DATE_MISMATCH',
            'asOfDate must match the current UTC date',
            { expected: today, received: input.asOfDate },
          );
        }

        if (plan.scheduleVersion !== input.expectedScheduleVersion) {
          throw new AppError(
            409,
            'STALE_SCHEDULE_VERSION',
            'Plan schedule version has changed',
            { expected: input.expectedScheduleVersion, actual: plan.scheduleVersion },
          );
        }

        const preview = await RecommendationService.getRecommendationInTransaction(
          tx,
          planId,
          userId,
          input.asOfDate,
          today,
        );

        if (preview.previewFingerprint !== input.previewFingerprint) {
          throw new AppError(
            409,
            'STALE_PREVIEW_FINGERPRINT',
            'Recommendation preview is no longer current',
          );
        }

        if (!preview.canApply) applyBlocked(preview.applyBlockers);
        const action = preview.action;
        if (!isApplyAction(action)) applyBlocked(['UNSUPPORTED_ACTION']);

        // Only the server-recomputed, changed, strictly-future diff is applied.
        const changedWorkouts = preview.futureWorkoutDiff.filter((entry) =>
          entry.changed && entry.scheduledDate > input.asOfDate);
        const changedWeekNumbers = [...new Set(changedWorkouts.map((entry) => entry.weekNumber))]
          .sort((a, b) => a - b);
        const weeks = changedWeekNumbers.length > 0
          ? await tx.select()
              .from(planWeeks)
              .where(and(
                eq(planWeeks.planId, planId),
                inArray(planWeeks.weekNumber, changedWeekNumbers),
              ))
          : [];
        const weekByNumber = new Map(weeks.map((week) => [week.weekNumber, week]));

        if (weekByNumber.size !== changedWeekNumbers.length) {
          throw new AppError(409, 'RECOMMENDATION_DIFF_CONFLICT', 'Recommendation references a missing plan week');
        }

        const workoutChanges = changedWorkouts.map((entry) => ({
          id: entry.id,
          scheduledDate: entry.scheduledDate,
          weekNumber: entry.weekNumber,
          dayIndex: entry.dayIndex,
          before: entry.current,
          after: entry.proposed,
        }));

        const weekChanges = changedWeekNumbers.map((weekNumber) => {
          const week = weekByNumber.get(weekNumber)!;
          const changedWorkoutIds = changedWorkouts
            .filter((entry) => entry.weekNumber === weekNumber)
            .map((entry) => entry.id);
          const after: AdjustmentMetadataAfter = {
            action,
            currentStageBefore: preview.currentStage,
            currentStageAfter: preview.proposedStage,
            asOfDate: input.asOfDate,
            sourceWorkoutIds: preview.sourceWorkoutIds,
            sourceLogIds: preview.sourceLogIds,
            previewFingerprint: preview.previewFingerprint,
            evidenceFingerprint: preview.evidenceFingerprint,
            changedWorkoutIds,
          };
          const adjustmentMetadata = {
            before: week.adjustmentMetadata ?? null,
            after,
          };

          return {
            id: week.id,
            weekNumber: week.weekNumber,
            change: {
              before: {
                isAdjusted: week.isAdjusted,
                adjustmentMetadata: week.adjustmentMetadata ?? null,
              },
              after: {
                isAdjusted: true,
                adjustmentMetadata,
              },
            },
            adjustmentMetadata,
          };
        });

        const changes = {
          workouts: workoutChanges,
          weeks: weekChanges.map(({ id, weekNumber, change }) => ({ id, weekNumber, ...change })),
        };

        for (const entry of changedWorkouts) {
          const [updated] = await tx.update(planWorkouts)
            .set({
              description: entry.proposed.description,
              workoutType: entry.proposed.workoutType,
              plannedDurationMinutes: entry.proposed.plannedDurationMinutes,
              prescription: entry.proposed.prescription,
              updatedAt: now,
            })
            .where(eq(planWorkouts.id, entry.id))
            .returning({ id: planWorkouts.id });

          if (!updated) {
            throw new AppError(409, 'RECOMMENDATION_DIFF_CONFLICT', 'Recommendation references a missing plan workout');
          }
        }

        for (const week of weekChanges) {
          const [updated] = await tx.update(planWeeks)
            .set({
              isAdjusted: true,
              adjustmentMetadata: week.adjustmentMetadata,
              updatedAt: now,
            })
            .where(eq(planWeeks.id, week.id))
            .returning({ id: planWeeks.id });

          if (!updated) {
            throw new AppError(409, 'RECOMMENDATION_DIFF_CONFLICT', 'Recommendation references a missing plan week');
          }
        }

        const toScheduleVersion = plan.scheduleVersion + 1;
        const [updatedPlan] = await tx.update(plans)
          .set({
            currentStage: preview.proposedStage,
            scheduleVersion: toScheduleVersion,
            updatedAt: now,
          })
          .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
          .returning({ id: plans.id });

        if (!updatedPlan) {
          throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
        }

        const [revision] = await tx.insert(planRevisions).values({
          planId,
          actorUserId: userId,
          fromScheduleVersion: plan.scheduleVersion,
          toScheduleVersion,
          generatorVersion: plan.generatorVersion,
          rulesVersion: preview.rulesVersion,
          action,
          reasonCodes: preview.reasonCodes,
          asOfDate: input.asOfDate,
          currentStageBefore: preview.currentStage,
          currentStageAfter: preview.proposedStage,
          sourceWorkoutIds: preview.sourceWorkoutIds,
          sourceLogIds: preview.sourceLogIds,
          previewFingerprint: preview.previewFingerprint,
          evidenceFingerprint: preview.evidenceFingerprint,
          changes,
          idempotencyKey,
          requestHash,
          createdAt: now,
        }).returning();

        return revision;
      });
    } catch (error) {
      throw mapRecommendationApplyDbError(error);
    }
  }

  static async listRevisions(planId: string, userId: string) {
    const [plan] = await db.select({ id: plans.id })
      .from(plans)
      .where(and(eq(plans.id, planId), eq(plans.userId, userId)))
      .limit(1);

    if (!plan) {
      throw new AppError(404, 'PLAN_NOT_FOUND', 'Plan not found');
    }

    return db.select()
      .from(planRevisions)
      .where(eq(planRevisions.planId, planId))
      .orderBy(desc(planRevisions.createdAt), desc(planRevisions.toScheduleVersion));
  }
}
