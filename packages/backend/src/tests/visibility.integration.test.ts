import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { friendships } from '../db/schema/friendships';
import { clubs } from '../db/schema/clubs';
import { clubMembers } from '../db/schema/club-members';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { workoutComments } from '../db/schema/workout-comments';
import { planTemplates } from '../db/schema/plan-templates';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { CommentService } from '../services/comment.service';
import { ClubService } from '../services/club.service';
import { FeedService } from '../services/feed.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

type User = typeof users.$inferSelect;

describeDatabase('SEC-02 visibility matrix', () => {
  const userIds: string[] = [];
  const clubIds: string[] = [];
  const planIds: string[] = [];
  const templateIds: string[] = [];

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

    const today = new Date().toISOString().slice(0, 10);

    // Leaderboard fixtures: a completed run and a legacy v0 run must count,
    // while a v1 skipped run must not.
    const [template] = await db.insert(planTemplates).values({
      slug: `visibility-${randomUUID()}`,
      name: 'Visibility Template',
      distanceKm: '5.00',
      defaultDurationWeeks: 1,
      defaultDaysPerWeek: 1,
      config: {} as never,
    }).returning();
    templateIds.push(template.id);

    const [plan] = await db.insert(plans).values({
      userId: owner.id,
      templateId: template.id,
      name: 'Visibility Plan',
      raceDate: today,
      startDate: today,
      daysPerWeek: 1,
      durationWeeks: 1,
    }).returning();
    planIds.push(plan.id);

    const [week] = await db.insert(planWeeks).values({
      planId: plan.id,
      weekNumber: 1,
      phase: 'base',
    }).returning();
    const [planWorkout] = await db.insert(planWorkouts).values({
      planWeekId: week.id,
      dayIndex: 1,
      workoutType: 'easy_run',
    }).returning();

    await db.insert(workoutLogs).values({
      userId: owner.id,
      date: today,
      distanceKm: '10.00',
      durationMinutes: 50,
    });
    await db.insert(workoutLogs).values({
      userId: clubMate.id,
      date: today,
      distanceKm: '3.00',
      durationMinutes: 20,
    });
    await db.insert(workoutLogs).values({
      userId: owner.id,
      planWorkoutId: planWorkout.id,
      date: today,
      durationMinutes: 0,
      distanceKm: '0',
      outcomeVersion: 1,
      outcome: 'skipped',
      skipReason: 'schedule',
      painFlag: false,
      illnessFlag: false,
    });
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
    if (planIds.length > 0) {
      await db.delete(plans).where(inArray(plans.id, planIds));
    }
    if (templateIds.length > 0) {
      await db.delete(planTemplates).where(inArray(planTemplates.id, templateIds));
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

  describe('clubs', () => {
    it('returns 404 for a private club to a non-member', async () => {
      await expect(ClubService.getById(clubB.id, stranger.id)).rejects.toMatchObject({
        statusCode: 404,
        code: 'CLUB_NOT_FOUND',
      });
      await expect(ClubService.getLeaderboard(clubB.id, stranger.id)).rejects.toMatchObject({
        statusCode: 404,
        code: 'CLUB_NOT_FOUND',
      });
    });

    it('returns a private club to a member without any email', async () => {
      const club = await ClubService.getById(clubB.id, otherClubMember.id);
      expect(club.id).toBe(clubB.id);
      expect(JSON.stringify(club)).not.toContain('email');
    });

    it('returns a public club without any email', async () => {
      const club = await ClubService.getById(clubA.id, stranger.id);
      expect(club.id).toBe(clubA.id);
      expect(JSON.stringify(club)).not.toContain('email');
    });

    it('drops userEmail and skipped runs from the leaderboard', async () => {
      const rows = await ClubService.getLeaderboard(clubA.id, stranger.id);
      const serialized = JSON.stringify(rows);
      expect(serialized).not.toContain('userEmail');
      expect(serialized).not.toContain('email');

      const ownerRow = rows.find((row) => row.userId === owner.id);
      expect(Number(ownerRow?.totalDistance)).toBe(10);
      expect(Number(ownerRow?.runCount)).toBe(1);

      // Legacy v0 logs have a NULL outcome and must still count.
      const clubMateRow = rows.find((row) => row.userId === clubMate.id);
      expect(Number(clubMateRow?.totalDistance)).toBe(3);
      expect(Number(clubMateRow?.runCount)).toBe(1);
    });

    it('lets a non-admin member leave on their own', async () => {
      const club = await createClub('Leave Club', true, owner.id);
      await db.insert(clubMembers).values([
        { clubId: club.id, userId: owner.id, role: 'admin' },
        { clubId: club.id, userId: friend.id },
      ]);

      await expect(ClubService.removeMember(club.id, friend.id, friend.id)).resolves.toMatchObject({
        message: 'Member removed',
      });

      const remaining = await db.select()
        .from(clubMembers)
        .where(and(eq(clubMembers.clubId, club.id), eq(clubMembers.userId, friend.id)));
      expect(remaining).toEqual([]);
    });

    it('still refuses the sole admin leaving', async () => {
      const club = await createClub('Solo Admin Club', true, owner.id);
      await db.insert(clubMembers).values([{ clubId: club.id, userId: owner.id, role: 'admin' }]);

      await expect(ClubService.removeMember(club.id, owner.id, owner.id)).rejects.toMatchObject({
        statusCode: 400,
        code: 'LAST_ADMIN',
      });
    });
  });

  describe('feed', () => {
    it('shows a club-only entry to a member of that entry club', async () => {
      const feed = await FeedService.getFeed(clubMate.id);
      expect(feed.entries.some((entry) => entry.workoutLogId === clubOnlyLogId)).toBe(true);
    });

    it('hides a club-only entry from a member of another club', async () => {
      const feed = await FeedService.getFeed(otherClubMember.id);
      expect(feed.entries.some((entry) => entry.workoutLogId === clubOnlyLogId)).toBe(false);
    });

    it('never shows a private entry', async () => {
      for (const viewer of [friend, stranger, clubMate, otherClubMember]) {
        const feed = await FeedService.getFeed(viewer.id);
        expect(feed.entries.some((entry) => entry.workoutLogId === privateLogId)).toBe(false);
      }
    });

    it('shows a public entry to a friend and a club mate but not a stranger', async () => {
      const friendFeed = await FeedService.getFeed(friend.id);
      expect(friendFeed.entries.some((entry) => entry.workoutLogId === publicLogId)).toBe(true);

      const clubMateFeed = await FeedService.getFeed(clubMate.id);
      expect(clubMateFeed.entries.some((entry) => entry.workoutLogId === publicLogId)).toBe(true);

      const strangerFeed = await FeedService.getFeed(stranger.id);
      expect(strangerFeed.entries.some((entry) => entry.workoutLogId === publicLogId)).toBe(false);
    });
  });
});
