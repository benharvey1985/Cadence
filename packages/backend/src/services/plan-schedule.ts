export type TrainingWorkoutType =
  | 'easy_run'
  | 'tempo'
  | 'interval'
  | 'long_run'
  | 'rest';

export { isSupportedBeginnerPlan } from './beginner-plan';
export { getScheduledDate } from './plan-dates';

const OTHER_DAY_OFFSETS: Record<number, number[]> = {
  2: [-4],
  3: [-5, -2],
  4: [-5, -3, -1],
  5: [-5, -4, -2, -1],
  6: [-5, -4, -3, -2, -1],
  7: [-6, -5, -4, -3, -2, -1],
};

type NonLongWorkoutType = Exclude<
  TrainingWorkoutType,
  'long_run' | 'rest'
>;

const QUALITY_PATTERNS: Record<number, NonLongWorkoutType[]> = {
  2: ['easy_run'],
  3: ['easy_run', 'tempo'],
  4: ['interval', 'tempo', 'easy_run'],
  5: ['easy_run', 'interval', 'tempo', 'easy_run'],
  6: ['easy_run', 'interval', 'easy_run', 'tempo', 'easy_run'],
  7: ['easy_run', 'interval', 'easy_run', 'tempo', 'easy_run', 'easy_run'],
};

function normalizeDay(day: number): number {
  return ((Math.round(day) % 7) + 7) % 7;
}

export function getLongRunDay(
  weekNumber: number,
  preferredLongRunDay: number,
): number {
  if (weekNumber % 2 === 1) return normalizeDay(preferredLongRunDay);
  const preferred = normalizeDay(preferredLongRunDay);
  return preferred === 6 ? 0 : 6;
}

export function getTrainingDays(
  daysPerWeek: number,
  longRunDay: number,
): number[] {
  const count = Math.min(7, Math.max(2, Math.round(daysPerWeek)));
  const normalizedLongRunDay = normalizeDay(longRunDay);
  const offsets = OTHER_DAY_OFFSETS[count];

  const days = offsets.map((offset) =>
    normalizeDay(normalizedLongRunDay + offset),
  );
  days.push(normalizedLongRunDay);

  return days.sort((a, b) => a - b);
}

export function getWorkoutTypesForPhase(
  phase: string,
  daysPerWeek: number,
): NonLongWorkoutType[] {
  const count = Math.min(7, Math.max(2, Math.round(daysPerWeek)));
  const otherWorkoutCount = count - 1;

  if (phase === 'base' || phase === 'taper' || !QUALITY_PATTERNS[count]) {
    return new Array(otherWorkoutCount).fill('easy_run');
  }

  return QUALITY_PATTERNS[count].slice(0, otherWorkoutCount);
}

const WORKOUT_WEIGHTS: Record<TrainingWorkoutType, number> = {
  easy_run: 0.65,
  tempo: 0.55,
  interval: 0.5,
  long_run: 1.25,
  rest: 0,
};

export function distributeWeeklyMileage(
  totalMileage: number,
  workoutTypes: TrainingWorkoutType[],
): number[] {
  if (!Number.isFinite(totalMileage) || totalMileage <= 0) {
    return workoutTypes.map(() => 0);
  }

  const totalWeight = workoutTypes.reduce(
    (sum, type) => sum + WORKOUT_WEIGHTS[type],
    0,
  );
  if (totalWeight <= 0) return workoutTypes.map(() => 0);

  const distances = workoutTypes.map((type) =>
    Math.round((totalMileage * WORKOUT_WEIGHTS[type] / totalWeight) * 100) / 100,
  );
  const assignedMileage = distances.reduce((sum, distance) => sum + distance, 0);
  const remainder = Math.round((totalMileage - assignedMileage) * 100) / 100;
  const longestWorkoutIndex = distances.indexOf(Math.max(...distances));
  distances[longestWorkoutIndex] =
    Math.round((distances[longestWorkoutIndex] + remainder) * 100) / 100;

  return distances;
}

export function buildWeeklyWorkoutTypes(
  phase: string,
  daysPerWeek: number,
  longRunDay: number,
): TrainingWorkoutType[] {
  const trainingDays = new Set(getTrainingDays(daysPerWeek, longRunDay));
  const workoutTypes = getWorkoutTypesForPhase(phase, daysPerWeek);
  let workoutIndex = 0;

  return Array.from({ length: 7 }, (_, day) => {
    if (day === normalizeDay(longRunDay)) return 'long_run';
    if (!trainingDays.has(day)) return 'rest';
    return workoutTypes[workoutIndex++] ?? 'easy_run';
  });
}
