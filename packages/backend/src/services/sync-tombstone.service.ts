import { and, eq, gt, lte, sql } from 'drizzle-orm';
import { db } from '../db';
import { syncTombstones } from '../db/schema/sync-tombstones';
import type { DbTransaction } from './safety-lock.service';

export const SYNC_TABLE_NAMES = ['workout_logs', 'plans', 'plan_weeks', 'plan_workouts'] as const;
export type SyncTableName = (typeof SYNC_TABLE_NAMES)[number];

export const SYNC_TOMBSTONE_RETENTION_DAYS = 90;

export interface TombstoneEntry {
  table: SyncTableName;
  id: string;
}

export interface Tombstone {
  tableName: string;
  recordId: string;
}

/**
 * Record deletions for a user. On a repeated delete of the same (table, id)
 * only deleted_at moves forward; the original owner is never rewritten.
 */
export async function insertTombstones(
  tx: DbTransaction,
  userId: string,
  entries: ReadonlyArray<TombstoneEntry>,
): Promise<void> {
  if (entries.length === 0) return;

  await tx.insert(syncTombstones).values(
    entries.map((entry) => ({
      tableName: entry.table,
      recordId: entry.id,
      userId,
    })),
  ).onConflictDoUpdate({
    target: [syncTombstones.tableName, syncTombstones.recordId],
    set: { deletedAt: sql`now()` },
  });
}

/** Read one user's tombstones in the half-open window (after, atOrBefore]. */
export async function tombstonesSince(
  userId: string,
  after: Date | null,
  atOrBefore: Date,
): Promise<Tombstone[]> {
  const predicates = [eq(syncTombstones.userId, userId), lte(syncTombstones.deletedAt, atOrBefore)];
  if (after !== null) predicates.push(gt(syncTombstones.deletedAt, after));

  const rows = await db.select({
    tableName: syncTombstones.tableName,
    recordId: syncTombstones.recordId,
  }).from(syncTombstones).where(and(...predicates));

  return rows;
}

/**
 * Age-only prune. Never by count, and never inside a pull transaction.
 * Returns the number of tombstones removed.
 */
export async function pruneTombstones(
  retentionDays: number = SYNC_TOMBSTONE_RETENTION_DAYS,
): Promise<number> {
  const removed = await db.delete(syncTombstones)
    .where(sql`${syncTombstones.deletedAt} < now() - make_interval(days => ${retentionDays})`)
    .returning({ tableName: syncTombstones.tableName });

  return removed.length;
}
