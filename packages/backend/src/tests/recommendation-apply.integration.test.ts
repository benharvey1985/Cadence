import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { asc, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { planTemplates } from '../db/schema/plan-templates';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { planRevisions } from '../db/schema/plan-revisions';
import { workoutLogs } from '../db/schema/workout-logs';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerSchedule,
} from '../services/beginner-plan';
import { getScheduledDate } from '../services/plan-dates';
import { RecommendationService } from '../services/recommendation.service';
import {
  RecommendationApplyService,
  canonicalApplyRequestHash,
} from '../services/recommendation-apply.service';
import { WorkoutLogService } from '../services/workout-log.service';
import { SafetyLockService } from '../services/safety-lock.service';
import { SyncService } from '../services/sync.service';
import type { ApplyRecommendationInput } from '../config/schemas';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;
const FIXED_TIME = new Date('2026-11-01T12:00:00.000Z');
const OLD_TIME = new Date('2026-10-20T00:00:00.000Z');

type PlanRow = typeof plans.$inferSelect;
type WeekRow = typeof planWeeks.$inferSelect;
type WorkoutRow = typeof planWorkouts.$inferSelect;
type Preview = Awaited<ReturnType<typeof RecommendationService.getRecommendationInTransaction>>;

interface Fixture {
  user: typeof users.$inferSelect;
  otherUser: typeof users.$inferSelect;
  plan: PlanRow;
  weeks: WeekRow[];
  workouts: WorkoutRow[];
}

let templateId: string;
let fixture: Fixture | undefined;
const createdUserIds = new Set<string>();

async function createUser() {
  const [user] = await db.insert(users).values({
    email: `apply-${randomUUID()}@example.test`,
    passwordHash: 'test-hash',
    name: 'Apply Runner',
  }).returning();
  createdUserIds.add(user.id);
  return user;
}

async function createPlan(
  userId: string,
  options: { startDate?: string; durationWeeks?: number; currentStage?: number } = {},
): Promise<Omit<Fixture, 'user' | 'otherUser'>> {
  const startDate = options.startDate ?? '2026-10-25';
  const durationWeeks = options.durationWeeks ?? 4;
  const currentStage = options.currentStage ?? 0;
  const [plan] = await db.insert(plans).values({
    userId,
    templateId,
    name: 'Recommendation Apply Plan',
    raceDate: '2027-01-01',
    startDate,
    daysPerWeek: 3,
    durationWeeks,
    status: 'active',
    generatorVersion: BEGINNER_GENERATOR_VERSION,
    rulesSnapshot: structuredClone(BEGINNER_5K_CONFIG),
    currentStage,
    scheduleVersion: 1,
    timeZone: 'UTC',
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
  }).returning();

  const weekValues = Array.from({ length: durationWeeks }, (_, index) => ({
    planId: plan.id,
    weekNumber: index + 1,
    phase: 'base',
    totalMileage: null,
    isRecoveryWeek: false,
    isAdjusted: false,
    adjustmentMetadata: index === 2 ? { prior: { source: 'fixture' } } : null,
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
  }));
  const weeks = await db.insert(planWeeks).values(weekValues).returning();
  const weekByNumber = new Map(weeks.map((week) => [week.weekNumber, week]));
  const schedule = buildBeginnerSchedule(durationWeeks, BEGINNER_5K_CONFIG, currentStage);
  const workoutValues = schedule.flatMap((week) => week.workouts.map((workout) => ({
    planWeekId: weekByNumber.get(week.weekNumber)!.id,
    dayIndex: workout.dayIndex,
    workoutType: workout.workoutType,
    description: workout.description,
    distanceKm: workout.distanceKm,
    durationMinutes: workout.durationMinutes,
    plannedDurationMinutes: workout.plannedDurationMinutes,
    paceTarget: workout.paceTarget,
    prescription: workout.prescription,
    isCompleted: false,
    createdAt: OLD_TIME,
    updatedAt: OLD_TIME,
  })));
  const workouts = await db.insert(planWorkouts).values(workoutValues).returning();

  return {
    plan,
    weeks: weeks.sort((a, b) => a.weekNumber - b.weekNumber),
    workouts,
  };
}

