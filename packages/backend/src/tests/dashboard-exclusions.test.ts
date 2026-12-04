import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const { mockSelect, mockExecute, mockWhere } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockExecute: vi.fn(),
  mockWhere: vi.fn(),
}));

vi.mock('../db', () => ({
  db: {
    select: mockSelect,
    execute: mockExecute,
  },
}));

import { DashboardService } from '../services/dashboard.service';

function queryBuilder() {
  const builder: Record<string, any> = {};
  for (const method of ['from', 'where', 'groupBy', 'orderBy', 'limit']) {
    builder[method] = vi.fn((condition?: unknown) => {
      if (method === 'where') mockWhere(condition);
      return builder;
    });
  }
  builder.then = (resolve: (value: unknown[]) => unknown) => Promise.resolve([]).then(resolve);
  return builder;
}

function expectEligibleActivity(condition: SQL) {
  const query = new PgDialect().sqlToQuery(condition);
  expect(query.sql).toMatch(/outcome.*is null/i);
  expect(query.sql).toMatch(/outcome.*<>/i);
  expect(query.params).toContain('skipped');
  expect(query.sql).toMatch(/distance_km.*>/i);
  expect(query.params).toContain('0');
}

describe('dashboard eligibility filters', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSelect.mockImplementation(() => queryBuilder());
    mockExecute.mockResolvedValue({ rows: [] });
  });

  it.each([
    ['monthly mileage', () => DashboardService.getMonthlyMileage('user-1')],
    ['pace trend', () => DashboardService.getPaceTrend('user-1')],
    ['recent activity', () => DashboardService.getRecentActivity('user-1')],
    ['weekly total', () => DashboardService.getWeeklyTotal('user-1')],
    ['personal records', () => DashboardService.getPersonalRecords('user-1')],
  ])('excludes skipped, null-distance, and zero-distance logs from %s', async (_name, run) => {
    await run();
    expect(mockWhere).toHaveBeenCalled();
    for (const [condition] of mockWhere.mock.calls) {
      expectEligibleActivity(condition as SQL);
    }
  });

  it('excludes skipped, null-distance, and zero-distance dates from streak islands', async () => {
    await DashboardService.getRunningStreak('user-1');
    const query = new PgDialect().sqlToQuery(mockExecute.mock.calls[0]![0] as SQL);
    expect(query.sql).toMatch(/outcome.*is null/i);
    expect(query.sql).toMatch(/outcome.*<>/i);
    expect(query.params).toContain('skipped');
    expect(query.sql).toMatch(/distance_km.*>/i);
    expect(query.params).toContain('0');
  });
});
