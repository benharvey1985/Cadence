import { describe, expect, it } from 'vitest';
import {
  SYNC_CURSOR_OVERLAP_MS,
  assemblePull,
  buildDeletedIds,
  resolveCursor,
  splitChanges,
  type SyncRow,
} from '../services/sync.service';

const CURSOR = new Date('2026-01-01T12:00:00.000Z');

function row(id: string, createdAt: Date): SyncRow {
  return { id, createdAt, updatedAt: createdAt };
}

function before(ms: number): Date {
  return new Date(CURSOR.getTime() - ms);
}

function after(ms: number): Date {
  return new Date(CURSOR.getTime() + ms);
}

function emptyRows(): Record<'workout_logs' | 'plans' | 'plan_weeks' | 'plan_workouts', SyncRow[]> {
  return { workout_logs: [], plans: [], plan_weeks: [], plan_workouts: [] };
}

describe('resolveCursor', () => {
  it('subtracts exactly the 10 s overlap by default', () => {
    expect(SYNC_CURSOR_OVERLAP_MS).toBe(10_000);
    expect(resolveCursor(CURSOR).toISOString()).toBe('2026-01-01T11:59:50.000Z');
    expect(resolveCursor(CURSOR, 2500).toISOString()).toBe('2026-01-01T11:59:57.500Z');
  });

  it('is monotonic for increasing database clocks', () => {
    const earlier = resolveCursor(before(5000));
    const later = resolveCursor(after(5000));
    expect(later.getTime()).toBeGreaterThan(earlier.getTime());
  });
});

describe('splitChanges', () => {
  const equal = row('equal', CURSOR);
  const older = row('older', before(1000));
  const newer = row('newer', after(1000));

  it('sends every row to created on a first pull', () => {
    const split = splitChanges([older, equal, newer], null);
    expect(split.created.map((entry) => entry.id)).toEqual(['older', 'equal', 'newer']);
    expect(split.updated).toEqual([]);
  });

  it('classifies on created_at against the cursor, with ties as updated', () => {
    const split = splitChanges([older, equal, newer], CURSOR);
    expect(split.created.map((entry) => entry.id)).toEqual(['newer']);
    expect(split.updated.map((entry) => entry.id)).toEqual(['older', 'equal']);
  });
});

describe('buildDeletedIds', () => {
  it('returns four arrays even when nothing was tombstoned', () => {
    expect(buildDeletedIds([], new Set())).toEqual({
      workout_logs: [],
      plans: [],
      plan_weeks: [],
      plan_workouts: [],
    });
  });

  it('groups ids under the correct table', () => {
    const deleted = buildDeletedIds([
      { tableName: 'workout_logs', recordId: 'log-1' },
      { tableName: 'plans', recordId: 'plan-1' },
      { tableName: 'plan_weeks', recordId: 'week-1' },
      { tableName: 'plan_workouts', recordId: 'workout-1' },
    ], new Set());

    expect(deleted.workout_logs).toEqual(['log-1']);
    expect(deleted.plans).toEqual(['plan-1']);
    expect(deleted.plan_weeks).toEqual(['week-1']);
    expect(deleted.plan_workouts).toEqual(['workout-1']);
  });

  it('drops ids that are live in the same response and ignores unknown tables', () => {
    const deleted = buildDeletedIds([
      { tableName: 'workout_logs', recordId: 'recreated' },
      { tableName: 'workout_logs', recordId: 'gone' },
      { tableName: 'not_a_sync_table', recordId: 'ignored' },
    ], new Set(['recreated']));

    expect(deleted.workout_logs).toEqual(['gone']);
    expect(Object.values(deleted).flat()).not.toContain('ignored');
  });
});

describe('assemblePull', () => {
  const rows = emptyRows();
  rows.workout_logs = [row('old-log', before(60_000)), row('new-log', after(60_000))];
  rows.plans = [row('plan-1', before(60_000))];
  rows.plan_weeks = [row('week-1', after(60_000))];
  rows.plan_workouts = [row('workout-1', before(60_000))];

  const tombstones = [
    { tableName: 'workout_logs', recordId: 'deleted-log' },
    { tableName: 'workout_logs', recordId: 'new-log' },
    { tableName: 'plan_workouts', recordId: 'deleted-workout' },
  ];

  it('never puts one row in both created and updated', () => {
    const changes = assemblePull(rows, tombstones, CURSOR);

    for (const table of ['workout_logs', 'plans', 'plan_weeks', 'plan_workouts'] as const) {
      const createdIds = changes[table].created.map((record) => record.id);
      const updatedIds = changes[table].updated.map((record) => record.id);
      expect(createdIds.filter((id) => updatedIds.includes(id))).toEqual([]);
    }
    expect(changes.workout_logs.created.map((record) => record.id)).toEqual(['new-log']);
    expect(changes.workout_logs.updated.map((record) => record.id)).toEqual(['old-log']);
  });

  it('never puts a live id in deleted', () => {
    const changes = assemblePull(rows, tombstones, CURSOR);

    expect(changes.workout_logs.deleted).toEqual(['deleted-log']);
    expect(changes.plan_workouts.deleted).toEqual(['deleted-workout']);
    for (const table of ['workout_logs', 'plans', 'plan_weeks', 'plan_workouts'] as const) {
      const liveIds = [
        ...changes[table].created.map((record) => record.id),
        ...changes[table].updated.map((record) => record.id),
      ];
      expect(changes[table].deleted.filter((id) => liveIds.includes(id))).toEqual([]);
    }
  });

  it('has an empty updated list on a first pull', () => {
    const changes = assemblePull(rows, tombstones, null);

    for (const table of ['workout_logs', 'plans', 'plan_weeks', 'plan_workouts'] as const) {
      expect(changes[table].updated).toEqual([]);
    }
    expect(changes.workout_logs.created.map((record) => record.id)).toEqual(['old-log', 'new-log']);
  });
});
