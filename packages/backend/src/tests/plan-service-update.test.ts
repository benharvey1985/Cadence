import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanService } from '../services/plan.service';

const { mockUpdate } = vi.hoisted(() => ({
  mockUpdate: vi.fn(),
}));

vi.mock('../db', () => ({
  db: { update: mockUpdate },
}));

function setupUpdate(rows: unknown[] = [{ id: 'plan-1' }]) {
  const returning = vi.fn(async () => rows);
  const where = vi.fn(() => ({ returning }));
  const set = vi.fn(() => ({ where }));
  mockUpdate.mockReturnValueOnce({ set });
  return { set, where, returning };
}

beforeEach(() => {
  mockUpdate.mockReset();
});

describe('PlanService.update preview invalidation', () => {
  it.each([
    { input: { name: 'Renamed plan' }, expected: { name: 'Renamed plan' } },
    { input: { status: 'archived' as const }, expected: { status: 'archived' } },
    { input: { status: 'completed' as const }, expected: { status: 'completed' } },
  ])('advances updatedAt for $input', async ({ input, expected }) => {
    const { set } = setupUpdate();

    await PlanService.update('plan-1', 'user-1', input);

    expect(set).toHaveBeenCalledWith({
      ...expected,
      updatedAt: expect.any(Date),
    });
  });

  it('does not advance updatedAt for an empty update', async () => {
    const { set } = setupUpdate();

    await PlanService.update('plan-1', 'user-1', {});

    expect(set).toHaveBeenCalledWith({});
  });

  it('returns 404 without a row when the plan is missing or not owned', async () => {
    setupUpdate([]);

    await expect(PlanService.update('missing-plan', 'user-1', { name: 'Renamed' }))
      .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
  });
});
