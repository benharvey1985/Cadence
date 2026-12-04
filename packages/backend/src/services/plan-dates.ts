import { isSupportedBeginnerPlan } from './beginner-plan';

function parseUtcDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date;
}

/**
 * Resolve a beginner session date without local-time or DST drift.
 * Legacy plans intentionally have no stable start-date scheduling contract.
 */
export function getScheduledDate(
  plan: unknown,
  weekNumber: number,
  dayIndex: number,
): string {
  if (!isSupportedBeginnerPlan(plan) || typeof plan.startDate !== 'string') {
    throw new Error('getScheduledDate is only supported for beginner-5k-v1 plans with a startDate');
  }
  if (!Number.isInteger(weekNumber) || weekNumber < 1 ||
    !Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex > 6) {
    throw new Error('weekNumber must be >= 1 and dayIndex must be between 0 and 6');
  }
  const startDate = parseUtcDate(plan.startDate);
  if (!startDate) throw new Error('Beginner plan startDate must be a valid YYYY-MM-DD date');
  if (startDate.getUTCDay() !== 0) throw new Error('Beginner plan startDate must be a Sunday UTC date');

  const offsetDays = ((weekNumber - 1) * 7) + dayIndex;
  startDate.setUTCDate(startDate.getUTCDate() + offsetDays);
  return startDate.toISOString().slice(0, 10);
}
