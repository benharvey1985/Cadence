import { describe, expect, it } from 'vitest';
import {
  compareProjection,
  formatDuration,
  parseDuration,
  projectFinishTime,
  type ProjectionLog,
} from '../services/projection.service';

const AS_OF_DATE = '2026-06-01';
const WINDOW_START = '2026-04-06';

function log(id: string, date: string, distanceKm: number, durationMinutes: number): ProjectionLog {
  return { id, date, distanceKm, durationMinutes };
}

describe('parseDuration', () => {
  it('parses MM:SS into total seconds', () => {
    expect(parseDuration('24:12')).toBe(1452);
    expect(parseDuration('0:00')).toBe(0);
    expect(parseDuration('59:59')).toBe(3599);
  });

  it('parses H:MM:SS into total seconds', () => {
    expect(parseDuration('1:45:30')).toBe(6330);
    expect(parseDuration('3:00:00')).toBe(10800);
  });

  it('trims surrounding whitespace', () => {
    expect(parseDuration(' 42:30 ')).toBe(2550);
  });

  it('rejects malformed and out-of-range values', () => {
    expect(() => parseDuration('')).toThrow('Invalid duration');
    expect(() => parseDuration('abc')).toThrow('Invalid duration');
    expect(() => parseDuration('1:2:3')).toThrow('Invalid duration');
    expect(() => parseDuration('12:60')).toThrow('Invalid duration');
    expect(() => parseDuration('1:60:00')).toThrow('Invalid duration');
    expect(() => parseDuration('5:00/km')).toThrow('Invalid duration');
  });
});

describe('formatDuration', () => {
  it('round trips canonical MM:SS values', () => {
    expect(formatDuration(1452)).toBe('24:12');
    expect(formatDuration(parseDuration('9:05'))).toBe('9:05');
    expect(formatDuration(parseDuration('59:59'))).toBe('59:59');
  });

  it('round trips canonical H:MM:SS values', () => {
    expect(formatDuration(6330)).toBe('1:45:30');
    expect(formatDuration(parseDuration('1:05:00'))).toBe('1:05:00');
  });

  it('switches format at one hour', () => {
    expect(formatDuration(3599)).toBe('59:59');
    expect(formatDuration(3600)).toBe('1:00:00');
  });

  it('rounds and clamps negative input', () => {
    expect(formatDuration(90.6)).toBe('1:31');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

describe('projectFinishTime', () => {
  it('returns NO_RECENT_RUNS when every log is outside the window', () => {
    const result = projectFinishTime(
      [log('old', '2026-01-10', 10, 50), log('future', '2026-06-02', 10, 50)],
      21.1,
      AS_OF_DATE,
    );
    expect(result).toMatchObject({
      method: 'riegel',
      sufficient: false,
      reason: 'NO_RECENT_RUNS',
      projectedSeconds: null,
      benchmark: null,
      sampleSize: 0,
      windowDays: 56,
    });
  });

  it('includes a run exactly on the window boundary', () => {
    const result = projectFinishTime(
      [log('a', WINDOW_START, 10, 50), log('b', AS_OF_DATE, 10, 52)],
      10,
      AS_OF_DATE,
    );
    expect(result.sufficient).toBe(true);
    expect(result.sampleSize).toBe(2);
  });

  it('returns INSUFFICIENT_RUNS with a single eligible run', () => {
    const result = projectFinishTime([log('only', '2026-05-20', 10, 50)], 21.1, AS_OF_DATE);
    expect(result).toMatchObject({
      sufficient: false,
      reason: 'INSUFFICIENT_RUNS',
      projectedSeconds: null,
      sampleSize: 1,
    });
  });

  it('ignores non-finite or non-positive logs', () => {
    const result = projectFinishTime(
      [
        log('zero-distance', '2026-05-20', 0, 50),
        log('negative-duration', '2026-05-21', 10, -1),
        log('nan', '2026-05-22', Number.NaN, 50),
      ],
      21.1,
      AS_OF_DATE,
    );
    expect(result.reason).toBe('NO_RECENT_RUNS');
    expect(result.sampleSize).toBe(0);
  });

  it('returns NO_LONG_ENOUGH_RUN when the benchmark is below half the race distance', () => {
    const result = projectFinishTime(
      [log('short-a', '2026-05-20', 3, 18), log('short-b', '2026-05-22', 3, 17)],
      42.2,
      AS_OF_DATE,
    );
    expect(result).toMatchObject({
      sufficient: false,
      reason: 'NO_LONG_ENOUGH_RUN',
      projectedSeconds: null,
      sampleSize: 2,
      benchmark: {
        logId: 'short-b',
        distanceKm: 3,
        durationSeconds: 1020,
      },
    });
  });

  it('projects with Riegel T2 = T1 * (D2 / D1) ^ 1.06', () => {
    const result = projectFinishTime(
      [log('twelve-k', '2026-05-20', 12, 60), log('easy', '2026-05-24', 6, 36)],
      21.1,
      AS_OF_DATE,
    );
    // 3600s at 12K -> 21.1K: round(3600 * (21.1 / 12) ^ 1.06) = 6548
    expect(result.projectedSeconds).toBe(6548);
    expect(result.benchmark).toEqual({
      logId: 'twelve-k',
      date: '2026-05-20',
      distanceKm: 12,
      durationSeconds: 3600,
    });
  });

  it('selects the longest run as benchmark and breaks ties by faster pace then id', () => {
    const longest = projectFinishTime(
      [log('fast', '2026-05-20', 10, 45), log('long', '2026-05-21', 12, 60)],
      21.1,
      AS_OF_DATE,
    );
    expect(longest.benchmark?.logId).toBe('long');

    const tieBreak = projectFinishTime(
      [log('b', '2026-05-20', 10, 50), log('a', '2026-05-21', 10, 50)],
      21.1,
      AS_OF_DATE,
    );
    expect(tieBreak.benchmark?.logId).toBe('a');
  });

  it('honours overridden windows and minimum run counts', () => {
    const result = projectFinishTime(
      [log('a', '2026-01-10', 10, 50), log('b', '2026-01-11', 10, 52)],
      10,
      AS_OF_DATE,
      { windowDays: 365, minRuns: 2 },
    );
    expect(result.sufficient).toBe(true);
    expect(result.windowDays).toBe(365);
  });
});

describe('compareProjection', () => {
  it('reports ahead when the projection beats the target', () => {
    expect(compareProjection(3600, 3700)).toEqual({
      status: 'ahead',
      deltaSeconds: -100,
      projectedSeconds: 3600,
      targetSeconds: 3700,
    });
  });

  it('treats deltas within 60 seconds as on target', () => {
    expect(compareProjection(3700, 3700).status).toBe('on_target');
    expect(compareProjection(3660, 3600).status).toBe('on_target');
    expect(compareProjection(3540, 3600).status).toBe('on_target');
  });

  it('reports ahead/behind just past the 60 second boundary', () => {
    expect(compareProjection(3539, 3600)).toMatchObject({ status: 'ahead', deltaSeconds: -61 });
    expect(compareProjection(3661, 3600)).toMatchObject({ status: 'behind', deltaSeconds: 61 });
  });
});
