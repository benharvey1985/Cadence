import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanService } from '../services/plan.service';

const { mockTransaction } = vi.hoisted(() => ({
  mockTransaction: vi.fn(),
}));

vi.mock('../db', () => ({
  db: { transaction: mockTransaction },
}));

function setupDeleteTransaction(options: {
  ownedPlan?: { id: string } | null;
  v1Log?: { id: string };
  deleteError?: unknown;
  lockError?: unknown;
  deletedPlan?: { id: string };
} = {}) {
  const selectQueue: unknown[] = [
    options.ownedPlan === undefined ? { id: 'plan-1' } : options.ownedPlan,
    options.v1Log,
    [], // plan weeks
    [], // plan workouts (skipped when there are no weeks)
  ];
  const selectBuilders: Array<{ forUpdate: ReturnType<typeof vi.fn> }> = [];
  const tx = {
    execute: vi.fn(async () => []),
    select: vi.fn(() => {
      const result = selectQueue.shift();
      const forUpdate = vi.fn(async () => {
        if (options.lockError) throw options.lockError;
        return [result];
      });
      const builder = {
        from: () => builder,
        innerJoin: () => builder,
        where: () => builder,
        limit: async () => [result],
        for: forUpdate,
        then: (resolve: (rows: unknown[]) => unknown) => resolve(Array.isArray(result) ? result : [result]),
      };
      selectBuilders.push({ forUpdate });
      return builder;
    }),
    insert: vi.fn(() => ({
      values: () => ({ onConflictDoUpdate: async () => undefined }),
    })),
    delete: vi.fn(() => ({
      where: () => ({
        returning: async () => {
          if (options.deleteError) throw options.deleteError;
          return options.deletedPlan ? [options.deletedPlan] : [];
        },
      }),
    })),
  };

  mockTransaction.mockImplementationOnce(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx));
  return { tx, selectBuilders };
}

beforeEach(() => {
  mockTransaction.mockReset();
});

describe('PlanService.delete V1 log protection', () => {
  it('returns 404 without deleting when the plan is missing or not owned', async () => {
    const { tx } = setupDeleteTransaction({ ownedPlan: null, deletedPlan: undefined });

    await expect(PlanService.delete('missing-plan', 'user-1'))
      .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('locks the plan and blocks deletion with actionable 409 when V1 logs exist', async () => {
    const { tx, selectBuilders } = setupDeleteTransaction({ v1Log: { id: 'v1-log' } });

    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAN_HAS_V1_LOGS',
      message: expect.stringContaining('Archive the plan'),
    });
    expect(selectBuilders[0]!.forUpdate).toHaveBeenCalledWith('update');
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('deletes a plan with no V1 logs', async () => {
    const { tx } = setupDeleteTransaction({ deletedPlan: { id: 'plan-1' } });

    await expect(PlanService.delete('plan-1', 'user-1')).resolves.toBeUndefined();
    expect(tx.execute).toHaveBeenCalledOnce();
    expect(tx.delete).toHaveBeenCalledOnce();
  });

  it.each(['23503', '23514'])('maps direct PostgreSQL %s deletion failures to 409', async (code) => {
    const { tx } = setupDeleteTransaction({
      deleteError: Object.assign(new Error('constraint failure'), { code }),
    });

    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAN_DELETE_CONSTRAINT',
      message: expect.stringContaining('resolve the conflicting records'),
    });
  });

  it.each(['40P01', '55P03'])('maps nested PostgreSQL %s lock failures to 409 PLAN_BUSY', async (code) => {
    const { tx } = setupDeleteTransaction({
      lockError: Object.assign(new Error('driver wrapper'), {
        cause: Object.assign(new Error('lock failure'), { code }),
      }),
    });

    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAN_BUSY',
      message: 'Plan is busy; retry the request',
    });
    expect(tx.execute).toHaveBeenCalledOnce();
    expect(tx.delete).not.toHaveBeenCalled();
  });

  it('maps a nested lock failure during deletion to 409 PLAN_BUSY', async () => {
    setupDeleteTransaction({
      deleteError: Object.assign(new Error('driver wrapper'), {
        cause: Object.assign(new Error('lock failure'), { code: '55P03' }),
      }),
    });

    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAN_BUSY',
    });
  });

  it('maps wrapped FK failures to 409 and preserves unrelated errors', async () => {
    const wrapped = setupDeleteTransaction({
      deleteError: Object.assign(new Error('driver wrapper'), { cause: Object.assign(new Error('fk'), { code: '23503' }) }),
    });
    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'PLAN_DELETE_CONSTRAINT',
    });

    const unrelated = Object.assign(new Error('connection lost'), { code: '08006' });
    const other = setupDeleteTransaction({ deleteError: unrelated });
    await expect(PlanService.delete('plan-1', 'user-1')).rejects.toBe(unrelated);
    expect(other.tx.delete).toHaveBeenCalledOnce();
  });
});
