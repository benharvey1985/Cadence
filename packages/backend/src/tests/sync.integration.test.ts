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
import { SyncService } from '../services/sync.service';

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

  it('treats a repeated created id as an update and keeps one row', async () => {
    const user = await createUser('duplicate');
    const id = randomUUID();
    const changes = {
      workout_logs: {
        created: [{ id, date: '2026-01-08', distanceKm: 4, durationMinutes: 25 }],
        updated: [],
        deleted: [],
      },
    };

    await expect(SyncService.push(changes, user.id)).resolves.toBeUndefined();
    await expect(SyncService.push(changes, user.id)).resolves.toBeUndefined();

    const rows = await db.select()
      .from(workoutLogs)
      .where(eq(workoutLogs.id, id));
    expect(rows).toHaveLength(1);
  });

  it('accepts a pushed workout delete and tombstones the removed row', async () => {
    const user = await createUser('delete');
    const log = await WorkoutLogService.create(user.id, {
      date: '2026-01-09',
      distanceKm: 6,
      durationMinutes: 35,
    });

    await expect(SyncService.push({
      workout_logs: { created: [], updated: [], deleted: [log.id] },
    }, user.id)).resolves.toBeUndefined();

    expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, log.id))).toHaveLength(0);
    expect(await db.select().from(activityEntries).where(eq(activityEntries.workoutLogId, log.id))).toHaveLength(0);

    const tombstones = await db.select()
      .from(syncTombstones)
      .where(and(
        eq(syncTombstones.tableName, 'workout_logs'),
        eq(syncTombstones.recordId, log.id),
      ));
    expect(tombstones).toHaveLength(1);
  });

  it('ignores a pushed delete for an id that does not exist', async () => {
    const user = await createUser('missing');
    const id = randomUUID();

    await expect(SyncService.push({
      workout_logs: { created: [], updated: [], deleted: [id] },
    }, user.id)).resolves.toBeUndefined();

    const tombstones = await db.select()
      .from(syncTombstones)
      .where(eq(syncTombstones.recordId, id));
    expect(tombstones).toHaveLength(0);
  });

  it('returns a log as created, then updated, then deleted across three pulls', async () => {
    const owner = await createUser('delta-owner');
    const stranger = await createUser('delta-stranger');
    const id = randomUUID();
    // Backdated 60 s so the 10 s overlap window cannot reclassify the first pull.
    const backdated = new Date(Date.now() - 60_000);

    await db.insert(workoutLogs).values({
      id,
      userId: owner.id,
      date: '2026-01-11',
      distanceKm: '5.00',
      durationMinutes: 30,
      createdAt: backdated,
      updatedAt: backdated,
    });

    const first = await SyncService.pull(null, owner.id);
    expect(first.changes.workout_logs.created.map((row) => row.id)).toContain(id);
    expect(first.changes.workout_logs.updated).toHaveLength(0);

    await WorkoutLogService.update(id, owner.id, { durationMinutes: 32 });

    const second = await SyncService.pull(first.timestamp, owner.id);
    expect(second.changes.workout_logs.updated.map((row) => row.id)).toContain(id);
    expect(second.changes.workout_logs.created.map((row) => row.id)).not.toContain(id);

    await WorkoutLogService.delete(id, owner.id);

    const third = await SyncService.pull(second.timestamp, owner.id);
    expect(third.changes.workout_logs.deleted).toContain(id);
    expect(third.changes.workout_logs.created.map((row) => row.id)).not.toContain(id);
    expect(third.changes.workout_logs.updated.map((row) => row.id)).not.toContain(id);

    const strangerPull = await SyncService.pull(null, stranger.id);
    expect(strangerPull.changes.workout_logs.created.map((row) => row.id)).not.toContain(id);
    expect(strangerPull.changes.workout_logs.updated.map((row) => row.id)).not.toContain(id);
    expect(strangerPull.changes.workout_logs.deleted).not.toContain(id);
  });

  it('ignores a pushed delete for another user\u2019s workout', async () => {
    const owner = await createUser('owner');
    const attacker = await createUser('attacker');
    const log = await WorkoutLogService.create(owner.id, {
      date: '2026-01-10',
      distanceKm: 7,
      durationMinutes: 40,
    });

    await expect(SyncService.push({
      workout_logs: { created: [], updated: [], deleted: [log.id] },
    }, attacker.id)).resolves.toBeUndefined();

    expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, log.id))).toHaveLength(1);
    const tombstones = await db.select()
      .from(syncTombstones)
      .where(eq(syncTombstones.recordId, log.id));
    expect(tombstones).toHaveLength(0);
  });
});
