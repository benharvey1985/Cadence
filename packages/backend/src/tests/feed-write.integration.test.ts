import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { friendships } from '../db/schema/friendships';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { WorkoutLogService } from '../services/workout-log.service';
import { FeedService } from '../services/feed.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('workout log -> activity feed write path', () => {
  const userIds: string[] = [];

  async function createUser(label: string) {
    const [user] = await db.insert(users).values({
      email: `feed-write-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Feed Writer ${label}`,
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
      await db.delete(activityEntries).where(inArray(activityEntries.userId, userIds));
      await db.delete(friendships).where(inArray(friendships.requesterId, userIds));
      await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await pool.end();
  });

  it('creates a public entry a friend sees, and removes it on delete', async () => {
    const author = await createUser('author');
    const friend = await createUser('friend');

    await db.insert(friendships).values({
      requesterId: author.id,
      addresseeId: friend.id,
      status: 'accepted',
    });

    const log = await WorkoutLogService.create(author.id, {
      date: '2026-01-07',
      distanceKm: 5,
      durationMinutes: 30,
    });

    const entries = await db.select()
      .from(activityEntries)
      .where(eq(activityEntries.workoutLogId, log.id));
    expect(entries).toHaveLength(1);
    expect(entries[0].userId).toBe(author.id);
    expect(entries[0].privacy).toBe('public');

    const feed = await FeedService.getFeed(friend.id);
    expect(feed.entries.some((entry) => entry.workoutLogId === log.id)).toBe(true);

    await WorkoutLogService.delete(log.id, author.id);

    const remaining = await db.select()
      .from(activityEntries)
      .where(and(
        eq(activityEntries.workoutLogId, log.id),
        eq(activityEntries.userId, author.id),
      ));
    expect(remaining).toHaveLength(0);

    const afterDelete = await FeedService.getFeed(friend.id);
    expect(afterDelete.entries.some((entry) => entry.workoutLogId === log.id)).toBe(false);
  });
});
