import { eq, and, gt, sql } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { AppError } from '../middleware/error.middleware';
import {
  createWorkoutLogSchema,
  updateWorkoutLogSchema,
  type CreateWorkoutLogInput,
  type UpdateWorkoutLogInput,
} from '../config/schemas';
import { WorkoutLogService, mapWorkoutLogDbError } from './workout-log.service';

interface SyncChanges {
  created: Record<string, unknown>[];
  updated: Record<string, unknown>[];
  deleted: string[];
}

export interface PushPayload {
  [tableName: string]: SyncChanges;
}

export interface PullResult {
  changes: {
    workout_logs: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plans: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plan_weeks: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
    plan_workouts: { created: Record<string, unknown>[]; updated: Record<string, unknown>[]; deleted: string[] };
  };
  timestamp: string;
}

const MAX_PULL_RECORDS = 500;
const WORKOUT_LOG_WRITE_FIELDS = [
  'planWorkoutId',
  'date',
  'distanceKm',
  'durationMinutes',
  'outcome',
  'skipReason',
  'perceivedEffort',
  'soreness',
  'painFlag',
  'illnessFlag',
  'extraWalkBreaks',
  'actualWorkoutType',
  'notes',
  'heartRateAvg',
  'heartRateMax',
  'elevationGain',
  'temperature',
  'weatherConditions',
  'routeName',
  'shoes',
] as const;

/**
 * Strip every server-owned and unknown field before shared schema validation.
 * Decimal strings are accepted only here for pull/push round trips.
 */
export function sanitizeWorkoutLogRecord(record: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  if (!record || typeof record !== 'object' || Array.isArray(record)) return sanitized;

  for (const field of WORKOUT_LOG_WRITE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(record, field) && record[field] !== undefined) {
      sanitized[field] = record[field];
    }
  }
  if (Object.prototype.hasOwnProperty.call(record, 'id') && record.id !== undefined) {
    sanitized.id = record.id;
  }
  if (typeof sanitized.distanceKm === 'string' && sanitized.distanceKm.trim() !== '') {
    const distance = Number(sanitized.distanceKm);
    if (Number.isFinite(distance)) sanitized.distanceKm = distance;
  }
  return sanitized;
}

function toNumber(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return value;
}

type SyncTableChanges = PullResult['changes']['workout_logs'];

function normalizeDecimals(
  table: SyncTableChanges,
  columns: readonly string[],
): SyncTableChanges {
  const normalizeRows = (rows: Record<string, unknown>[]) => rows.map((row) => {
    const copy = { ...row };
    for (const column of columns) {
      if (Object.prototype.hasOwnProperty.call(copy, column)) {
        copy[column] = toNumber(copy[column]);
      }
    }
    return copy;
  });

  return { ...table, created: normalizeRows(table.created), updated: normalizeRows(table.updated) };
}

/**
 * Drizzle returns `decimal` columns as strings; WatermelonDB `number` columns
 * would coerce them to 0. Coerce only the known decimal columns on pull.
 */
export function normalizePullChanges(changes: PullResult['changes']): PullResult['changes'] {
  return {
    ...changes,
    workout_logs: normalizeDecimals(changes.workout_logs, ['distanceKm']),
    plan_weeks: normalizeDecimals(changes.plan_weeks, ['totalMileage']),
    plan_workouts: normalizeDecimals(changes.plan_workouts, ['distanceKm']),
    plans: changes.plans,
  };
}

export function assertPushAllowed(changes: PushPayload | null): void {
  if (!changes) return;

  for (const tableName of ['plans', 'plan_weeks', 'plan_workouts']) {
    const tableChanges = changes[tableName];
    if (!tableChanges) continue;
    const hasWrites = [tableChanges.created, tableChanges.updated, tableChanges.deleted]
      .some((records) => Array.isArray(records) && records.length > 0);
    if (hasWrites) {
      throw new AppError(403, 'PLAN_SYNC_READ_ONLY', `${tableName} cannot be changed through sync`);
    }
  }
}

function validationError(error: { flatten: () => { fieldErrors: Record<string, unknown> } }) {
  return new AppError(400, 'VALIDATION_ERROR', 'Invalid synced workout log', error.flatten().fieldErrors);
}

/** One UUID validator for record ids and push delete ids. */
function parseRecordId(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A valid workout log id is required');
  }
  return value;
}

function recordId(record: Record<string, unknown>): string {
  return parseRecordId(record.id);
}

