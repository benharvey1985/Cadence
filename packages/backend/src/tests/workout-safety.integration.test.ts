import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { users } from '../db/schema/users';
import { planTemplates } from '../db/schema/plan-templates';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { workoutLogs } from '../db/schema/workout-logs';
import { planSafetyLocks } from '../db/schema/plan-safety-locks';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { BEGINNER_5K_CONFIG, BEGINNER_5K_STAGES } from '../services/beginner-plan';
import { getScheduledDate } from '../services/plan-dates';
import { WorkoutLogService, mapWorkoutLogDbError } from '../services/workout-log.service';
import { PlanService } from '../services/plan.service';
import { SafetyLockService } from '../services/safety-lock.service';
import { SyncService } from '../services/sync.service';
import { DashboardService } from '../services/dashboard.service';
import { AppError } from '../middleware/error.middleware';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;
let templateId: string;

type PlanRow = typeof plans.$inferSelect;
type WorkoutRow = typeof planWorkouts.$inferSelect;

async function createUser() {
  const [user] = await db.insert(users).values({
    email: `lane-b-${randomUUID()}@example.test`,
    passwordHash: 'test-hash',
    name: 'Lane B Runner',
  }).returning();
  return user;
}

async function createPlan(
  userId: string,
  options: {
    startDate: string;
    createdAt?: Date;
    legacy?: boolean;
  },
) {
  const [plan] = await db.insert(plans).values({
    userId,
    templateId,
    name: options.legacy ? 'Legacy Plan' : 'Beginner Plan',
    raceDate: '2026-04-01',
    startDate: options.startDate,
    daysPerWeek: 3,
    durationWeeks: 12,
    status: 'active',
    generatorVersion: options.legacy ? 'legacy' : 'beginner-5k-v1',
    rulesSnapshot: options.legacy ? null : BEGINNER_5K_CONFIG,
    currentStage: options.legacy ? null : 0,
    timeZone: 'UTC',
    ...(options.createdAt !== undefined && { createdAt: options.createdAt }),
  }).returning();

  const [week] = await db.insert(planWeeks).values({
    planId: plan.id,
    weekNumber: 1,
    phase: 'base',
    totalMileage: null,
  }).returning();

  const workoutRows = (options.legacy ? [0] : [1, 3, 5]).map((dayIndex) => ({
    planWeekId: week.id,
    dayIndex,
    workoutType: options.legacy ? 'easy_run' : 'run_walk',
    description: `Session ${dayIndex}`,
    distanceKm: null,
    durationMinutes: null,
    plannedDurationMinutes: options.legacy ? null : 30,
    prescription: options.legacy ? null : {
      schemaVersion: 1 as const,
      generatorVersion: 'beginner-5k-v1' as const,
      stageIndex: 0,
      segments: BEGINNER_5K_STAGES[0]!.mainWork,
    },
    // Deliberately stale: weekly status must come from logs, not this flag.
    isCompleted: true,
  }));
  const workouts = await db.insert(planWorkouts).values(workoutRows).returning();
  return { plan, week, workouts };
}

function completedInput(workout: WorkoutRow, plan: PlanRow, patch: Record<string, unknown> = {}) {
  return {
    outcome: 'completed' as const,
    planWorkoutId: workout.id,
    date: getScheduledDate(plan, 1, workout.dayIndex),
    distanceKm: 3.5,
    durationMinutes: 30,
    perceivedEffort: 4,
    soreness: 2,
    painFlag: false,
    illnessFlag: false,
    extraWalkBreaks: 1,
    actualWorkoutType: 'run_walk' as const,
    ...patch,
  };
}

function legacyPlannedInput(workout: WorkoutRow, plan: PlanRow) {
  return {
    planWorkoutId: workout.id,
    date: getScheduledDate(plan, 1, workout.dayIndex),
    distanceKm: 2,
    durationMinutes: 20,
  };
}

async function expectAppError(promise: Promise<unknown>, statusCode: number, code: string) {
  await expect(promise).rejects.toMatchObject({ statusCode, code });
}

