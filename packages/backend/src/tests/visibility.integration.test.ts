import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { friendships } from '../db/schema/friendships';
import { clubs } from '../db/schema/clubs';
import { clubMembers } from '../db/schema/club-members';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { workoutComments } from '../db/schema/workout-comments';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { CommentService } from '../services/comment.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

type User = typeof users.$inferSelect;

describeDatabase('SEC-02 visibility matrix', () => {
  const userIds: string[] = [];
  const clubIds: string[] = [];

  let owner: User;
  let friend: User;
  let stranger: User;
  let clubMate: User;
  let otherClubMember: User;

  let clubA: typeof clubs.$inferSelect;
  let clubB: typeof clubs.$inferSelect;

  let publicLogId: string;
  let privateLogId: string;
  let clubOnlyLogId: string;

  async function createUser(label: string): Promise<User> {
    const [user] = await db.insert(users).values({
      email: `visibility-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Visibility ${label}`,
    }).returning();
    userIds.push(user.id);
    return user;
  }

  async function createClub(name: string, isPublic: boolean, creatorId: string): Promise<typeof clubs.$inferSelect> {
    const [club] = await db.insert(clubs).values({
      name: `${name} ${randomUUID()}`,
      createdBy: creatorId,
      isPublic,
    }).returning();
    clubIds.push(club.id);
    return club;
  }

  async function createEntry(privacy: 'public' | 'private' | 'club-only', clubId?: string): Promise<string> {
    // Date sits outside the current month so leaderboard assertions stay isolated.
    const [log] = await db.insert(workoutLogs).values({
      userId: owner.id,
      date: '2020-01-07',
      distanceKm: '5.00',
      durationMinutes: 30,
    }).returning();
    await db.insert(activityEntries).values({
      userId: owner.id,
      workoutLogId: log.id,
      privacy,
      clubId: clubId ?? null,
    });
    return log.id;
  }

  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });

    owner = await createUser('owner');
    friend = await createUser('friend');
    stranger = await createUser('stranger');
    clubMate = await createUser('club-mate');
    otherClubMember = await createUser('other-club-member');

    await db.insert(friendships).values({
      requesterId: owner.id,
      addresseeId: friend.id,
      status: 'accepted',
    });

    clubA = await createClub('Visibility Club A', true, owner.id);
    clubB = await createClub('Visibility Club B', false, otherClubMember.id);

    await db.insert(clubMembers).values([
      { clubId: clubA.id, userId: owner.id, role: 'admin' },
      { clubId: clubA.id, userId: clubMate.id },
      { clubId: clubB.id, userId: otherClubMember.id, role: 'admin' },
    ]);

    publicLogId = await createEntry('public');
    privateLogId = await createEntry('private');
    clubOnlyLogId = await createEntry('club-only', clubA.id);
  });

  afterAll(async () => {
    if (userIds.length > 0) {
      await db.delete(workoutComments).where(inArray(workoutComments.userId, userIds));
      await db.delete(activityEntries).where(inArray(activityEntries.userId, userIds));
      await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
    }
    if (clubIds.length > 0) {
      await db.delete(clubMembers).where(inArray(clubMembers.clubId, clubIds));
      await db.delete(clubs).where(inArray(clubs.id, clubIds));
    }
    if (userIds.length > 0) {
      await db.delete(friendships).where(inArray(friendships.requesterId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    await pool.end();
  });

  describe('comments', () => {
    it('accepts the owner and an accepted friend', async () => {
      await expect(CommentService.list(privateLogId, owner.id)).resolves.toEqual([]);
      await expect(CommentService.create(privateLogId, friend.id, 'friend here')).resolves.toMatchObject({
        body: 'friend here',
      });
    });

    it('accepts a stranger on a public entry', async () => {
      await expect(CommentService.create(publicLogId, stranger.id, 'hello public')).resolves.toMatchObject({
        body: 'hello public',
      });
    });

    it('rejects a stranger on a private entry', async () => {
      await expect(CommentService.create(privateLogId, stranger.id, 'nope')).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    });

    it('accepts a member of the entry club on a club-only entry', async () => {
      await expect(CommentService.create(clubOnlyLogId, clubMate.id, 'club mate')).resolves.toMatchObject({
        body: 'club mate',
      });
    });

    it('rejects a member of another club on a club-only entry', async () => {
      await expect(CommentService.create(clubOnlyLogId, otherClubMember.id, 'wrong club')).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    });
  });
});
