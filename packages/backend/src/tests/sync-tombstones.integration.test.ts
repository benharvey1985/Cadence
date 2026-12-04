import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { syncTombstones } from '../db/schema/sync-tombstones';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import {
  insertTombstones,
  pruneTombstones,
  tombstonesSince,
} from '../services/sync-tombstone.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('sync tombstones (PostgreSQL 17)', () => {
  const userIds: string[] = [];

  async function createUser(label: string) {
    const [user] = await db.insert(users).values({
      email: `tombstone-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Tombstone ${label}`,
    }).returning();
    userIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });
  });

  afterAll(async () => {
    if (userIds.length > 0) {
      await db.delete(syncTombstones).where(inArray(syncTombstones.userId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await pool.end();
  });

  it('reads a user\'s tombstones and never returns another user\'s', async () => {
    const userA = await createUser('owner');
    const userB = await createUser('other');
    const recordId = randomUUID();

    await db.transaction(async (tx) => {
      await insertTombstones(tx, userA.id, [{ table: 'workout_logs', id: recordId }]);
    });

    // Bound by the stored database timestamp; a JS-clock "now" lags the
    // transaction's now() by microseconds and would exclude the fresh row.
    const [stored] = await db.select({ deletedAt: syncTombstones.deletedAt })
      .from(syncTombstones)
      .where(and(eq(syncTombstones.userId, userA.id), eq(syncTombstones.recordId, recordId)));
    // Bound just above the stored timestamp: a JS Date truncates the
    // database's microseconds, so an exact bound would exclude the fresh row.
    const now = new Date(stored!.deletedAt.getTime() + 1);

    const forA = await tombstonesSince(userA.id, null, now);
    expect(forA).toEqual([{ tableName: 'workout_logs', recordId }]);

    const forB = await tombstonesSince(userB.id, null, now);
    expect(forB).toEqual([]);
  });

  it('re-deleting moves deletedAt forward and keeps the original owner', async () => {
    const userA = await createUser('original');
    const userB = await createUser('recycled');
    const recordId = randomUUID();
    const now = new Date();

    await db.transaction(async (tx) => {
      await insertTombstones(tx, userA.id, [{ table: 'plans', id: recordId }]);
    });

    const oldDeletedAt = new Date(now.getTime() - 91 * 24 * 60 * 60 * 1000);
    await db.update(syncTombstones)
      .set({ deletedAt: oldDeletedAt })
      .where(and(
        eq(syncTombstones.tableName, 'plans'),
        eq(syncTombstones.recordId, recordId),
      ));

    // The same id deleted again, this time by another user, must not steal ownership.
    await db.transaction(async (tx) => {
      await insertTombstones(tx, userB.id, [{ table: 'plans', id: recordId }]);
    });

    const [row] = await db.select()
      .from(syncTombstones)
      .where(and(
        eq(syncTombstones.tableName, 'plans'),
        eq(syncTombstones.recordId, recordId),
      ));

    expect(row.userId).toBe(userA.id);
    expect(row.deletedAt.getTime()).toBeGreaterThan(oldDeletedAt.getTime());
    expect((await tombstonesSince(userB.id, null, new Date())).length).toBe(0);
  });

  it('prunes tombstones by age and keeps fresh ones', async () => {
    const user = await createUser('prune');
    const oldId = randomUUID();
    const freshId = randomUUID();
    const now = new Date();

    await db.transaction(async (tx) => {
      await insertTombstones(tx, user.id, [
        { table: 'plan_weeks', id: oldId },
        { table: 'plan_workouts', id: freshId },
      ]);
    });

    await db.update(syncTombstones)
      .set({ deletedAt: sql`now() - interval '91 days'` })
      .where(eq(syncTombstones.recordId, oldId));

    await pruneTombstones();

    const remaining = await db.select({ recordId: syncTombstones.recordId })
      .from(syncTombstones)
      .where(and(eq(syncTombstones.userId, user.id), inArray(syncTombstones.recordId, [oldId, freshId])));

    expect(remaining.map((row) => row.recordId)).toEqual([freshId]);
  });
});