async function makeFixture(options: { startDate?: string; durationWeeks?: number; currentStage?: number } = {}) {
  const user = await createUser();
  const otherUser = await createUser();
  const owned = await createPlan(user.id, options);
  return { user, otherUser, ...owned };
}

function dateForWorkout(plan: PlanRow, workout: WorkoutRow, weeks: WeekRow[]) {
  const week = weeks.find((candidate) => candidate.id === workout.planWeekId)!;
  return getScheduledDate(plan, week.weekNumber, workout.dayIndex);
}

async function createLog(
  current: Fixture,
  workout: WorkoutRow,
  evaluation: 'green' | 'amber' | 'red' = 'green',
  patch: Record<string, unknown> = {},
) {
  return WorkoutLogService.create(current.user.id, {
    outcome: 'completed',
    planWorkoutId: workout.id,
    date: dateForWorkout(current.plan, workout, current.weeks),
    distanceKm: 3.5,
    durationMinutes: workout.plannedDurationMinutes ?? 30,
    perceivedEffort: evaluation === 'red' ? 7 : evaluation === 'amber' ? 5 : 3,
    soreness: evaluation === 'red' ? 7 : 2,
    painFlag: false,
    illnessFlag: false,
    extraWalkBreaks: 0,
    actualWorkoutType: workout.workoutType === 'easy_run' ? 'easy_run' : 'run_walk',
    ...patch,
  });
}

async function logCohort(
  current: Fixture,
  asOfDate: string,
  evaluations: Array<'green' | 'amber' | 'red'> = ['green', 'green', 'green'],
) {
  const due = current.workouts
    .filter((workout) => workout.workoutType !== 'rest')
    .filter((workout) => dateForWorkout(current.plan, workout, current.weeks) <= asOfDate)
    .sort((a, b) => dateForWorkout(current.plan, a, current.weeks).localeCompare(dateForWorkout(current.plan, b, current.weeks)));
  const cohort = due.slice(-3);
  expect(cohort).toHaveLength(3);
  const logs = [];
  for (let index = 0; index < cohort.length; index += 1) {
    logs.push(await createLog(current, cohort[index]!, evaluations[index] ?? 'green'));
  }
  return logs;
}

async function getPreview(planId: string, userId: string, asOfDate: string): Promise<Preview> {
  return db.transaction((tx) => RecommendationService.getRecommendationInTransaction(
    tx,
    planId,
    userId,
    asOfDate,
  ));
}

function bodyFromPreview(preview: Preview): ApplyRecommendationInput {
  return {
    expectedScheduleVersion: preview.expectedScheduleVersion,
    previewFingerprint: preview.previewFingerprint,
    asOfDate: preview.asOfDate,
  };
}

function apply(current: Fixture, body: ApplyRecommendationInput, key: string) {
  return RecommendationApplyService.apply(current.plan.id, current.user.id, body, key);
}

async function revisionsFor(current: Fixture) {
  return db.select().from(planRevisions).where(eq(planRevisions.planId, current.plan.id));
}

async function readSchedule(current: Fixture) {
  const [planRows, weekRows] = await Promise.all([
    db.select().from(plans).where(eq(plans.id, current.plan.id)),
    db.select().from(planWeeks).where(eq(planWeeks.planId, current.plan.id)).orderBy(asc(planWeeks.weekNumber)),
  ]);
  const workoutRows = await db.select().from(planWorkouts)
    .where(inArray(planWorkouts.planWeekId, weekRows.map((week) => week.id)))
    .orderBy(asc(planWorkouts.id));
  return {
    plan: planRows[0]!,
    weeks: weekRows,
    workouts: workoutRows,
  };
}