describeDatabase('lane B workout/safety/sync/dashboard integration (PostgreSQL 17)', () => {
  let fixture: Awaited<ReturnType<typeof makeFixture>> | undefined;

  async function makeFixture() {
    const user = await createUser();
    const otherUser = await createUser();
    const owned = await createPlan(user.id, {
      startDate: '2026-01-04',
      createdAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    const foreign = await createPlan(otherUser.id, {
      startDate: '2026-01-04',
      createdAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    return { user, otherUser, ...owned, foreign };
  }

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
    fixture = await makeFixture();
  });

  afterEach(async () => {
    if (fixture) {
      const userIds = [fixture.user.id, fixture.otherUser.id];
      // Remove logs first so cleanup also works if V1 identity/plan-delete
      // protections are enforced by database triggers.
      await db.delete(workoutLogs).where(inArray(workoutLogs.userId, userIds));
      await db.delete(plans).where(inArray(plans.userId, userIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
    fixture = undefined;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('creates V1 only on the scheduled date and rejects foreign ownership', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const input = completedInput(workout, current.plan);
    const log = await WorkoutLogService.create(current.user.id, input);
    expect(log).toMatchObject({ outcomeVersion: 1, outcome: 'completed', userId: current.user.id });

    await expectAppError(
      WorkoutLogService.create(current.user.id, { ...input, date: '2026-01-08' }),
      400,
      'WORKOUT_DATE_MISMATCH',
    );
    await expectAppError(
      WorkoutLogService.create(current.user.id, completedInput(current.foreign.workouts[0]!, current.foreign.plan)),
      400,
      'PLAN_WORKOUT_NOT_FOUND',
    );
  });

  it('rejects a direct DB insert with outcomeVersion=1 and outcome=NULL', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const id = randomUUID();
    const input = completedInput(workout, current.plan);

    await expect(db.insert(workoutLogs).values({
      id,
      userId: current.user.id,
      planWorkoutId: workout.id,
      date: input.date,
      distanceKm: '3.50',
      durationMinutes: 30,
      outcomeVersion: 1,
      outcome: null,
      perceivedEffort: 4,
      soreness: 2,
      painFlag: false,
      illnessFlag: false,
      extraWalkBreaks: 1,
      actualWorkoutType: 'run_walk',
    })).rejects.toMatchObject({
      cause: { code: '23514', constraint: 'workout_logs_v1_outcome_allowed_check' },
    });

    const [inserted] = await db.select({ id: workoutLogs.id })
      .from(workoutLogs)
      .where(eq(workoutLogs.id, id));
    expect(inserted).toBeUndefined();
  });

  it('keeps V1 plan identity non-null at the DB layer and immutable through the service', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const log = await WorkoutLogService.create(current.user.id, completedInput(workout, current.plan));
    expect(log.planWorkoutId).toBe(workout.id);

    await expect(db.update(workoutLogs)
      .set({ planWorkoutId: null })
      .where(eq(workoutLogs.id, log.id)))
      .rejects.toMatchObject({
        cause: { code: '23514', constraint: 'workout_logs_v1_requires_plan_workout_check' },
      });
    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { planWorkoutId: current.workouts[1]!.id }),
      400,
      'PLAN_WORKOUT_IMMUTABLE',
    );
    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { planWorkoutId: null }),
      400,
      'PLAN_WORKOUT_IMMUTABLE',
    );

    const [persisted] = await db.select({ planWorkoutId: workoutLogs.planWorkoutId })
      .from(workoutLogs)
      .where(eq(workoutLogs.id, log.id));
    expect(persisted?.planWorkoutId).toBe(workout.id);
  });

  it('rejects deleting a plan with V1 logs and preserves the plan, workout, and log', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const log = await WorkoutLogService.create(current.user.id, completedInput(workout, current.plan));

    await expectAppError(
      PlanService.delete(current.plan.id, current.user.id),
      409,
      'PLAN_HAS_V1_LOGS',
    );

    const [[persistedPlan], [persistedWeek], [persistedWorkout], [persistedLog]] = await Promise.all([
      db.select({ id: plans.id }).from(plans).where(eq(plans.id, current.plan.id)).limit(1),
      db.select({ id: planWeeks.id }).from(planWeeks).where(eq(planWeeks.id, current.week.id)).limit(1),
      db.select({ id: planWorkouts.id }).from(planWorkouts).where(eq(planWorkouts.id, workout.id)).limit(1),
      db.select({ id: workoutLogs.id, planWorkoutId: workoutLogs.planWorkoutId })
        .from(workoutLogs)
        .where(eq(workoutLogs.id, log.id))
        .limit(1),
    ]);
    expect(persistedPlan?.id).toBe(current.plan.id);
    expect(persistedWeek?.id).toBe(current.week.id);
    expect(persistedWorkout?.id).toBe(workout.id);
    expect(persistedLog).toMatchObject({ id: log.id, planWorkoutId: workout.id });
  });

  it('enforces one log per planned workout and maps duplicates to 409', async () => {
    const current = fixture!;
    const input = completedInput(current.workouts[0]!, current.plan);
    await WorkoutLogService.create(current.user.id, input);
    await expectAppError(WorkoutLogService.create(current.user.id, input), 409, 'DUPLICATE_WORKOUT_LOG');
    const logs = await db.select().from(workoutLogs).where(eq(workoutLogs.planWorkoutId, input.planWorkoutId));
    expect(logs).toHaveLength(1);
  });

  it('freezes V1 identity/date, preserves createdAt, clears branches, and blocks downgrade', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const log = await WorkoutLogService.create(current.user.id, completedInput(workout, current.plan));
    const createdAt = log.createdAt;

    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { date: '2026-01-08' }),
      400,
      'WORKOUT_DATE_IMMUTABLE',
    );
    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { planWorkoutId: null }),
      400,
      'PLAN_WORKOUT_IMMUTABLE',
    );
    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { planWorkoutId: current.workouts[1]!.id }),
      400,
      'PLAN_WORKOUT_IMMUTABLE',
    );
    await expectAppError(
      WorkoutLogService.update(log.id, current.user.id, { outcome: null } as any),
      400,
      'VALIDATION_ERROR',
    );

    const skipped = await WorkoutLogService.update(log.id, current.user.id, {
      outcome: 'skipped',
      durationMinutes: 0,
      skipReason: 'injury',
      painFlag: true,
      illnessFlag: false,
    });
    expect(skipped).toMatchObject({
      outcome: 'skipped',
      durationMinutes: 0,
      distanceKm: null,
      perceivedEffort: null,
      soreness: null,
      extraWalkBreaks: null,
      actualWorkoutType: null,
      skipReason: 'injury',
      createdAt,
    });

    const completed = await WorkoutLogService.update(log.id, current.user.id, {
      outcome: 'completed',
      durationMinutes: 35,
      perceivedEffort: 3,
      soreness: 1,
      extraWalkBreaks: 0,
      actualWorkoutType: 'easy_run',
      painFlag: false,
      illnessFlag: false,
    });
    expect(completed).toMatchObject({
      outcome: 'completed',
      skipReason: null,
      createdAt,
      date: log.date,
      planWorkoutId: log.planWorkoutId,
    });
  });

  it('keeps V0 payloads/check-ins legacy and applies scheduling/unlink rules to planned V0 logs', async () => {
    const current = fixture!;
    const freeForm = await WorkoutLogService.create(current.user.id, {
      date: '2026-01-07',
      distanceKm: 5,
      durationMinutes: 30,
      perceivedEffort: 7,
      painFlag: null,
      illnessFlag: null,
    } as any);
    expect(freeForm).toMatchObject({
      outcomeVersion: 0,
      outcome: null,
      painFlag: null,
      illnessFlag: null,
      perceivedEffort: 7,
    });

    const workout = current.workouts[0]!;
    const date = getScheduledDate(current.plan, 1, workout.dayIndex);
    const planned = await WorkoutLogService.create(current.user.id, {
      planWorkoutId: workout.id,
      date,
      distanceKm: 2,
      durationMinutes: 20,
    });
    await expectAppError(
      WorkoutLogService.update(planned.id, current.user.id, { date: '2026-01-08' }),
      400,
      'WORKOUT_DATE_MISMATCH',
    );
    await expectAppError(
      WorkoutLogService.update(planned.id, current.user.id, { planWorkoutId: null }),
      400,
      'PLAN_WORKOUT_IMMUTABLE',
    );
  });

  it('activates safety locks on pain transition, never clears on relief/delete, and clears a specific lock', async () => {
    const current = fixture!;
    const log = await WorkoutLogService.create(
      current.user.id,
      completedInput(current.workouts[0]!, current.plan),
    );
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toBeNull();

    await WorkoutLogService.update(log.id, current.user.id, { painFlag: true });
    const active = await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id);
    expect(active).toMatchObject({ status: 'active', reasonCode: 'pain', sourceLogId: log.id });

    await WorkoutLogService.update(log.id, current.user.id, { painFlag: false });
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toMatchObject({ id: active!.id });

    await expectAppError(
      SafetyLockService.clear(current.foreign.plan.id, active!.id, current.otherUser.id),
      404,
      'SAFETY_LOCK_NOT_FOUND',
    );
    const cleared = await SafetyLockService.clear(current.plan.id, active!.id, current.user.id, 'Reviewed');
    expect(cleared).toMatchObject({
      status: 'cleared',
      note: 'Reviewed',
      clearedByUserId: current.user.id,
    });
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toBeNull();

    await WorkoutLogService.update(log.id, current.user.id, { painFlag: true });
    const secondLock = await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id);
    await WorkoutLogService.delete(log.id, current.user.id);
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toMatchObject({
      id: secondLock!.id,
      status: 'active',
      sourceLogId: null,
    });
  });

  it.each(['update', 'delete'] as const)(
    'maps a held plan lock to PLAN_BUSY during linked-log %s',
    async (operation) => {
      const current = fixture!;
      const log = await WorkoutLogService.create(
        current.user.id,
        legacyPlannedInput(current.workouts[0]!, current.plan),
      );
      const lockClient = await pool.connect();
      try {
        await lockClient.query('BEGIN');
        await lockClient.query('SELECT id FROM plans WHERE id = $1 FOR UPDATE', [current.plan.id]);
        const mutation = operation === 'update'
          ? WorkoutLogService.update(log.id, current.user.id, { notes: 'blocked by plan lock' })
          : WorkoutLogService.delete(log.id, current.user.id);
        await expect(mutation).rejects.toMatchObject({ statusCode: 409, code: 'PLAN_BUSY' });
      } finally {
        await lockClient.query('ROLLBACK');
        lockClient.release();
      }
      expect(await db.select().from(workoutLogs).where(eq(workoutLogs.id, log.id))).toHaveLength(1);
    },
    15_000,
  );

  it.each(['create', 'update'] as const)(
    'maps sync %s contention on a held plan lock to PLAN_BUSY',
    async (operation) => {
      const current = fixture!;
      const input = legacyPlannedInput(current.workouts[0]!, current.plan);
      const log = operation === 'update'
        ? await WorkoutLogService.create(current.user.id, input)
        : null;
      const id = log?.id ?? randomUUID();
      const changes = {
        workout_logs: operation === 'create'
          ? { created: [{ id, ...input }], updated: [], deleted: [] }
          : { created: [], updated: [{ id, notes: 'blocked sync update' }], deleted: [] },
      };
      const lockClient = await pool.connect();
      try {
        await lockClient.query('BEGIN');
        await lockClient.query('SELECT id FROM plans WHERE id = $1 FOR UPDATE', [current.plan.id]);
        await expect(SyncService.push(changes, current.user.id)).rejects.toMatchObject({
          statusCode: 409,
          code: 'PLAN_BUSY',
        });
      } finally {
        await lockClient.query('ROLLBACK');
        lockClient.release();
      }
      const [persisted] = await db.select().from(workoutLogs).where(eq(workoutLogs.id, id));
      if (log) {
        expect(persisted).toMatchObject({ id: log.id, notes: null });
      } else {
        expect(persisted).toBeUndefined();
      }
    },
    15_000,
  );

  it('maps nested PostgreSQL deadlock errors to PLAN_BUSY', () => {
    expect(mapWorkoutLogDbError({ cause: { cause: { code: '40P01' } } })).toMatchObject({
      statusCode: 409,
      code: 'PLAN_BUSY',
    });
  });

  it.each(['update', 'delete'] as const)(
    'serializes plan deletion against linked-log %s without deadlock',
    async (operation) => {
      const current = fixture!;
      const log = await WorkoutLogService.create(
        current.user.id,
        legacyPlannedInput(current.workouts[0]!, current.plan),
      );
      const mutation = operation === 'update'
        ? WorkoutLogService.update(log.id, current.user.id, { notes: 'racing plan deletion' })
        : WorkoutLogService.delete(log.id, current.user.id);

      const [mutationResult, planDeleteResult] = await Promise.allSettled([
        mutation,
        PlanService.delete(current.plan.id, current.user.id),
      ]);

      expect(planDeleteResult.status).toBe('fulfilled');
      if (mutationResult.status === 'rejected') {
        expect(mutationResult.reason).not.toMatchObject({ code: 'PLAN_BUSY' });
        expect(mutationResult.reason.statusCode).not.toBe(500);
        expect([400, 404]).toContain(mutationResult.reason.statusCode);
      }
      expect(await db.select().from(plans).where(eq(plans.id, current.plan.id))).toHaveLength(0);
      const remainingLogs = await db.select().from(workoutLogs).where(eq(workoutLogs.id, log.id));
      if (remainingLogs.length > 0) {
        expect(remainingLogs[0]!.planWorkoutId).toBeNull();
      }
    },
    15_000,
  );

  it('activates on injury/illness skips and serializes concurrent activations to one active lock', async () => {
    const current = fixture!;
    const first = current.workouts[0]!;
    const second = current.workouts[1]!;
    const skipped = await WorkoutLogService.create(current.user.id, {
      outcome: 'skipped',
      planWorkoutId: first.id,
      date: getScheduledDate(current.plan, 1, first.dayIndex),
      durationMinutes: 0,
      skipReason: 'illness',
      painFlag: false,
      illnessFlag: true,
    });
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toMatchObject({
      reasonCode: 'illness',
      sourceLogId: skipped.id,
    });

    await SafetyLockService.clear(
      current.plan.id,
      (await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id))!.id,
      current.user.id,
    );
    await WorkoutLogService.delete(skipped.id, current.user.id);
    await Promise.all([
      WorkoutLogService.create(current.user.id, completedInput(first, current.plan, { painFlag: true })),
      WorkoutLogService.create(current.user.id, completedInput(second, current.plan, { illnessFlag: true })),
    ]);
    const locks = await db.select().from(planSafetyLocks).where(and(
      eq(planSafetyLocks.planId, current.plan.id),
      eq(planSafetyLocks.status, 'active'),
    ));
    expect(locks).toHaveLength(1);
  });

  it('serializes concurrent clears so only one succeeds', async () => {
    const current = fixture!;
    const log = await WorkoutLogService.create(
      current.user.id,
      completedInput(current.workouts[0]!, current.plan, { painFlag: true }),
    );
    const lock = (await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id))!;
    const results = await Promise.allSettled([
      SafetyLockService.clear(current.plan.id, lock.id, current.user.id),
      SafetyLockService.clear(current.plan.id, lock.id, current.user.id),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(await SafetyLockService.getActiveForPlan(current.plan.id, current.user.id)).toBeNull();
  });

  it('locks down plan sync/deletions, sanitizes pushes, and rejects foreign ids', async () => {
    const current = fixture!;
    await expectAppError(SyncService.push({
      plans: { created: [{ id: randomUUID() }], updated: [], deleted: [] },
    }, current.user.id), 403, 'PLAN_SYNC_READ_ONLY');
    // WatermelonDB contract: deleting an id that does not exist is ignored.
    await expect(SyncService.push({
      workout_logs: { created: [], updated: [], deleted: [randomUUID()] },
    }, current.user.id)).resolves.toBeUndefined();

    const workout = current.workouts[0]!;
    const id = randomUUID();
    const result = await SyncService.sync(null, {
      workout_logs: {
        created: [{
          ...completedInput(workout, current.plan, { distanceKm: '2.50' }),
          id,
          userId: current.otherUser.id,
          createdAt: '2000-01-01T00:00:00.000Z',
          updatedAt: '2000-01-02T00:00:00.000Z',
          outcomeVersion: 0,
        }],
        updated: [],
        deleted: [],
      },
    }, current.user.id);
    const pulled = result.changes.workout_logs.created.find((record) => record.id === id);
    expect(pulled).toMatchObject({
      userId: current.user.id,
      outcomeVersion: 1,
      distanceKm: '2.50',
    });
    expect(pulled!.createdAt).not.toBe('2000-01-01T00:00:00.000Z');

    await expectAppError(SyncService.push({
      workout_logs: { created: [], updated: [{ id, notes: 'stolen' }], deleted: [] },
    }, current.otherUser.id), 400, 'WORKOUT_LOG_ID_NOT_OWNED');
    await expectAppError(SyncService.push({
      workout_logs: { created: [{ id, date: '2026-01-07', distanceKm: 1, durationMinutes: 10 }], updated: [], deleted: [] },
    }, current.otherUser.id), 400, 'WORKOUT_LOG_ID_NOT_OWNED');
  });

  it('rolls back the entire sync batch when a later record fails ownership', async () => {
    const current = fixture!;
    const firstId = randomUUID();
    await expectAppError(SyncService.push({
      workout_logs: {
        created: [
          { id: firstId, date: '2026-01-07', distanceKm: 3, durationMinutes: 25 },
          completedInput(current.foreign.workouts[0]!, current.foreign.plan, { id: randomUUID() }),
        ],
        updated: [],
        deleted: [],
      },
    }, current.user.id), 400, 'PLAN_WORKOUT_NOT_FOUND');
    const [rolledBack] = await db.select({ id: workoutLogs.id }).from(workoutLogs).where(eq(workoutLogs.id, firstId));
    expect(rolledBack).toBeUndefined();
  });

  it('excludes skipped, null-distance, and legacy zero-distance logs from every dashboard metric', async () => {
    const current = fixture!;
    const today = new Date().toISOString().slice(0, 10);
    const common = {
      userId: current.user.id,
      date: today,
      durationMinutes: 30,
      outcomeVersion: 1,
      outcome: 'completed',
      perceivedEffort: 4,
      soreness: 1,
      painFlag: false,
      illnessFlag: false,
      extraWalkBreaks: 0,
      actualWorkoutType: 'run_walk',
    };
    const [eligible] = await db.insert(workoutLogs).values({
      ...common,
      planWorkoutId: current.workouts[0]!.id,
      distanceKm: '5.20',
    }).returning();
    const [skipped] = await db.insert(workoutLogs).values({
      ...common,
      planWorkoutId: current.workouts[1]!.id,
      distanceKm: null,
      durationMinutes: 0,
      outcome: 'skipped',
      skipReason: 'schedule',
      perceivedEffort: null,
      soreness: null,
      extraWalkBreaks: null,
      actualWorkoutType: null,
    }).returning();
    const [nullDistance] = await db.insert(workoutLogs).values({
      ...common,
      planWorkoutId: current.workouts[2]!.id,
      distanceKm: null,
      durationMinutes: 20,
    }).returning();
    const [legacy] = await db.insert(workoutLogs).values({
      userId: current.user.id,
      date: today,
      distanceKm: '3.00',
      durationMinutes: 25,
      outcomeVersion: 0,
    }).returning();
    const [legacyZero] = await db.insert(workoutLogs).values({
      userId: current.user.id,
      date: today,
      distanceKm: '0.00',
      durationMinutes: 0,
      outcomeVersion: 0,
    }).returning();

    const monthly = await DashboardService.getMonthlyMileage(current.user.id);
    expect(monthly).toHaveLength(1);
    expect(Number(monthly[0]!.totalDistance)).toBeCloseTo(8.2);
    expect(Number(monthly[0]!.runCount)).toBe(2);
    expect(Number((await DashboardService.getPaceTrend(current.user.id))[0]!.runCount)).toBe(2);
    expect(Number(await DashboardService.getWeeklyTotal(current.user.id))).toBeCloseTo(8.2);
    expect(await DashboardService.getRunningStreak(current.user.id)).toBe(1);

    const recent = await DashboardService.getRecentActivity(current.user.id);
    expect(recent.map((record) => record.id).sort()).toEqual([eligible!.id, legacy!.id].sort());
    expect(recent.map((record) => record.id)).not.toContain(skipped!.id);
    expect(recent.map((record) => record.id)).not.toContain(nullDistance!.id);
    expect(recent.map((record) => record.id)).not.toContain(legacyZero!.id);
    const records = await DashboardService.getPersonalRecords(current.user.id);
    expect(records).toHaveLength(1);
    expect(records[0]!.distanceKm).toBe('5.20');
  });

  it('uses startDate for supported weekly views and returns prescription, outcomes, identity, and lock', async () => {
    const current = fixture!;
    const workout = current.workouts[0]!;
    const date = getScheduledDate(current.plan, 1, workout.dayIndex);
    const log = await WorkoutLogService.create(current.user.id, completedInput(workout, current.plan));
    await WorkoutLogService.update(log.id, current.user.id, { painFlag: true });

    const weekly = await WorkoutLogService.getWeeklyView(current.user.id, date);
    expect(weekly.weekNumber).toBe(1);
    expect(weekly.activePlan).toMatchObject({
      id: current.plan.id,
      startDate: '2026-01-04',
      generatorVersion: 'beginner-5k-v1',
      scheduleVersion: 1,
    });
    expect(weekly.activeSafetyLock).toMatchObject({ status: 'active', sourceLogId: log.id });
    const day = weekly.days.find((entry) => entry.dayIndex === workout.dayIndex)!;
    expect(day).toMatchObject({
      status: 'logged',
      outcome: 'completed',
      plannedDuration: 30,
      scheduledDate: date,
      checkIn: { painFlag: true, soreness: 2, actualWorkoutType: 'run_walk' },
    });
    expect(day.prescription).toMatchObject({ stageIndex: 0, generatorVersion: 'beginner-5k-v1' });
    expect(day).not.toHaveProperty('isCompleted');
    const staleDay = weekly.days.find((entry) => entry.dayIndex === current.workouts[1]!.dayIndex)!;
    expect(staleDay.status).toBe('planned');
    expect(staleDay).not.toHaveProperty('isCompleted');
  });

  it('retains createdAt week semantics for legacy plans', async () => {
    const current = fixture!;
    await db.update(plans).set({ status: 'archived' }).where(eq(plans.id, current.plan.id));
    const legacy = await createPlan(current.user.id, {
      startDate: '2025-01-05',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      legacy: true,
    });
    const weekly = await WorkoutLogService.getWeeklyView(current.user.id, '2026-01-04');
    expect(weekly.weekNumber).toBe(1);
    expect(weekly.activePlan).toMatchObject({ id: legacy.plan.id, generatorVersion: 'legacy' });
    expect(weekly.days[0]!.scheduledDate).toBeNull();
  });
});
