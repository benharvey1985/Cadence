import type {
  RecommendationWorkoutState,
  WorkoutPrescription,
} from '../types/training';

export const BEGINNER_TEMPLATE_SLUG = 'beginner-5k-time';
export const BEGINNER_GENERATOR_VERSION = 'beginner-5k-v1';

export function getUtcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getUtcWeekStart(date: Date = new Date()): string {
  const value = new Date(date);
  value.setUTCHours(0, 0, 0, 0);
  value.setUTCDate(value.getUTCDate() - value.getUTCDay());
  return getUtcDateString(value);
}

export function getUtcWeekStartForDate(dateString: string): string {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  return getUtcWeekStart(date);
}

export function addUtcDays(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return getUtcDateString(date);
}

export function getNextSundayUtc(date: Date = new Date()): string {
  const value = new Date(date);
  value.setUTCHours(0, 0, 0, 0);
  const daysUntilSunday = (7 - value.getUTCDay()) % 7;
  value.setUTCDate(value.getUTCDate() + daysUntilSunday);
  return getUtcDateString(value);
}

export function isValidUtcDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isSundayUtcDate(value: string): boolean {
  if (!isValidUtcDateString(value)) return false;
  return new Date(`${value}T00:00:00.000Z`).getUTCDay() === 0;
}

