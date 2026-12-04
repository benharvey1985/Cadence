import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanService } from '../services/plan.service';

const { mockUpdate, mockFindFirst, mockSelect, mockInsert } = vi.hoisted(() => ({
  mockUpdate: vi.fn(),
  mockFindFirst: vi.fn(),
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
}));

function thenable(result: unknown) {
  const promise = Promise.resolve(result) as Promise<unknown> & {
    limit: () => Promise<unknown>;
    orderBy: () => Promise<unknown>;
  };
  promise.limit = vi.fn(async () => result);
  promise.orderBy = vi.fn(() => thenable(result));
  return promise;
}

function selectChain(result: unknown) {
  const where = vi.fn(() => thenable(result));
  const from = vi.fn(() => ({
    where,
    orderBy: vi.fn(() => thenable(result)),
  }));
  return { from, where };
}

function insertChain(result: unknown = []) {
  const values = vi.fn(() => {
    const promise = Promise.resolve(result) as Promise<unknown> & {
      returning: () => Promise<unknown>;
    };
    promise.returning = vi.fn(async () => result);
    return promise;
  });
  return { values };
}

vi.mock('../db', () => ({
  db: {
    update: mockUpdate,
    select: mockSelect,
    insert: mockInsert,
    transaction: vi.fn(async (callback: (tx: unknown) => unknown) =>
      callback({
        update: mockUpdate,
        select: mockSelect,
        insert: mockInsert,
      })),
    query: {
      plans: { findFirst: mockFindFirst },
    },
  },
}));

function setupUpdate(rows: unknown[] = [{ id: 'plan-1', scheduleVersion: 1 }]) {
  const returning = vi.fn(async () => rows);
  const where = vi.fn(() => ({ returning }));
  const set = vi.fn(() => ({ where }));
  mockUpdate.mockReturnValueOnce({ set });
  mockFindFirst.mockResolvedValue(rows[0] ?? null);
  return { set, where, returning };
}

beforeEach(() => {
  mockUpdate.mockReset();
  mockFindFirst.mockReset();
  mockSelect.mockReset();
  mockInsert.mockReset();
  mockFindFirst.mockResolvedValue(null);
  mockInsert.mockImplementation(() => insertChain());
});

describe('PlanService.update preview invalidation', () => {
  it.each([
    { input: { name: 'Renamed plan' }, expected: { name: 'Renamed plan' } },
    { input: { status: 'archived' as const }, expected: { status: 'archived' } },
    { input: { status: 'completed' as const }, expected: { status: 'completed' } },
    { input: { status: 'paused' as const }, expected: { status: 'paused' } },
  ])('advances updatedAt for $input', async ({ input, expected }) => {
    const { set } = setupUpdate();

    await PlanService.update('plan-1', 'user-1', input);

    expect(set).toHaveBeenCalledWith({
      ...expected,
      updatedAt: expect.any(Date),
    });
  });

  it('does not bump scheduleVersion for a rename-only update', async () => {
    const row = {
      id: 'plan-1',
      scheduleVersion: 3,
      raceDate: '2026-01-11',
      startDate: '2026-01-04',
      daysPerWeek: 3,
      durationWeeks: 8,
      preferredLongRunDay: 6,
    };
    const { set } = setupUpdate([row]);

    await PlanService.update('plan-1', 'user-1', { name: 'Renamed' });

    expect(set).toHaveBeenCalledWith({
      name: 'Renamed',
      updatedAt: expect.any(Date),
    });
  });

  it('bumps scheduleVersion when a schedule-relevant field changes', async () => {
    const row = {
      id: 'plan-1',
      templateId: 'template-1',
      scheduleVersion: 3,
      raceDate: '2026-01-11',
      startDate: '2026-01-04',
      daysPerWeek: 3,
      durationWeeks: 8,
      preferredLongRunDay: 6,
    };
    const { set } = setupUpdate([row]);

    // regenerateFutureSchedule: plan row, then no future weeks; template config,
    // then generateLegacyScheduleFrom: no future weeks (current week is past)
    mockSelect
      .mockReturnValueOnce(selectChain([row]))
      .mockReturnValueOnce(selectChain([]))
      .mockReturnValueOnce(selectChain([{
        config: {
          phases: {
            base: { percentage: 0.4, weeklyMileageIncrease: 0.1 },
            build: { percentage: 0.3, weeklyMileageIncrease: 0.1 },
            peak: { percentage: 0.2, weeklyMileageIncrease: 0.1 },
            taper: { percentage: 0.1, weeklyMileageDecrease: 0.2 },
          },
          intensityZones: {},
        },
      }]))
      .mockReturnValueOnce(selectChain([]));

    await PlanService.update('plan-1', 'user-1', { durationWeeks: 10 });

    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ durationWeeks: 10, scheduleVersion: 4 }),
    );
  });

  it('duplicates a plan as a new active copy for the next cycle', async () => {
    const source = {
      id: 'plan-1',
      userId: 'user-1',
      templateId: 'template-1',
      name: 'Base',
      raceDate: '2026-01-11',
      startDate: '2026-01-04',
      daysPerWeek: 3,
      durationWeeks: 8,
      experienceLevel: 'beginner',
      preferredLongRunDay: 6,
      targetRacePace: null,
      generatorVersion: 'beginner-v1',
      rulesSnapshot: { initialStage: 0, stages: [] },
      currentStage: 2,
      timeZone: 'UTC',
    };
    const newPlan = { id: 'plan-2', name: 'Base (Copy)', status: 'active' };

    mockSelect
      .mockReturnValueOnce(selectChain([source]))
      .mockReturnValueOnce(selectChain([]))
      .mockReturnValueOnce(selectChain([]))
      .mockReturnValueOnce(selectChain([]));
    mockInsert.mockReturnValueOnce(insertChain([newPlan]));

    const id = await PlanService.duplicate('plan-1', 'user-1');

    expect(id).toBe('plan-2');
    const values = mockInsert.mock.results[0]!.value.values;
    const payload = values.mock.calls[0]![0];
    expect(payload).toMatchObject({
      status: 'active',
      scheduleVersion: 1,
      durationWeeks: 8,
    });
    expect(payload.startDate).not.toBe(source.startDate);
    expect(payload.raceDate).not.toBe(source.raceDate);
  });

  it('does not advance updatedAt for an empty update', async () => {
    const { set } = setupUpdate();

    await PlanService.update('plan-1', 'user-1', {});

    expect(set).not.toHaveBeenCalled();
  });

  it('returns 404 without a row when the plan is missing or not owned', async () => {
    setupUpdate([]);

    await expect(PlanService.update('missing-plan', 'user-1', { name: 'Renamed' }))
      .rejects.toMatchObject({ statusCode: 404, code: 'PLAN_NOT_FOUND' });
  });
});
