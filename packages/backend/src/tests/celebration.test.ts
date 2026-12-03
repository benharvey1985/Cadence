import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const { mockSelect, mockInsert, mockUpdate, mockRunningStreak } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockInsert: vi.fn(),
  mockUpdate: vi.fn(),
  mockRunningStreak: vi.fn(),
}));

vi.mock('../db', () => ({
  db: {
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
  },
}));

vi.mock('../services/dashboard.service', () => ({
  DashboardService: {
    getRunningStreak: mockRunningStreak,
  },
}));

import { CelebrationService } from '../services/celebration.service';
import { AppError } from '../middleware/error.middleware';

function thenable(rows: unknown[]) {
  const promise = Promise.resolve(rows) as Promise<unknown[]> & {
    limit: () => Promise<unknown[]>;
  };
  promise.limit = vi.fn(async () => rows);
  return promise;
}

function selectChain(rows: unknown[]) {
  const orderBy = vi.fn(() => thenable(rows));
  const where = vi.fn(() => ({ orderBy }));
  const from = vi.fn(() => ({ where }));
  return { from, where, orderBy };
}

function queueSync(buckets: unknown[][], pending: unknown[] = []) {
  for (const rows of buckets) {
    mockSelect.mockImplementationOnce(() => selectChain(rows));
  }
  mockSelect.mockImplementationOnce(() => selectChain(pending));
}

function insertChain(inserted: unknown[], conflictCalls: unknown[]) {
  return {
    values: vi.fn((row: unknown) => {
      inserted.push(row);
      return {
        onConflictDoNothing: vi.fn((config: unknown) => {
          conflictCalls.push(config);
          return Promise.resolve([]);
        }),
      };
    }),
  };
}

function updateChain(rows: unknown[], captured: { where?: SQL } = {}) {
  const returning = vi.fn(async () => rows);
  const where = vi.fn((condition: SQL) => {
    captured.where = condition;
    return Object.assign(Promise.resolve(rows), { returning });
  });
  const set = vi.fn(() => ({ where }));
  return { set, where, returning };
}

const best5k = {
  id: 'log-best',
  distanceKm: '5.00',
  durationMinutes: 24.2,
  date: '2026-07-10',
};
const previous5k = {
  id: 'log-previous',
  distanceKm: '5.00',
  durationMinutes: 26,
  date: '2026-06-01',
};

describe('CelebrationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRunningStreak.mockResolvedValue(0);
  });

  describe('personal records', () => {
    it('does not celebrate a bucket with only one eligible log', async () => {
      const inserted: unknown[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      queueSync([[best5k], [best5k], [best5k], [best5k]]);

      const pending = await CelebrationService.syncCelebrations('user-1', '2026-07-11');

      expect(inserted).toHaveLength(0);
      expect(pending).toEqual([]);
    });

    it('does not celebrate when the fastest log is also the earliest', async () => {
      const inserted: unknown[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      // Fast first run, slower later run: the bucket's best beat nothing.
      queueSync([[best5k, { ...previous5k, id: 'log-slower-later', durationMinutes: 27, date: '2026-08-01' }], [], [], []]);

      await CelebrationService.syncCelebrations('user-1', '2026-08-02');

      expect(inserted).toHaveLength(0);
    });

    it('does not celebrate an equal-pace run on an earlier date', async () => {
      const inserted: unknown[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      const tiedEarlier = { ...previous5k, id: 'log-tied-earlier', distanceKm: '5.00', durationMinutes: 24.2, date: '2026-06-01' };
      queueSync([[best5k, tiedEarlier], [], [], []]);

      await CelebrationService.syncCelebrations('user-1', '2026-07-11');

      expect(inserted).toHaveLength(0);
    });

    it('inserts an improvement celebration keyed by the winning log', async () => {
      const inserted: any[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      queueSync([[best5k, previous5k], [], [], []]);

      await CelebrationService.syncCelebrations('user-1', '2026-07-11');

      expect(inserted).toHaveLength(1);
      expect(inserted[0]).toMatchObject({
        userId: 'user-1',
        kind: 'personal_record',
        milestoneKey: 'pr:5k:log-best',
        achievedOn: '2026-07-10',
        title: 'New 5K personal record',
        detail: '24:12 · 4:50/km',
        metadata: { bucket: 5, logId: 'log-best', distanceKm: 5, durationMinutes: 24.2 },
      });
      expect(conflicts[0]).toMatchObject({
        target: [
          expect.anything(),
          expect.anything(),
          expect.anything(),
        ],
      });
    });

    it('attempts the same stable key on a repeat sync (no duplicate rows)', async () => {
      const inserted: any[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      queueSync([[best5k, previous5k], [], [], []]);
      queueSync([[best5k, previous5k], [], [], []]);

      await CelebrationService.syncCelebrations('user-1', '2026-07-11');
      await CelebrationService.syncCelebrations('user-1', '2026-07-11');

      expect(inserted.map((row) => row.milestoneKey)).toEqual([
        'pr:5k:log-best',
        'pr:5k:log-best',
      ]);
      // onConflictDoNothing on the unique key is the exactly-once arbiter.
      expect(conflicts).toHaveLength(2);
    });
  });

  describe('streaks', () => {
    it('inserts each crossed threshold once with UI-SPEC copy', async () => {
      const inserted: any[] = [];
      const conflicts: unknown[] = [];
      mockInsert.mockImplementation(() => insertChain(inserted, conflicts));
      mockRunningStreak.mockResolvedValue(7);
      queueSync([[best5k], [best5k], [best5k], [best5k]]);

      await CelebrationService.syncCelebrations('user-1', '2026-07-11');

      expect(mockRunningStreak).toHaveBeenCalledWith('user-1', 400);
      expect(inserted.map((row) => row.milestoneKey)).toEqual(['streak:3', 'streak:7']);
      expect(inserted[1]).toMatchObject({
        kind: 'streak',
        achievedOn: '2026-07-11',
        title: '7-day running streak',
        detail: 'Seven days in a row. Keep it going.',
        metadata: { streakDays: 7, threshold: 7 },
      });
      expect(inserted[0].detail).toBe('Keep it going.');
    });
  });

  describe('markSeen', () => {
    it('marks only the owner’s unseen celebration', async () => {
      const captured: { where?: SQL } = {};
      mockUpdate.mockReturnValueOnce(updateChain([{ id: 'celebration-1', seenAt: new Date() }], captured));

      const result = await CelebrationService.markSeen('user-1', 'celebration-1');

      expect(result.id).toBe('celebration-1');
      const query = new PgDialect().sqlToQuery(captured.where as SQL);
      expect(query.sql).toMatch(/user_id/i);
      expect(query.params).toContain('user-1');
      expect(query.params).toContain('celebration-1');
      expect(query.sql).toMatch(/seen_at.*is null/i);
    });

    it('rejects a foreign or missing celebration with 404', async () => {
      mockUpdate.mockImplementation(() => updateChain([]));

      const error = await CelebrationService.markSeen('user-2', 'celebration-1').catch((err) => err);

      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        statusCode: 404,
        code: 'CELEBRATION_NOT_FOUND',
      });
    });
  });
});