export function formatCalendarDate(value: string): string {
  if (!isValidUtcDateString(value)) return value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00.000Z`));
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} min`;
  }
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${seconds % 60} sec`;
}

interface DurationGroup {
  type: 'walk' | 'run';
  seconds: number;
}

function segmentsEqual(
  a: WorkoutPrescription['segments'],
  b: WorkoutPrescription['segments'],
): boolean {
  return a.length === b.length && a.every((segment, index) =>
    segment.type === b[index]?.type && segment.durationSeconds === b[index]?.durationSeconds,
  );
}

/** Turns alternating segments into a compact, human-readable prescription. */
export function summarizePrescription(prescription: WorkoutPrescription): string {
  const describeSegment = (segment: WorkoutPrescription['segments'][number]) =>
    `${formatDuration(segment.durationSeconds)} ${segment.type}`;

  if (prescription.segments.length > 4
    && prescription.segments[0]?.type === 'walk'
    && prescription.segments[prescription.segments.length - 1]?.type === 'walk') {
    const prefix = prescription.segments[0]!;
    const suffix = prescription.segments[prescription.segments.length - 1]!;
    const middle = prescription.segments.slice(1, -1);
    for (let blockLength = 2; blockLength <= middle.length / 2; blockLength += 1) {
      if (middle.length % blockLength !== 0) continue;
      const block = middle.slice(0, blockLength);
      const repetitions = middle.length / blockLength;
      const repeats = Array.from({ length: repetitions }, () => block);
      if (repetitions > 1 && repeats.every((candidate) => segmentsEqual(candidate, block))) {
        return `${describeSegment(prefix)} · ${repetitions} × (${block.map(describeSegment).join(' / ')}) · ${describeSegment(suffix)}`;
      }
    }
  }

  const groups: DurationGroup[] = [];
  for (const segment of prescription.segments) {
    const previous = groups[groups.length - 1];
    if (previous?.type === segment.type) {
      previous.seconds += segment.durationSeconds;
    } else {
      groups.push({ type: segment.type, seconds: segment.durationSeconds });
    }
  }

  return groups
    .map((group) => `${formatDuration(group.seconds)} ${group.type}`)
    .join(' / ');
}

export function getPrescriptionMinutes(
  prescription: WorkoutPrescription,
  plannedDurationMinutes?: number | null,
): number | null {
  if (typeof plannedDurationMinutes === 'number' && plannedDurationMinutes > 0) {
    return plannedDurationMinutes;
  }
  const totalSeconds = prescription.segments.reduce((total, segment) =>
    total + segment.durationSeconds, 0,
  );
  return totalSeconds > 0 ? Math.ceil(totalSeconds / 60) : null;
}

export function getWorkoutMinutes(workout: RecommendationWorkoutState): number | null {
  if (workout.plannedDurationMinutes && workout.plannedDurationMinutes > 0) {
    return workout.plannedDurationMinutes;
  }
  if (workout.prescription) return getPrescriptionMinutes(workout.prescription);
  return null;
}

export function formatWorkoutType(workoutType: string): string {
  switch (workoutType) {
    case 'run_walk': return 'Run/walk';
    case 'easy_run': return 'Easy run';
    case 'long_run': return 'Long run';
    case 'rest': return 'Rest';
    case 'intervals': return 'Intervals';
    case 'tempo': return 'Tempo';
    default: return workoutType.replace(/_/g, ' ');
  }
}

const REASON_COPY: Record<string, string> = {
  ACTIVE_SAFETY_LOCK: 'An active safety lock is pausing plan changes.',
  PAIN_FLAG: 'Pain was reported in a recent check-in.',
  ILLNESS_FLAG: 'Illness was reported in a recent check-in.',
  INJURY_ILLNESS_SKIP: 'A recent session was skipped because of injury or illness.',
  INSUFFICIENT_COHORT: 'There are not yet three recent sessions to evaluate.',
  MISSING_WORKOUT_LOG: 'At least one recent session has no outcome logged.',
  LEGACY_LOG: 'A recent workout uses the older logging format.',
  INCOMPLETE_CHECK_IN: 'A recent check-in is missing readiness information.',
  IMPLAUSIBLE_DATA: 'Some recent workout data needs review before the plan can adapt.',
  ORDINARY_SKIP: 'A recent session was skipped for a non-medical reason.',
  WORKOUT_TYPE_MISMATCH: 'A recent session used a different workout type than planned.',
  HIGH_RPE: 'A recent session felt very hard (RPE 7 or higher).',
  HIGH_SORENESS: 'A recent session reported soreness of 7 or higher.',
  PARTIAL_OUTCOME: 'A recent session was only partly completed.',
  AMBER_RPE: 'A recent session felt moderately hard (RPE 5–6).',
  AMBER_SORENESS: 'A recent session reported moderate soreness (4–6).',
  EXTRA_WALK_BREAKS: 'Extra walk breaks were needed in a recent session.',
  DURATION_BELOW_TARGET: 'A recent session was shorter than 90% of its planned duration.',
  CONSECUTIVE_AMBER: 'Two recent sessions in a row needed an easier approach.',
  THREE_GREEN_SESSIONS: 'The last three sessions were completed comfortably.',
  GOAL_STAGE_REACHED: 'The final beginner stage has been reached.',
  STAGE_ZERO_FLOOR: 'The plan is already at its easiest stage.',
  REST_RECOMMENDED: 'Rest and recovery are recommended before progressing.',
  GREEN_SESSION: 'A recent session was completed comfortably.',
};

const BLOCKER_COPY: Record<string, string> = {
  ACTION_NOT_APPLICABLE: 'This recommendation does not change the schedule.',
  PLAN_NOT_ACTIVE: 'Recommendations can only be applied to an active plan.',
  SAFETY_LOCK: 'Clear the active safety lock before applying a plan change.',
  AS_OF_DATE_MISMATCH: 'The recommendation date is no longer current.',
  NO_FUTURE_WEEKS: 'There are no future weeks in this plan to adjust.',
  FUTURE_WORKOUT_LOGS: 'Future sessions already have workout logs.',
  EVIDENCE_ALREADY_APPLIED: 'This recommendation has already been applied.',
  UNSUPPORTED_ACTION: 'This action cannot be applied by the server.',
  RECOMMENDATION_NOT_APPLICABLE: 'This recommendation is no longer applicable.',
};

export function explainReason(code: string): string {
  return REASON_COPY[code] ?? 'The plan needs more information before it can make this change.';
}

export function explainBlocker(code: string): string {
  return BLOCKER_COPY[code] ?? 'This recommendation cannot be applied right now.';
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error
    && typeof error.message === 'string' && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function getErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const status = 'status' in error ? error.status : 'statusCode' in error ? error.statusCode : undefined;
  return typeof status === 'number' ? status : undefined;
}