export class SyncService {
  /**
   * Pull all records modified since lastPulledAt for the authenticated user.
   */
  static async pull(lastPulledAt: string | null, userId: string): Promise<PullResult> {
    const now = new Date().toISOString();
    const timestamp = lastPulledAt ? new Date(lastPulledAt).toISOString() : new Date(0).toISOString();
    const lastPulledDate = lastPulledAt ? new Date(lastPulledAt) : null;

    // Query each table for records updated after lastPulledAt
    const [workoutLogsData, plansData, planWeeksData, planWorkoutsData] = await Promise.all([
      db.select()
        .from(workoutLogs)
        .where(
          and(
            eq(workoutLogs.userId, userId),
            lastPulledDate
              ? gt(workoutLogs.updatedAt, lastPulledDate)
              : sql`1=1`, // full initial sync
          ),
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(plans)
        .where(
          and(
            eq(plans.userId, userId),
            lastPulledDate
              ? gt(plans.updatedAt, lastPulledDate)
              : sql`1=1`,
          ),
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(planWeeks)
        .where(
          lastPulledDate
            ? gt(planWeeks.updatedAt, lastPulledDate)
            : sql`1=1`,
        )
        .limit(MAX_PULL_RECORDS),

      db.select()
        .from(planWorkouts)
        .where(
          lastPulledDate
            ? gt(planWorkouts.updatedAt, lastPulledDate)
            : sql`1=1`,
        )
        .limit(MAX_PULL_RECORDS),
    ]);

    // For plan_weeks and plan_workouts, filter by user's plans
    const userPlanIds = plansData.map((p) => p.id);

    // Fetch plan IDs from the plan_weeks we got
    const filteredPlanWeeks = planWeeksData.filter((pw) => userPlanIds.includes(pw.planId));
    const filteredPlanWeekIds = filteredPlanWeeks.map((pw) => pw.id);
    const filteredPlanWorkouts = planWorkoutsData.filter((pw) => filteredPlanWeekIds.includes(pw.planWeekId));

    // Split into created vs updated — all returned as "created" for simplicity
    // WatermelonDB expects { created, updated, deleted } per table
    return {
      changes: normalizePullChanges({
        workout_logs: {
          created: workoutLogsData,
          updated: [],
          deleted: [],
        },
        plans: {
          created: plansData,
          updated: [],
          deleted: [],
        },
        plan_weeks: {
          created: filteredPlanWeeks,
          updated: [],
          deleted: [],
        },
        plan_workouts: {
          created: filteredPlanWorkouts,
          updated: [],
          deleted: [],
        },
      }),
      timestamp: now,
    };
  }

  /**
   * Push locally-created changes to the server. Only workout logs are writable,
   * and the complete batch succeeds or rolls back in one transaction.
   */
  static async push(changes: PushPayload | null, userId: string): Promise<void> {
    if (!changes) return;
    assertPushAllowed(changes);

    const workoutChanges = changes.workout_logs;
    if (!workoutChanges) return;

    const created = (Array.isArray(workoutChanges.created) ? workoutChanges.created : [])
      .map((raw) => {
        const sanitized = sanitizeWorkoutLogRecord(raw);
        const id = recordId(sanitized);
        const { id: _id, ...input } = sanitized;
        const parsed = createWorkoutLogSchema.safeParse(input);
        if (!parsed.success) throw validationError(parsed.error);
        return { id, input: parsed.data as CreateWorkoutLogInput };
      });

    const updated = (Array.isArray(workoutChanges.updated) ? workoutChanges.updated : [])
      .map((raw) => {
        const sanitized = sanitizeWorkoutLogRecord(raw);
        const id = recordId(sanitized);
        const { id: _id, ...input } = sanitized;
        const parsed = updateWorkoutLogSchema.safeParse(input);
        if (!parsed.success) throw validationError(parsed.error);
        return { id, input: parsed.data as UpdateWorkoutLogInput };
      });

    const deleted = (Array.isArray(workoutChanges.deleted) ? workoutChanges.deleted : [])
      .map((raw) => parseRecordId(raw));

    if (created.length === 0 && updated.length === 0 && deleted.length === 0) return;

    try {
      await db.transaction(async (tx) => {
        for (const record of created) {
          const [existing] = await tx.select({ userId: workoutLogs.userId })
            .from(workoutLogs)
            .where(eq(workoutLogs.id, record.id))
            .limit(1);
          if (existing && existing.userId !== userId) {
            throw new AppError(400, 'WORKOUT_LOG_ID_NOT_OWNED', 'Workout log id belongs to another user');
          }
          if (existing) {
            // WatermelonDB: a repeated created id is an update, never an error.
            const parsed = updateWorkoutLogSchema.safeParse(record.input);
            if (!parsed.success) throw validationError(parsed.error);
            await WorkoutLogService.updateInTransaction(
              tx,
              record.id,
              userId,
              parsed.data as UpdateWorkoutLogInput,
            );
            continue;
          }
          await WorkoutLogService.createInTransaction(tx, userId, record.input, record.id);
        }

        for (const record of updated) {
          const [existing] = await tx.select({ userId: workoutLogs.userId })
            .from(workoutLogs)
            .where(eq(workoutLogs.id, record.id))
            .limit(1);
          if (!existing || existing.userId !== userId) {
            throw new AppError(400, 'WORKOUT_LOG_ID_NOT_OWNED', 'Workout log id does not belong to user');
          }
          await WorkoutLogService.updateInTransaction(tx, record.id, userId, record.input);
        }

        // Missing and foreign ids are ignored; deleteInTransaction returns false.
        for (const id of deleted) {
          await WorkoutLogService.deleteInTransaction(tx, id, userId, { ignoreMissing: true });
        }
      });
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }
  }

  /**
   * Main sync entry point: push local changes, pull remote changes, return result.
   */
  static async sync(
    lastPulledAt: string | null,
    changes: PushPayload | null,
    userId: string,
  ): Promise<PullResult> {
    // Push local changes first
    if (changes) {
      await SyncService.push(changes, userId);
    }

    // Then pull remote changes
    return SyncService.pull(lastPulledAt, userId);
  }
}
