import { describe, it, expect } from 'vitest';

// ---------------------------------------------------------------------------
// Helper functions extracted from plan.service.ts for unit testing
// ---------------------------------------------------------------------------

function computePhases(totalWeeks: number, phaseConfig: {
  base: { percentage: number; weeklyMileageIncrease: number };
  build: { percentage: number; weeklyMileageIncrease: number };
  peak: { percentage: number; weeklyMileageIncrease: number };
  taper: { percentage: number; weeklyMileageDecrease: number };
}): Array<{ name: string; weekStart: number; weekEnd: number }> {
  const baseWeeks = Math.round(totalWeeks * phaseConfig.base.percentage);
  const buildWeeks = Math.round(totalWeeks * phaseConfig.build.percentage);
  const peakWeeks = Math.round(totalWeeks * phaseConfig.peak.percentage);
  const taperWeeks = totalWeeks - baseWeeks - buildWeeks - peakWeeks;

  return [
    { name: 'base', weekStart: 1, weekEnd: baseWeeks },
    { name: 'build', weekStart: baseWeeks + 1, weekEnd: baseWeeks + buildWeeks },
    { name: 'peak', weekStart: baseWeeks + buildWeeks + 1, weekEnd: baseWeeks + buildWeeks + peakWeeks },
    { name: 'taper', weekStart: totalWeeks - taperWeeks + 1, weekEnd: totalWeeks },
  ];
}

function isRecoveryWeek(weekNumber: number): boolean {
  return weekNumber % 4 === 0;
}

function computeLongRunDay(weekNumber: number, preferredLongRunDay: number): number {
  return weekNumber % 2 === 1 ? preferredLongRunDay : (preferredLongRunDay === 6 ? 0 : 6);
}

function computeLongRunDistance(weeklyMileage: number): number {
  return Math.round(weeklyMileage * 0.35 * 100) / 100;
}

function distributeMileage(totalMileage: number, numWorkouts: number): { longRun: number; others: number[] } {
  const longRun = computeLongRunDistance(totalMileage);
  const remaining = totalMileage - longRun;
  const otherCount = numWorkouts - 1;
  if (otherCount <= 0) {
    return { longRun, others: [] };
  }
  const perWorkout = Math.round((remaining / otherCount) * 100) / 100;
  const others = new Array(otherCount).fill(perWorkout);

  // Adjust for rounding — add/subtract remainder to first workout
  const sumOthers = others.reduce((s, v) => s + v, 0);
  const diff = Math.round((remaining - sumOthers) * 100) / 100;
  if (Math.abs(diff) >= 0.01) {
    others[0] = Math.round((others[0] + diff) * 100) / 100;
  }

  return { longRun, others };
}

function computeTaperMileage(previousMileage: number, decreaseRate: number): number {
  return Math.round(previousMileage * (1 - decreaseRate) * 100) / 100;
}