describeDatabase('recommendation apply/delete/sync integration (PostgreSQL 17)', () => {
  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });
    const [template] = await db.select({ id: planTemplates.id })
      .from(planTemplates)
      .where(eq(planTemplates.slug, 'beginner-5k-time'))
      .limit(1);
    if (!template) throw new Error('Beginner template was not installed by migrations');
    templateId = template.id;
  }, 30_000);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_TIME);
    createdUserIds.clear();
    fixture = await makeFixture();
  });

  afterEach(async () => {
    vi.useRealTimers();
    const userIds = [...createdUserIds];
    if (userIds.length > 0) {
      await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
      await db.delete(plans).where(inArray(plans.userId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    fixture = undefined;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('applies on a Sunday boundary with exact revision contents and immutable past/current rows', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    expect(preview).toMatchObject({ canApply: true, action: 'progress', currentStage: 0, proposedStage: 1 });
    expect(preview.futureWorkoutDiff[0]!.scheduledDate).toBe('2026-11-08');

    const before = await readSchedule(current);
    const body = bodyFromPreview(preview);
    const revision = await apply(current, body, 'sunday-apply');
    const after = await readSchedule(current);
    const changed = preview.futureWorkoutDiff.filter((entry) => entry.changed);
    const changedWeekNumbers = [...new Set(changed.map((entry) => entry.weekNumber))].sort((a, b) => a - b);

    expect(revision).toMatchObject({
      planId: current.plan.id,
      actorUserId: current.user.id,
      fromScheduleVersion: 1,
      toScheduleVersion: 2,
      generatorVersion: BEGINNER_GENERATOR_VERSION,
      rulesVersion: preview.rulesVersion,
      action: 'progress',
      reasonCodes: preview.reasonCodes,
      asOfDate: '2026-11-01',
      currentStageBefore: 0,
      currentStageAfter: 1,
      sourceWorkoutIds: preview.sourceWorkoutIds,
      sourceLogIds: preview.sourceLogIds,
      previewFingerprint: preview.previewFingerprint,
      evidenceFingerprint: preview.evidenceFingerprint,
      idempotencyKey: 'sunday-apply',
      requestHash: canonicalApplyRequestHash(body),
    });

    const expectedWorkoutChanges = changed.map((entry) => ({
      id: entry.id,
      scheduledDate: entry.scheduledDate,
      weekNumber: entry.weekNumber,
      dayIndex: entry.dayIndex,
      before: entry.current,
      after: entry.proposed,
    }));
    const expectedWeekChanges = changedWeekNumbers.map((weekNumber) => {
      const week = before.weeks.find((candidate) => candidate.weekNumber === weekNumber)!;
      const adjustmentMetadata = {
        before: week.adjustmentMetadata ?? null,
        after: {
          action: 'progress',
          currentStageBefore: 0,
          currentStageAfter: 1,
          asOfDate: '2026-11-01',
          sourceWorkoutIds: preview.sourceWorkoutIds,
          sourceLogIds: preview.sourceLogIds,
          previewFingerprint: preview.previewFingerprint,
          evidenceFingerprint: preview.evidenceFingerprint,
          changedWorkoutIds: changed.filter((entry) => entry.weekNumber === weekNumber).map((entry) => entry.id),
        },
      };
      return {
        id: week.id,
        weekNumber,
        before: { isAdjusted: week.isAdjusted, adjustmentMetadata: week.adjustmentMetadata ?? null },
        after: { isAdjusted: true, adjustmentMetadata },
      };
    });
    expect(revision.changes).toEqual({ workouts: expectedWorkoutChanges, weeks: expectedWeekChanges });

    expect(after.plan).toMatchObject({ currentStage: 1, scheduleVersion: 2, createdAt: before.plan.createdAt });
    expect(after.plan.updatedAt.getTime()).toBeGreaterThan(before.plan.updatedAt.getTime());
    expect(after.weeks[0]).toEqual(before.weeks[0]);
    expect(after.weeks[1]).toEqual(before.weeks[1]);
    const changedIds = new Set(changed.map((entry) => entry.id));
    for (const workout of before.workouts) {
      if (!changedIds.has(workout.id)) {
        expect(after.workouts.find((candidate) => candidate.id === workout.id)).toEqual(workout);
      }
    }
    for (const entry of changed) {
      const persisted = after.workouts.find((candidate) => candidate.id === entry.id)!;
      expect(persisted).toMatchObject({
        description: entry.proposed.description,
        workoutType: entry.proposed.workoutType,
        plannedDurationMinutes: entry.proposed.plannedDurationMinutes,
        prescription: entry.proposed.prescription,
        createdAt: OLD_TIME,
      });
      expect(persisted.updatedAt.getTime()).toBeGreaterThan(OLD_TIME.getTime());
      const weekNumber = before.weeks.find((week) => week.id === persisted.planWeekId)!.weekNumber;
      const persistedWeek = after.weeks.find((week) => week.weekNumber === weekNumber)!;
      expect(persistedWeek).toMatchObject({
        isAdjusted: true,
        adjustmentMetadata: expectedWeekChanges.find((week) => week.weekNumber === weekNumber)!.after.adjustmentMetadata,
      });
      expect(persistedWeek.updatedAt.getTime()).toBeGreaterThan(OLD_TIME.getTime());
    }

    const history = await RecommendationApplyService.listRevisions(current.plan.id, current.user.id);
    expect(history.map((entry) => entry.id)).toEqual([revision.id]);
    await expect(RecommendationApplyService.listRevisions(current.plan.id, current.otherUser.id))
      .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
  });

  it.each(['archived', 'completed'] as const)(
    'rejects fresh apply on a %s plan but still replays an existing idempotency key',
    async (status) => {
      const current = fixture!;
      await logCohort(current, '2026-11-01');
      const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
      const body = bodyFromPreview(preview);
      const original = await apply(current, body, `active-before-${status}`);
      await db.update(plans).set({ status }).where(eq(plans.id, current.plan.id));

      expect(await apply(current, body, `active-before-${status}`)).toEqual(original);
      await expect(apply(current, body, `fresh-${status}`)).rejects.toMatchObject({
        statusCode: 409,
        code: 'PLAN_NOT_ACTIVE',
      });
      expect(await revisionsFor(current)).toHaveLength(1);
      expect((await readSchedule(current)).plan).toMatchObject({ status, scheduleVersion: 2 });
    },
  );

  it('applies midweek without touching current or past workouts and adjusts only the future remainder', async () => {
    const current = fixture!;
    vi.setSystemTime(new Date('2026-11-04T12:00:00.000Z'));
    await logCohort(current, '2026-11-04');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-04');
    expect(preview.canApply).toBe(true);
    const before = await readSchedule(current);

    await apply(current, bodyFromPreview(preview), 'midweek-apply');
    const after = await readSchedule(current);
    const changed = preview.futureWorkoutDiff.filter((entry) => entry.changed);
    const changedIds = new Set(changed.map((entry) => entry.id));

    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((entry) => entry.scheduledDate > '2026-11-04')).toBe(true);
    expect(after.plan).toMatchObject({ currentStage: 1, scheduleVersion: 2 });
    for (const workout of before.workouts) {
      if (!changedIds.has(workout.id)) {
        expect(after.workouts.find((candidate) => candidate.id === workout.id)).toEqual(workout);
      }
    }
    expect(after.weeks[0]).toEqual(before.weeks[0]);
    expect(after.weeks[1]).toEqual(before.weeks[1]);
    for (const week of after.weeks.filter((candidate) => candidate.weekNumber > 2)) {
      expect(week.adjustmentMetadata).toMatchObject({
        after: {
          changedWorkoutIds: changed.filter((entry) => entry.weekNumber === week.weekNumber).map((entry) => entry.id),
        },
      });
      expect(week.adjustmentMetadata).not.toEqual(before.weeks.find((candidate) => candidate.id === week.id)!.adjustmentMetadata);
    }
  });

  it('rejects future workout logs, safety locks, and plans with no future weeks with blockers', async () => {
    const current = fixture!;
    const sourceLogs = await logCohort(current, '2026-11-01');
    const futureWorkout = current.workouts.find((workout) =>
      workout.workoutType !== 'rest'
      && dateForWorkout(current.plan, workout, current.weeks) === '2026-11-09')!;
    const futureLog = await createLog(current, futureWorkout);
    const futurePreview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    expect(futurePreview.canApply).toBe(false);
    await expect(apply(current, bodyFromPreview(futurePreview), 'future-log'))
      .rejects.toMatchObject({
        statusCode: 409,
        code: 'APPLY_BLOCKED',
        details: { blockers: expect.arrayContaining([expect.stringMatching(/FUTURE/)]) },
      });
    expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, futureLog.id))).toHaveLength(1);

    await WorkoutLogService.delete(futureLog.id, current.user.id);
    const source = current.workouts.find((workout) =>
      workout.workoutType !== 'rest'
      && dateForWorkout(current.plan, workout, current.weeks) === '2026-10-26')!;
    const sourceLog = sourceLogs.find((log) => log.planWorkoutId === source.id)!;
    await WorkoutLogService.update(sourceLog.id, current.user.id, { painFlag: true });
    const safetyPreview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    expect(safetyPreview.canApply).toBe(false);
    await expect(apply(current, bodyFromPreview(safetyPreview), 'safety'))
      .rejects.toMatchObject({
        statusCode: 409,
        code: 'APPLY_BLOCKED',
        details: { blockers: expect.arrayContaining(['SAFETY_LOCK']) },
      });
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).not.toBeNull();

    const noFuture = await makeFixture({ durationWeeks: 1 });
    vi.setSystemTime(new Date('2026-11-06T12:00:00.000Z'));
    await logCohort(noFuture, '2026-11-06');
    const noFuturePreview = await getPreview(noFuture.plan.id, noFuture.user.id, '2026-11-06');
    expect(noFuturePreview.canApply).toBe(false);
    await expect(apply(noFuture, bodyFromPreview(noFuturePreview), 'no-future'))
      .rejects.toMatchObject({
        statusCode: 409,
        code: 'APPLY_BLOCKED',
        details: { blockers: expect.arrayContaining([expect.stringMatching(/NO_FUTURE/)]) },
      });
  }, 30_000);

  it('returns one original revision for same-key concurrent retries and canonical request order', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    const body = bodyFromPreview(preview);

    const [first, second] = await Promise.all([
      apply(current, body, 'same-key'),
      apply(current, {
        asOfDate: body.asOfDate,
        previewFingerprint: body.previewFingerprint,
        expectedScheduleVersion: body.expectedScheduleVersion,
      }, 'same-key'),
    ]);

    expect(first.id).toBe(second.id);
    expect(second).toEqual(first);
    expect(await revisionsFor(current)).toHaveLength(1);
    expect((await readSchedule(current)).plan.scheduleVersion).toBe(2);
  });

  it('rejects same-key/different-request and different-key/stale-version retries', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    const body = bodyFromPreview(preview);
    await apply(current, body, 'original');

    await expect(apply(current, {
      ...body,
      expectedScheduleVersion: 999,
      previewFingerprint: 'b'.repeat(64),
    }, 'original')).rejects.toMatchObject({ statusCode: 409, code: 'IDEMPOTENCY_KEY_REUSED' });

    await expect(apply(current, body, 'fresh-key')).rejects.toMatchObject({
      statusCode: 409,
      code: 'STALE_SCHEDULE_VERSION',
    });
    expect(await revisionsFor(current)).toHaveLength(1);
  });

  it('rejects a stale preview fingerprint before changing the schedule', async () => {
    const current = fixture!;
    const sourceLogs = await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    const body = bodyFromPreview(preview);
    await WorkoutLogService.update(sourceLogs[0]!.id, current.user.id, { notes: 'Evidence changed after preview' });

    await expect(apply(current, body, 'stale-fingerprint')).rejects.toMatchObject({
      statusCode: 409,
      code: 'STALE_PREVIEW_FINGERPRINT',
    });
    expect(await revisionsFor(current)).toHaveLength(0);
    expect((await readSchedule(current)).plan).toMatchObject({ scheduleVersion: 1, currentStage: 0 });
  });

  it('resolves a same-key retry after UTC midnight before checking the stale asOf date', async () => {
    const current = fixture!;
    vi.setSystemTime(new Date('2026-11-01T23:59:59.999Z'));
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    const body = bodyFromPreview(preview);
    const first = await apply(current, body, 'midnight-key');

    vi.setSystemTime(new Date('2026-11-02T00:00:00.000Z'));
    const retry = await apply(current, body, 'midnight-key');

    expect(retry).toEqual(first);
    expect(await revisionsFor(current)).toHaveLength(1);
  });

  it('blocks fresh-key reapplication across a UTC date boundary with the evidence guard', async () => {
    const current = fixture!;
    vi.setSystemTime(new Date('2026-10-31T23:59:59.999Z'));
    await logCohort(current, '2026-10-31', ['green', 'amber', 'green']);
    const firstPreview = await getPreview(current.plan.id, current.user.id, '2026-10-31');
    expect(firstPreview).toMatchObject({ action: 'repeat', canApply: true, currentStage: 0, proposedStage: 0 });
    await apply(current, bodyFromPreview(firstPreview), 'first-day');

    vi.setSystemTime(new Date('2026-11-01T00:00:00.000Z'));
    const nextPreview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    await expect(apply(current, bodyFromPreview(nextPreview), 'second-day')).rejects.toMatchObject({
      statusCode: 409,
      code: 'APPLY_BLOCKED',
      details: { blockers: expect.arrayContaining(['EVIDENCE_ALREADY_APPLIED']) },
    });
    expect(await revisionsFor(current)).toHaveLength(1);
  });

  it.each([
    ['repeat', ['green', 'amber', 'green'] as const],
    ['stage-0 reduce', ['red', 'red', 'red'] as const],
  ])('records one no-change revision for %s and blocks fresh-key reapplication', async (_name, evaluations) => {
    const current = fixture!;
    await logCohort(current, '2026-11-01', [...evaluations]);
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    expect(preview).toMatchObject({ canApply: true, currentStage: 0, proposedStage: 0 });
    expect(preview.futureWorkoutDiff.every((entry) => !entry.changed)).toBe(true);
    const before = await readSchedule(current);

    const revision = await apply(current, bodyFromPreview(preview), 'no-change');
    const after = await readSchedule(current);

    expect(revision).toMatchObject({
      action: preview.action,
      fromScheduleVersion: 1,
      toScheduleVersion: 2,
      currentStageBefore: 0,
      currentStageAfter: 0,
      changes: { workouts: [], weeks: [] },
    });
    expect(after.plan).toMatchObject({ currentStage: 0, scheduleVersion: 2 });
    expect(after.weeks).toEqual(before.weeks);
    expect(after.workouts).toEqual(before.workouts);

    const repeatPreview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    await expect(apply(current, bodyFromPreview(repeatPreview), 'no-change-fresh')).rejects.toMatchObject({
      statusCode: 409,
      code: 'APPLY_BLOCKED',
      details: { blockers: expect.arrayContaining(['EVIDENCE_ALREADY_APPLIED']) },
    });
    expect(await revisionsFor(current)).toHaveLength(1);
  });

  it('serializes apply against delete of a future log without partial changes', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const futureWorkout = current.workouts.find((workout) =>
      workout.workoutType !== 'rest'
      && dateForWorkout(current.plan, workout, current.weeks) === '2026-11-09')!;
    const futureLog = await createLog(current, futureWorkout);
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');

    const [applyResult, deleteResult] = await Promise.allSettled([
      apply(current, bodyFromPreview(preview), 'apply-delete-race'),
      WorkoutLogService.delete(futureLog.id, current.user.id),
    ]);

    expect(deleteResult.status).toBe('fulfilled');
    expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, futureLog.id))).toHaveLength(0);
    const revisions = await revisionsFor(current);
    const plan = (await readSchedule(current)).plan;
    if (applyResult.status === 'fulfilled') {
      expect(revisions).toHaveLength(1);
      expect(plan.scheduleVersion).toBe(2);
    } else {
      expect(applyResult.reason).toMatchObject({ statusCode: 409 });
      expect(['APPLY_BLOCKED', 'STALE_PREVIEW_FINGERPRINT']).toContain(applyResult.reason.code);
      expect(revisions).toHaveLength(0);
      expect(plan.scheduleVersion).toBe(1);
    }
  });

  it('maps a nested PostgreSQL lock timeout to 409 PLAN_BUSY', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    const lockClient = await pool.connect();
    try {
      await lockClient.query('BEGIN');
      await lockClient.query('SELECT id FROM plans WHERE id = $1 FOR UPDATE', [current.plan.id]);
      await expect(apply(current, bodyFromPreview(preview), 'locked-plan')).rejects.toMatchObject({
        statusCode: 409,
        code: 'PLAN_BUSY',
      });
    } finally {
      await lockClient.query('ROLLBACK');
      lockClient.release();
    }
    expect(await revisionsFor(current)).toHaveLength(0);
  }, 15_000);

  it('makes the plan and only changed future weeks/workouts visible to incremental sync', async () => {
    const current = fixture!;
    await logCohort(current, '2026-11-01');
    const preview = await getPreview(current.plan.id, current.user.id, '2026-11-01');
    await apply(current, bodyFromPreview(preview), 'sync-apply');
    const changed = preview.futureWorkoutDiff.filter((entry) => entry.changed);
    const changedIds = new Set(changed.map((entry) => entry.id));
    const changedWeekIds = new Set(current.weeks
      .filter((week) => changed.some((entry) => entry.weekNumber === week.weekNumber))
      .map((week) => week.id));

    const pulled = await SyncService.pull('2026-10-31T23:59:59.999Z', current.user.id);

    // Fixture rows carry a created_at older than the cursor, so the client
    // already has them: changed rows arrive as updates, never as creates.
    expect(pulled.changes.plans.created).toEqual([]);
    expect(pulled.changes.plan_weeks.created).toEqual([]);
    expect(pulled.changes.plan_workouts.created).toEqual([]);
    expect(pulled.changes.plans.updated.map((plan) => plan.id)).toEqual([current.plan.id]);
    expect(new Set(pulled.changes.plan_weeks.updated.map((week) => week.id))).toEqual(changedWeekIds);
    expect(new Set(pulled.changes.plan_workouts.updated.map((workout) => workout.id))).toEqual(changedIds);
    for (const workout of current.workouts) {
      if (!changedIds.has(workout.id)) {
        expect(pulled.changes.plan_workouts.updated.some((record) => record.id === workout.id)).toBe(false);
      }
    }
  });

  it('deletes an owned linked log transactionally without clearing its safety lock', async () => {
    const current = fixture!;
    const workout = current.workouts.find((candidate) =>
      candidate.workoutType !== 'rest'
      && dateForWorkout(current.plan, candidate, current.weeks) === '2026-10-26')!;
    const log = await createLog(current, workout, 'green', { painFlag: true });
    const lock = await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id);
    expect(lock).toMatchObject({ sourceLogId: log.id, status: 'active' });

    await WorkoutLogService.delete(log.id, current.user.id);

    expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, log.id))).toHaveLength(0);
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toMatchObject({
      id: lock!.id,
      status: 'active',
      reasonCode: 'pain',
      sourceLogId: null,
    });
    expect((await readSchedule(current)).plan).toEqual(current.plan);

    await expect(WorkoutLogService.delete(log.id, current.otherUser.id))
      .rejects.toMatchObject({ statusCode: 404, code: 'WORKOUT_LOG_NOT_FOUND' });
  });
});
