import { eq, and, gt, lte, inArray, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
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
import {
  SYNC_TABLE_NAMES,
  tombstonesSince,
  type SyncTableName,
  type Tombstone,
} from './sync-tombstone.service';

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

/**
 * Every pull re-reads the last 10 s before the response timestamp, so rows
 * committed after the pull's clock read are re-delivered instead of lost.
 */
export const SYNC_CURSOR_OVERLAP_MS = 10_000;

/** A sync row as Drizzle returns it: flat, with the server-owned timestamps. */
export type SyncRow = { id: string; createdAt: Date; updatedAt: Date; [column: string]: unknown };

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

/** The cursor handed to the client: database time minus the overlap window. */
export function resolveCursor(dbNow: Date, overlapMs: number = SYNC_CURSOR_OVERLAP_MS): Date {
  return new Date(dbNow.getTime() - overlapMs);
}

/**
 * WatermelonDB's documented split: a row is `created` when the client has never
 * seen it (created_at after the cursor) and `updated` otherwise. Equal stamps
 * belong to `updated`. A null cursor makes every row `created`.
 */
export function splitChanges<T extends { createdAt: Date }>(
  rows: readonly T[],
  lastPulledAt: Date | null,
): { created: T[]; updated: T[] } {
  if (lastPulledAt === null) return { created: [...rows], updated: [] };

  const boundary = lastPulledAt.getTime();
  const created: T[] = [];
  const updated: T[] = [];
  for (const row of rows) {
    if (row.createdAt.getTime() > boundary) created.push(row);
    else updated.push(row);
  }
  return { created, updated };
}

const SYNC_TABLE_SET: ReadonlySet<string> = new Set(SYNC_TABLE_NAMES);

/**
 * Group tombstones per table, dropping unknown tables and any id that is live in
 * this same response (destroy runs after create/update on the client).
 */
export function buildDeletedIds(
  tombstones: ReadonlyArray<Tombstone>,
  liveIds: ReadonlySet<string>,
): Record<SyncTableName, string[]> {
  const deleted: Record<SyncTableName, string[]> = {
    workout_logs: [],
    plans: [],
    plan_weeks: [],
    plan_workouts: [],
  };

  for (const tombstone of tombstones) {
    if (!SYNC_TABLE_SET.has(tombstone.tableName) || liveIds.has(tombstone.recordId)) continue;
    deleted[tombstone.tableName as SyncTableName].push(tombstone.recordId);
  }
  return deleted;
}

/** Build the four-table changes object from rows already scoped to one user. */
export function assemblePull(
  rows: { [T in SyncTableName]: SyncRow[] },
  tombstones: ReadonlyArray<Tombstone>,
  lastPulledAt: Date | null,
): PullResult['changes'] {
  const liveIds = new Set<string>();
  const tables = {} as Record<SyncTableName, { created: SyncRow[]; updated: SyncRow[] }>;

  for (const table of SYNC_TABLE_NAMES) {
    const split = splitChanges(rows[table], lastPulledAt);
    tables[table] = split;
    for (const row of [...split.created, ...split.updated]) liveIds.add(row.id);
  }

  const deleted = buildDeletedIds(tombstones, liveIds);
  return {
    workout_logs: { ...tables.workout_logs, deleted: deleted.workout_logs },
    plans: { ...tables.plans, deleted: deleted.plans },
    plan_weeks: { ...tables.plan_weeks, deleted: deleted.plan_weeks },
    plan_workouts: { ...tables.plan_workouts, deleted: deleted.plan_workouts },
  };
}

/** Half-open window: (lastPulledAt, dbNow], or everything up to dbNow. */
function changedWindow(column: AnyPgColumn, after: Date | null, atOrBefore: Date) {
  const upper = lte(column, atOrBefore);
  return after === null ? upper : and(gt(column, after), upper);
}

export function assertPushAllowed(changes: PushPayload | null): void {  if (!changes) return;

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
   * Pull every record changed since lastPulledAt for the authenticated user.
   * The cursor comes from the database clock and lags it by the overlap window.
   */
  static async pull(lastPulledAt: string | null, userId: string): Promise<PullResult> {
    // clock_timestamp() is the DB clock; raw execute returns it as text, so ask
    // for epoch milliseconds and build the Date here.
    const clock = await db.execute(
      sql`SELECT (extract(epoch FROM clock_timestamp()) * 1000)::double precision AS now_ms`,
    );
    const dbNow = new Date(Number((clock.rows[0] as { now_ms: number | string }).now_ms));

    let lastPulledDate: Date | null = null;
    if (lastPulledAt !== null) {
      const parsed = new Date(lastPulledAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new AppError(400, 'INVALID_LAST_PULLED_AT', 'Invalid lastPulledAt cursor');
      }
      // A cursor from the future can only hide changes; clamp it to the DB clock.
      lastPulledDate = parsed.getTime() > dbNow.getTime() ? dbNow : parsed;
    }

    // Ownership for the two child tables is resolved in SQL, two hops from plans.
    const userPlanIds = db.select({ id: plans.id }).from(plans).where(eq(plans.userId, userId));
    const userWeekIds = db.select({ id: planWeeks.id }).from(planWeeks)
      .where(inArray(planWeeks.planId, userPlanIds));

    const [workoutLogRows, planRows, weekRows, workoutRows, tombstones] = await Promise.all([
      db.select()
        .from(workoutLogs)
        .where(and(
          eq(workoutLogs.userId, userId),
          changedWindow(workoutLogs.updatedAt, lastPulledDate, dbNow),
        )),

      db.select()
        .from(plans)
        .where(and(
          eq(plans.userId, userId),
          changedWindow(plans.updatedAt, lastPulledDate, dbNow),
        )),

      db.select()
        .from(planWeeks)
        .where(and(
          inArray(planWeeks.planId, userPlanIds),
          changedWindow(planWeeks.updatedAt, lastPulledDate, dbNow),
        )),

      db.select()
        .from(planWorkouts)
        .where(and(
          inArray(planWorkouts.planWeekId, userWeekIds),
          changedWindow(planWorkouts.updatedAt, lastPulledDate, dbNow),
        )),

      tombstonesSince(userId, lastPulledDate, dbNow),
    ]);

    return {
      changes: normalizePullChanges(assemblePull({
        workout_logs: workoutLogRows,
        plans: planRows,
        plan_weeks: weekRows,
        plan_workouts: workoutRows,
      }, tombstones, lastPulledDate)),
      timestamp: resolveCursor(dbNow).toISOString(),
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