// ---------------------------------------------------------------------------
// Schedule Generation tests
// ---------------------------------------------------------------------------
describe('Schedule Generation', () => {
  const config = {
    phases: {
      base: { percentage: 0.40, weeklyMileageIncrease: 0.10 },
      build: { percentage: 0.35, weeklyMileageIncrease: 0.08 },
      peak: { percentage: 0.15, weeklyMileageIncrease: 0.05 },
      taper: { percentage: 0.10, weeklyMileageDecrease: 0.20 },
    },
  };

  // --- PLAN-03: Phase boundaries ---
  it('splits 12 weeks into correct phase boundaries (40/35/15/10)', () => {
    const phases = computePhases(12, config.phases);

    expect(phases).toHaveLength(4);

    // base: 40% of 12 = 5 (rounded)
    expect(phases[0]).toEqual({ name: 'base', weekStart: 1, weekEnd: 5 });

    // build: 35% of 12 = 4 (rounded)
    expect(phases[1]).toEqual({ name: 'build', weekStart: 6, weekEnd: 9 });

    // peak: 15% of 12 = 2 (rounded), taper gets remaining
    expect(phases[2]).toEqual({ name: 'peak', weekStart: 10, weekEnd: 11 });

    // taper: remaining after base+build+peak = 12-5-4-2 = 1
    expect(phases[3]).toEqual({ name: 'taper', weekStart: 12, weekEnd: 12 });

    // Verify total weeks = 12
    const total = phases.reduce((sum, p) => sum + (p.weekEnd - p.weekStart + 1), 0);
    expect(total).toBe(12);
  });

  it('handles 8-week plan correctly', () => {
    const phases = computePhases(8, config.phases);

    expect(phases).toHaveLength(4);
    const total = phases.reduce((sum, p) => sum + (p.weekEnd - p.weekStart + 1), 0);
    expect(total).toBe(8);

    // base: 40% of 8 = 3
    expect(phases[0].weekEnd - phases[0].weekStart + 1).toBe(3);

    // build: 35% of 8 = 3
    expect(phases[1].weekEnd - phases[1].weekStart + 1).toBe(3);

    // peak: 15% of 8 = 1
    expect(phases[2].weekEnd - phases[2].weekStart + 1).toBe(1);

    // taper: remaining
    expect(phases[3].weekEnd - phases[3].weekStart + 1).toBe(1);
  });

  // --- Recovery week pattern ---
  it('identifies recovery week every 4th week', () => {
    const totalWeeks = 12;

    // Weeks 4, 8, 12 should be recovery weeks
    expect(isRecoveryWeek(4)).toBe(true);
    expect(isRecoveryWeek(8)).toBe(true);
    expect(isRecoveryWeek(12)).toBe(true);

    // Non-4th weeks should not be recovery
    expect(isRecoveryWeek(1)).toBe(false);
    expect(isRecoveryWeek(2)).toBe(false);
    expect(isRecoveryWeek(3)).toBe(false);
    expect(isRecoveryWeek(5)).toBe(false);
    expect(isRecoveryWeek(6)).toBe(false);
    expect(isRecoveryWeek(7)).toBe(false);
    expect(isRecoveryWeek(9)).toBe(false);
    expect(isRecoveryWeek(10)).toBe(false);
    expect(isRecoveryWeek(11)).toBe(false);
  });

  // --- D-21: Long run day rotation ---
  it('rotates long run day across weeks', () => {
    const preferredDay = 6; // Saturday

    // Odd weeks: preferred day (Saturday)
    expect(computeLongRunDay(1, preferredDay)).toBe(6);
    expect(computeLongRunDay(3, preferredDay)).toBe(6);
    expect(computeLongRunDay(5, preferredDay)).toBe(6);

    // Even weeks: alternate day (Sunday when preferred is Saturday)
    expect(computeLongRunDay(2, preferredDay)).toBe(0);
    expect(computeLongRunDay(4, preferredDay)).toBe(0);
    expect(computeLongRunDay(6, preferredDay)).toBe(0);
  });

  // --- Mileage distribution ---
  it('distributes mileage correctly for a sample week', () => {
    const totalMileage = 40;
    const numWorkouts = 4; // long run + 3 other workouts

    const { longRun, others } = distributeMileage(totalMileage, numWorkouts);

    // Long run should be ~35% of total mileage
    expect(longRun).toBe(14.0); // 40 * 0.35 = 14

    // Remaining 3 workouts should split the remaining 26K
    expect(others).toHaveLength(3);
    others.forEach((d) => {
      expect(d).toBeCloseTo(8.67, 1);
    });

    // Sum of all workouts should equal total mileage
    const sum = longRun + others.reduce((s, v) => s + v, 0);
    expect(Math.round(sum * 100) / 100).toBe(totalMileage);
  });

  // --- Taper phase reduction ---
  it('taper phase reduces mileage week over week', () => {
    const peakWeekMileage = 60;
    const decreaseRate = 0.20; // 20% reduction per week

    const taperWeek1 = computeTaperMileage(peakWeekMileage, decreaseRate);
    const taperWeek2 = computeTaperMileage(taperWeek1, decreaseRate);

    // First taper week: 60 * 0.8 = 48
    expect(taperWeek1).toBe(48);

    // Second taper week: 48 * 0.8 = 38.4
    expect(taperWeek2).toBe(38.4);

    // Each taper week is less than the previous
    expect(taperWeek2).toBeLessThan(taperWeek1);
    expect(taperWeek1).toBeLessThan(peakWeekMileage);
  });
});
