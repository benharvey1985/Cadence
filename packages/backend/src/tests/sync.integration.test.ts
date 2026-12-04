import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { friendships } from '../db/schema/friendships';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { syncTombstones } from '../db/schema/sync-tombstones';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { WorkoutLogService } from '../services/workout-log.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('sync push and delete propagation', () => {
  const userIds: string[] = [];

  async function createUser(label: string) {
    const [user] = await db.insert(users).values({
      email: `sync-write-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Sync Writer ${label}`,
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
      await db.delete(activityEntries).where(inArray(activityEntries.userId, userIds));
      await db.delete(friendships).where(inArray(friendships.requesterId, userIds));
      await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await pool.end();
  });

  it('writes one owner-correct tombstone in the same transaction as the delete', async () => {
    const author = await createUser('author');

    const log = await WorkoutLogService.create(author.id, {
      date: '2026-01-07',
      distanceKm: 5,
      durationMinutes: 30,
    });

    await WorkoutLogService.delete(log.id, author.id);

    const rows = await db.select()
      .from(workoutLogs)
      .where(eq(workoutLogs.id, log.id));
    expect(rows).toHaveLength(0);

    const entries = await db.select()
      .from(activityEntries)
      .where(eq(activityEntries.workoutLogId, log.id));
    expect(entries).toHaveLength(0);

    const tombstones = await db.select()
      .from(syncTombstones)
      .where(and(
        eq(syncTombstones.tableName, 'workout_logs'),
        eq(syncTombstones.recordId, log.id),
      ));
    expect(tombstones).toHaveLength(1);
    expect(tombstones[0]!.userId).toBe(author.id);
  });
});
