import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { friendships } from '../db/schema/friendships';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { syncTombstones } from '../db/schema/sync-tombstones';
import { planTemplates } from '../db/schema/plan-templates';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { seedTemplates } from '../db/seed';
import { WorkoutLogService } from '../services/workout-log.service';
import { PlanService } from '../services/plan.service';
import { SyncService, type PullResult } from '../services/sync.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

const SYNC_TABLES = ['workout_logs', 'plans', 'plan_weeks', 'plan_workouts'] as const;

function ids(changes: PullResult['changes'], table: (typeof SYNC_TABLES)[number], bucket: 'created' | 'updated') {
  return changes[table][bucket].map((record) => record.id as string);
}

function allIds(changes: PullResult['changes'], table: (typeof SYNC_TABLES)[number]) {
  return [...ids(changes, table, 'created'), ...ids(changes, table, 'updated'), ...changes[table].deleted];
}

function expectNoDuplicates(changes: PullResult['changes']) {
  for (const table of SYNC_TABLES) {
    const listed = allIds(changes, table);
    expect(new Set(listed).size).toBe(listed.length);
  }
}

describeDatabase('sync push and delete propagation', () => {
  const userIds: string[] = [];
  let templateId: string;
  let beginnerTemplateId: string;

  async function createUser(label: string) {
    const [user] = await db.insert(users).values({
      email: `sync-write-${label}-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name: `Sync Writer ${label}`,
    }).returning();
    userIds.push(user.id);
    return user;
  }

  async function createPlanWithWeeks(userId: string, weekCount: number, workoutsPerWeek: number) {
    const [plan] = await db.insert(plans).values({
      userId,
      templateId,
      name: `Sync plan ${randomUUID()}`,
      raceDate: '2026-06-01',
      startDate: '2026-01-01',
      daysPerWeek: workoutsPerWeek,
      durationWeeks: weekCount,
    }).returning();

    const weeks = await db.insert(planWeeks).values(
      Array.from({ length: weekCount }, (_, index) => ({
        planId: plan.id,
        weekNumber: index + 1,
        phase: 'base',
      })),
    ).returning();

    const workouts = await db.insert(planWorkouts).values(
      weeks.flatMap((week) => Array.from({ length: workoutsPerWeek }, (_, dayIndex) => ({
        planWeekId: week.id,
        dayIndex,
        workoutType: 'easy_run',
        description: `Day ${dayIndex + 1}`,
        plannedDurationMinutes: 30,
      }))),
    ).returning();

    return { plan, weeks, workouts };
  }

  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });
    await seedTemplates();
    const [template] = await db.select({ id: planTemplates.id }).from(planTemplates).limit(1);
    templateId = template!.id;
    const [beginnerTemplate] = await db.select({ id: planTemplates.id }).from(planTemplates)
      .where(eq(planTemplates.slug, 'beginner-5k-time')).limit(1);
    beginnerTemplateId = beginnerTemplate!.id;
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

  it('tombstones the plan, every week and every workout when a plan is deleted', async () => {
    const owner = await createUser('cascade');
    const seeded = await createPlanWithWeeks(owner.id, 2, 2);
    const weekIds = seeded.weeks.map((week) => week.id);
    const workoutIds = seeded.workouts.map((workout) => workout.id);

    await PlanService.delete(seeded.plan.id, owner.id);

    const pulled = await SyncService.pull(null, owner.id);

    expect(pulled.changes.plans.deleted).toContain(seeded.plan.id);
    expect(pulled.changes.plan_weeks.deleted).toEqual(expect.arrayContaining(weekIds));
    expect(pulled.changes.plan_workouts.deleted).toEqual(expect.arrayContaining(workoutIds));

    expect(ids(pulled.changes, 'plans', 'created')).not.toContain(seeded.plan.id);
    expect(ids(pulled.changes, 'plans', 'updated')).not.toContain(seeded.plan.id);
    for (const weekId of weekIds) {
      expect(ids(pulled.changes, 'plan_weeks', 'created')).not.toContain(weekId);
      expect(ids(pulled.changes, 'plan_weeks', 'updated')).not.toContain(weekId);
    }
    for (const workoutId of workoutIds) {
      expect(ids(pulled.changes, 'plan_workouts', 'created')).not.toContain(workoutId);
      expect(ids(pulled.changes, 'plan_workouts', 'updated')).not.toContain(workoutId);
    }
    expectNoDuplicates(pulled.changes);
  });

  it('returns the whole caller delta even when another user holds more than 500 rows', async () => {    const crowded = await createUser('crowded');
    const caller = await createUser('caller');
    const crowdedPlans = [
      await createPlanWithWeeks(crowded.id, 52, 5),
      await createPlanWithWeeks(crowded.id, 52, 5),
    ];
    const callerPlan = await createPlanWithWeeks(caller.id, 1, 1);
    const callerLog = await WorkoutLogService.create(caller.id, {
      date: '2026-01-12',
      distanceKm: 5,
      durationMinutes: 30,
    });

    const pulled = await SyncService.pull(null, caller.id);

    expect(ids(pulled.changes, 'workout_logs', 'created')).toEqual([callerLog.id]);
    expect(ids(pulled.changes, 'plans', 'created')).toEqual([callerPlan.plan.id]);
    expect(ids(pulled.changes, 'plan_weeks', 'created')).toEqual(callerPlan.weeks.map((week) => week.id));
    expect(ids(pulled.changes, 'plan_workouts', 'created')).toEqual(
      callerPlan.workouts.map((workout) => workout.id),
    );

    const foreignIds = new Set(crowdedPlans.flatMap((seeded) => [
      seeded.plan.id,
      ...seeded.weeks.map((week) => week.id),
      ...seeded.workouts.map((workout) => workout.id),
    ]));
    for (const table of SYNC_TABLES) {
      expect(allIds(pulled.changes, table).filter((id) => foreignIds.has(id))).toEqual([]);
    }
  });

  it('scopes every table to the caller in SQL', async () => {
    const owner = await createUser('scope-owner');
    const other = await createUser('scope-other');
    const otherPlan = await createPlanWithWeeks(other.id, 2, 2);
    const ownerPlan = await createPlanWithWeeks(owner.id, 1, 1);
    const ownerLog = await WorkoutLogService.create(owner.id, {
      date: '2026-01-15',
      distanceKm: 4,
      durationMinutes: 24,
    });
    const otherLog = await WorkoutLogService.create(other.id, {
      date: '2026-01-16',
      distanceKm: 6,
      durationMinutes: 36,
    });

    const otherIds = new Set([
      otherPlan.plan.id,
      ...otherPlan.weeks.map((week) => week.id),
      ...otherPlan.workouts.map((workout) => workout.id),
      otherLog.id,
    ]);
    const ownerIds = new Set([
      ownerPlan.plan.id,
      ...ownerPlan.weeks.map((week) => week.id),
      ...ownerPlan.workouts.map((workout) => workout.id),
      ownerLog.id,
    ]);

    const asOther = await SyncService.pull(null, other.id);
    expect(ids(asOther.changes, 'plans', 'created')).toEqual([otherPlan.plan.id]);
    expect(ids(asOther.changes, 'plan_weeks', 'created')).toHaveLength(2);
    expect(ids(asOther.changes, 'plan_workouts', 'created')).toHaveLength(4);
    expect(ids(asOther.changes, 'workout_logs', 'created')).toEqual([otherLog.id]);
    for (const table of SYNC_TABLES) {
      expect(allIds(asOther.changes, table).filter((id) => ownerIds.has(id))).toEqual([]);
    }

    const asOwner = await SyncService.pull(null, owner.id);
    expect(ids(asOwner.changes, 'plans', 'created')).toEqual([ownerPlan.plan.id]);
    expect(ids(asOwner.changes, 'plan_weeks', 'created')).toEqual([ownerPlan.weeks[0]!.id]);
    expect(ids(asOwner.changes, 'plan_workouts', 'created')).toEqual([ownerPlan.workouts[0]!.id]);
    expect(ids(asOwner.changes, 'workout_logs', 'created')).toEqual([ownerLog.id]);
    for (const table of SYNC_TABLES) {
      expect(allIds(asOwner.changes, table).filter((id) => otherIds.has(id))).toEqual([]);
    }
  });

  it('re-pulls the same delta and adds only rows newer than the cursor', async () => {
    const user = await createUser('cursor');
    const backdatedId = randomUUID();
    const backdated = new Date(Date.now() - 60_000);

    await db.insert(workoutLogs).values({
      id: backdatedId,
      userId: user.id,
      date: '2026-01-17',
      durationMinutes: 20,
      createdAt: backdated,
      updatedAt: backdated,
    });

    const first = await SyncService.pull(null, user.id);
    expect(ids(first.changes, 'workout_logs', 'created')).toEqual([backdatedId]);

    const freshLog = await WorkoutLogService.create(user.id, {
      date: '2026-01-18',
      distanceKm: 3,
      durationMinutes: 18,
    });

    const second = await SyncService.pull(first.timestamp, user.id);
    expect(ids(second.changes, 'workout_logs', 'created')).toEqual([freshLog.id]);
    expect(ids(second.changes, 'workout_logs', 'updated')).not.toContain(backdatedId);
    expect(second.changes.workout_logs.deleted).not.toContain(backdatedId);
    expectNoDuplicates(second.changes);

    const repeated = await SyncService.pull(first.timestamp, user.id);
    for (const table of SYNC_TABLES) {
      expect(ids(repeated.changes, table, 'created')).toEqual(ids(second.changes, table, 'created'));
      expect(ids(repeated.changes, table, 'updated')).toEqual(ids(second.changes, table, 'updated'));
      expect(repeated.changes[table].deleted).toEqual(second.changes[table].deleted);
    }
    expectNoDuplicates(repeated.changes);
  });

  it('tombstones removed weeks and workouts when an edit regenerates the future schedule', async () => {
    const user = await createUser('regenerate');

    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - 14);
    start.setUTCDate(start.getUTCDate() - start.getUTCDay());
    const startDate = start.toISOString().slice(0, 10);

    const plan = await PlanService.create(user.id, {
      templateId: beginnerTemplateId,
      raceDate: '2027-06-01',
      startDate,
      daysPerWeek: 3,
      durationWeeks: 12,
    });
    const planId = plan.id;

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const daysDiff = Math.floor((today.getTime() - start.getTime()) / 86_400_000);
    const currentWeek = Math.max(0, Math.floor(daysDiff / 7) + 1);
    expect(currentWeek).toBeGreaterThan(1);

    const weeksBefore = await db.select().from(planWeeks).where(eq(planWeeks.planId, planId));
    const removedWeekIds = weeksBefore
      .filter((week) => week.weekNumber > currentWeek)
      .map((week) => week.id);
    expect(removedWeekIds.length).toBeGreaterThan(0);
    const removedWorkouts = await db.select().from(planWorkouts)
      .where(inArray(planWorkouts.planWeekId, removedWeekIds));
    expect(removedWorkouts.length).toBeGreaterThan(0);

    await PlanService.update(planId, user.id, { durationWeeks: 10 });

    const pulled = await SyncService.pull(null, user.id);
    for (const weekId of removedWeekIds) {
      expect(pulled.changes.plan_weeks.deleted).toContain(weekId);
      expect(ids(pulled.changes, 'plan_weeks', 'created')).not.toContain(weekId);
      expect(ids(pulled.changes, 'plan_weeks', 'updated')).not.toContain(weekId);
    }
    for (const workout of removedWorkouts) {
      expect(pulled.changes.plan_workouts.deleted).toContain(workout.id);
      expect(ids(pulled.changes, 'plan_workouts', 'created')).not.toContain(workout.id);
      expect(ids(pulled.changes, 'plan_workouts', 'updated')).not.toContain(workout.id);
    }

    const replacements = await db.select().from(planWeeks)
      .where(and(eq(planWeeks.planId, planId), gt(planWeeks.weekNumber, currentWeek)));
    expect(replacements.length).toBeGreaterThan(0);
    for (const week of replacements) {
      expect(ids(pulled.changes, 'plan_weeks', 'created')).toContain(week.id);
      expect(removedWeekIds).not.toContain(week.id);
    }
  });

  it('bumps an archived plan past the cursor so the archive reaches the next pull', async () => {
    const user = await createUser('archive');
    const first = await createPlanWithWeeks(user.id, 1, 1);
    const backdated = new Date(Date.now() - 60_000);
    await db.update(plans)
      .set({ status: 'active', createdAt: backdated, updatedAt: backdated })
      .where(eq(plans.id, first.plan.id));

    const before = await SyncService.pull(null, user.id);

    const second = await createPlanWithWeeks(user.id, 1, 1);
    await PlanService.update(second.plan.id, user.id, { status: 'active' });

    const after = await SyncService.pull(before.timestamp, user.id);
    const archived = after.changes.plans.updated.find((plan) => plan.id === first.plan.id);
    expect(archived?.status).toBe('archived');
    expect(ids(after.changes, 'plans', 'created')).not.toContain(first.plan.id);
  });
});
