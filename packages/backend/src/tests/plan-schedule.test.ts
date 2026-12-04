import { describe, expect, it } from 'vitest';
import {
  buildWeeklyWorkoutTypes,
  distributeWeeklyMileage,
  getLongRunDay,
  getTrainingDays,
  getWorkoutTypesForPhase,
} from '../services/plan-schedule';

describe('weekly schedule layout', () => {
  it('spaces a four-day week around a Saturday long run', () => {
    expect(getTrainingDays(4, 6)).toEqual([1, 3, 5, 6]);
  });

  it('spaces a three-day week around a Saturday long run', () => {
    expect(getTrainingDays(3, 6)).toEqual([1, 4, 6]);
  });

  it('keeps two-day weeks separated', () => {
    expect(getTrainingDays(2, 6)).toEqual([2, 6]);
  });

  it('supports seven training days without duplicate days', () => {
    expect(getTrainingDays(7, 3)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('rotates the long run to Sunday on even weeks', () => {
    expect(getLongRunDay(1, 6)).toBe(6);
    expect(getLongRunDay(2, 6)).toBe(0);
  });
});

describe('weekly mileage allocation', () => {
  it('keeps the long run longer than every other session', () => {
    const distances = distributeWeeklyMileage(10, [
      'rest',
      'easy_run',
      'rest',
      'easy_run',
      'rest',
      'easy_run',
      'long_run',
    ]);

    expect(distances[6]).toBeGreaterThan(distances[1]);
    expect(distances[6]).toBeGreaterThan(distances[3]);
    expect(distances[6]).toBeGreaterThan(distances[5]);
    expect(distances.reduce((sum, distance) => sum + distance, 0)).toBe(10);
  });

  it('does not make the easy run longer in a two-day week', () => {
    const distances = distributeWeeklyMileage(10, [
      'rest',
      'rest',
      'easy_run',
      'rest',
      'rest',
      'rest',
      'long_run',
    ]);

    expect(distances[6]).toBeGreaterThan(distances[2]);
    expect(distances.reduce((sum, distance) => sum + distance, 0)).toBe(10);
  });

  it('gives quality sessions less mileage than easy runs', () => {
    const distances = distributeWeeklyMileage(20, [
      'rest',
      'interval',
      'rest',
      'tempo',
      'rest',
      'easy_run',
      'long_run',
    ]);

    expect(distances[5]).toBeGreaterThan(distances[1]);
    expect(distances[5]).toBeGreaterThan(distances[3]);
    expect(distances[6]).toBeGreaterThan(distances[5]);
    expect(distances.reduce((sum, distance) => sum + distance, 0)).toBe(20);
  });
});

describe('workout type assignment', () => {
  it('keeps base weeks easy with rest between sessions', () => {
    expect(buildWeeklyWorkoutTypes('base', 4, 6)).toEqual([
      'rest',
      'easy_run',
      'rest',
      'easy_run',
      'rest',
      'easy_run',
      'long_run',
    ]);
  });

  it('places quality sessions early and keeps the day before long run easy', () => {
    expect(buildWeeklyWorkoutTypes('build', 4, 6)).toEqual([
      'rest',
      'interval',
      'rest',
      'tempo',
      'rest',
      'easy_run',
      'long_run',
    ]);
  });

  it('separates quality sessions in a five-day week', () => {
    expect(buildWeeklyWorkoutTypes('build', 5, 6)).toEqual([
      'rest',
      'easy_run',
      'interval',
      'rest',
      'tempo',
      'easy_run',
      'long_run',
    ]);
  });

  it('uses only easy running during taper', () => {
    expect(getWorkoutTypesForPhase('taper', 6)).toEqual([
      'easy_run',
      'easy_run',
      'easy_run',
      'easy_run',
      'easy_run',
    ]);
  });

  it.each([2, 3, 4, 5, 6, 7])(
    'creates exactly %i training days and one long run',
    (daysPerWeek) => {
      const week = buildWeeklyWorkoutTypes('peak', daysPerWeek, 6);
      expect(week).toHaveLength(7);
      expect(week.filter((type) => type !== 'rest')).toHaveLength(daysPerWeek);
      expect(week.filter((type) => type === 'long_run')).toHaveLength(1);
    },
  );
});
