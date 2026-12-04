import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanService } from '../services/plan.service';
import { plans } from '../db/schema/plans';
import { planWeeks } from '../db/schema/plan-weeks';
import { planWorkouts } from '../db/schema/plan-workouts';
import { workoutLogs } from '../db/schema/workout-logs';
import { planRevisions } from '../db/schema/plan-revisions';
import { planSafetyLocks } from '../db/schema/plan-safety-locks';

const { mockTransaction } = vi.hoisted(() => ({
  mockTransaction: vi.fn(),
}));

vi.mock('../db', () => ({
  db: { transaction: mockTransaction },
}));

const source = {
  id: 'source-plan',
  userId: 'user-1',
  templateId: 'template-1',
  name: 'Marathon Build',
  raceDate: '2026-04-01',
  startDate: '2026-01-04',
  daysPerWeek: 4,
  durationWeeks: 12,
  experienceLevel: 'intermediate',
  preferredLongRunDay: 6,
  targetRacePace: '5:00/km',
  targetRaceTimeSeconds: 12600,
  status: 'active',
  scheduleVersion: 7,
  generatorVersion: 'intermediate-v1',
  rulesSnapshot: { tier: 'intermediate' },
  currentStage: null,
  timeZone: 'UTC',
  sharedFromPlanId: null,
  sharedFromUserId: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const sourceWeeks = [{
  id: 'week-1',
  planId: source.id,
  weekNumber: 1,
  phase: 'base',
  totalMileage: '20.00',
  isRecoveryWeek: false,
  isAdjusted: true,
  adjustmentMetadata: { reason: 'travel' },
}];

const sourceWorkouts = [{
  id: 'workout-1',
  planWeekId: 'week-1',
  dayIndex: 0,
  workoutType: 'easy_run',
  description: '6.0K easy run',
  distanceKm: '6.00',
  durationMinutes: null,
  plannedDurationMinutes: null,
  paceTarget: null,
  prescription: null,
  isCompleted: true,
}];

type InsertCall = {
  table: unknown;
  values: Record<string, unknown>;
  conflict?: { target?: unknown; where?: unknown };
};

/** Structural search that tolerates the circular table<->column references in Drizzle SQL. */
function sqlContains(value: unknown, needle: string, seen = new WeakSet<object>()): boolean {
  if (typeof value === 'string') return value.includes(needle);
  if (typeof value !== 'object' || value === null) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  return Object.values(value as Record<string, unknown>).some((entry) => sqlContains(entry, needle, seen));
}

function setupShareTransaction(options: {
  source?: typeof source | null;
  recipient?: Array<{ id: string }> | null;
  existingCopy?: { id: string } | null;
  weeks?: typeof sourceWeeks;
  workouts?: typeof sourceWorkouts;
  insertError?: unknown;
  planInsertResult?: 'inserted' | 'conflict';
  winner?: { id: string } | null;
} = {}) {
  const inserts: InsertCall[] = [];
  const updates: Array<{ table: unknown }> = [];
  const whereCalls: unknown[][] = [];
  const selectQueue: unknown[][] = [
    options.source === undefined ? [source] : options.source === null ? [] : [options.source],
    options.recipient === undefined ? [{ id: 'recipient-1' }] : options.recipient ?? [],
    options.existingCopy ? [options.existingCopy] : [],
  ];
  if (options.planInsertResult === 'conflict') {
    // The lost-race re-read: one extra select before the week/workout reads.
    selectQueue.push(options.winner ? [options.winner] : []);
  }
  selectQueue.push(options.weeks ?? sourceWeeks, options.workouts ?? sourceWorkouts);
  let weekCounter = 0;

  const builderFor = (result: unknown[]) => {
    const promise = Promise.resolve(result);
    const builder = {
      from: () => builder,
      where: (...args: unknown[]) => {
        whereCalls.push(args);
        return builder;
      },
      orderBy: () => builder,
      limit: () => builder,
      then: (onFulfilled?: (value: unknown[]) => unknown, onRejected?: (reason: unknown) => unknown) =>
        promise.then(onFulfilled, onRejected),
    };
    return builder;
  };

  const tx = {
    select: vi.fn(() => builderFor(selectQueue.shift() ?? [])),
    update: vi.fn((table: unknown) => {
      updates.push({ table });
      const updateBuilder = {
        set: () => updateBuilder,
        where: () => updateBuilder,
        then: (onFulfilled?: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve([]).then(onFulfilled, onRejected),
      };
      return updateBuilder;
    }),
    insert: vi.fn((table: unknown) => ({
      values: (values: Record<string, unknown>) => {
        const call: InsertCall = { table, values };
        inserts.push(call);
        if (options.insertError && table === plans) throw options.insertError;
        let inserted: Record<string, unknown> = values;
        if (table === plans) {
          inserted = { id: 'new-plan-id', ...values };
        } else if (table === planWeeks) {
          weekCounter += 1;
          inserted = { id: `new-week-${weekCounter}`, ...values };
        }
        const rows = table === plans && options.planInsertResult === 'conflict' ? [] : [inserted];
        const result = {
          returning: async () => rows,
          then: (onFulfilled?: (value: unknown[]) => unknown, onRejected?: (reason: unknown) => unknown) =>
            Promise.resolve(rows).then(onFulfilled, onRejected),
        };
        return {
          ...result,
          onConflictDoNothing: (config: InsertCall['conflict']) => {
            call.conflict = config;
            return result;
          },
        };
      },
    })),
  };

  mockTransaction.mockImplementationOnce(
    async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx),
  );
  return { tx, inserts, updates, whereCalls };
}

beforeEach(() => {
  mockTransaction.mockReset();
});

describe('PlanService.share', () => {
  it('returns 404 PLAN_NOT_FOUND and writes nothing for a missing or foreign plan', async () => {
    const { inserts, updates } = setupShareTransaction({ source: null });

    await expect(PlanService.share('missing-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(0);
  });

  it.each(['unknown@example.com', 'disabled@example.com'])(
    'returns 404 RECIPIENT_NOT_FOUND for %s without creating a plan',
    async (email) => {
      const { inserts } = setupShareTransaction({ recipient: null });

      await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: email }))
        .rejects.toMatchObject({ statusCode: 404, code: 'RECIPIENT_NOT_FOUND' });
      expect(inserts).toHaveLength(0);
    },
  );

  it('returns 400 CANNOT_SHARE_WITH_SELF when the recipient is the owner', async () => {
    const { inserts } = setupShareTransaction({ recipient: [{ id: 'user-1' }] });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'me@example.com' }))
      .rejects.toMatchObject({ statusCode: 400, code: 'CANNOT_SHARE_WITH_SELF' });
    expect(inserts).toHaveLength(0);
  });

  it('rejects an ambiguous case-insensitive recipient match with 409', async () => {
    const { inserts } = setupShareTransaction({
      recipient: [{ id: 'recipient-1' }, { id: 'recipient-2' }],
    });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'Friend@Example.com' }))
      .rejects.toMatchObject({
        statusCode: 409,
        code: 'RECIPIENT_AMBIGUOUS',
        message: 'Multiple accounts match this email address',
      });
    expect(inserts).toHaveLength(0);
  });

  it('returns the existing paused copy on a repeat share without inserting', async () => {
    const { inserts } = setupShareTransaction({ existingCopy: { id: 'existing-copy' } });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .resolves.toBe('existing-copy');
    expect(inserts).toHaveLength(0);
  });

  it('creates an independent paused copy for the recipient with provenance and reset progress', async () => {
    const { inserts, updates } = setupShareTransaction();

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .resolves.toBe('new-plan-id');

    const planInsert = inserts.find((call) => call.table === plans);
    expect(planInsert?.values).toMatchObject({
      userId: 'recipient-1',
      templateId: 'template-1',
      name: 'Marathon Build',
      raceDate: '2026-04-01',
      startDate: '2026-01-08',
      status: 'paused',
      scheduleVersion: 1,
      daysPerWeek: 4,
      durationWeeks: 12,
      targetRacePace: '5:00/km',
      targetRaceTimeSeconds: 12600,
      sharedFromPlanId: 'source-plan',
      sharedFromUserId: 'user-1',
    });

    const weekInsert = inserts.find((call) => call.table === planWeeks);
    expect(weekInsert?.values).toMatchObject({
      planId: 'new-plan-id',
      weekNumber: 1,
      phase: 'base',
      totalMileage: '20.00',
    });
    expect(weekInsert?.values).not.toHaveProperty('isAdjusted');
    expect(weekInsert?.values).not.toHaveProperty('adjustmentMetadata');

    const workoutInsert = inserts.find((call) => call.table === planWorkouts);
    expect(workoutInsert?.values).toMatchObject({
      planWeekId: 'new-week-1',
      dayIndex: 0,
      workoutType: 'easy_run',
    });
    expect(workoutInsert?.values).not.toHaveProperty('isCompleted');
    expect(workoutInsert?.values).not.toHaveProperty('id');

    // Source immutability: nothing updates the source plan or its children.
    expect(updates).toHaveLength(0);
    expect(inserts.some((call) => call.table === workoutLogs)).toBe(false);
    expect(inserts.some((call) => call.table === planRevisions)).toBe(false);
    expect(inserts.some((call) => call.table === planSafetyLocks)).toBe(false);
  });

  it('maps a vanished template FK failure to 409 TEMPLATE_UNAVAILABLE', async () => {
    setupShareTransaction({ insertError: Object.assign(new Error('fk'), { code: '23503' }) });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .rejects.toMatchObject({ statusCode: 409, code: 'TEMPLATE_UNAVAILABLE' });
  });

  it('inserts with the partial unique index as the conflict target', async () => {
    const { inserts } = setupShareTransaction();

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .resolves.toBe('new-plan-id');

    const planInsert = inserts.find((call) => call.table === plans);
    expect(planInsert?.conflict?.target).toEqual([plans.userId, plans.sharedFromPlanId]);
    // The predicate is what lets Postgres infer the partial index (T-14-10).
    expect(sqlContains(planInsert?.conflict?.where, 'shared_from_plan_id')).toBe(true);
    expect(sqlContains(planInsert?.conflict?.where, 'IS NOT NULL')).toBe(true);
  });

  it('returns the winner copy when the conflict-aware insert writes nothing', async () => {
    const { inserts } = setupShareTransaction({
      planInsertResult: 'conflict',
      winner: { id: 'winner-copy' },
    });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .resolves.toBe('winner-copy');
    expect(inserts.filter((call) => call.table === planWeeks)).toHaveLength(0);
  });

  it('throws 409 SHARE_CONFLICT when the insert conflicts and the winner is not visible', async () => {
    const { inserts } = setupShareTransaction({ planInsertResult: 'conflict', winner: null });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .rejects.toMatchObject({ statusCode: 409, code: 'SHARE_CONFLICT' });
    expect(inserts.filter((call) => call.table === planWeeks)).toHaveLength(0);
  });

  it('returns a resumed copy from the fast path without filtering on paused status', async () => {
    const { inserts, whereCalls } = setupShareTransaction({ existingCopy: { id: 'resumed-copy' } });

    await expect(PlanService.share('source-plan', 'user-1', { recipientEmail: 'friend@example.com' }))
      .resolves.toBe('resumed-copy');
    expect(inserts).toHaveLength(0);
    expect(whereCalls.some((args) => sqlContains(args, 'paused'))).toBe(false);
  });
});
