/**
 * Deterministic race finish-time projection.
 * Pure functions only: callers supply the log window and an explicit asOfDate,
 * so results never depend on the wall clock.
 */

export interface ProjectionLog {
  id: string;
  /** Calendar date in YYYY-MM-DD (UTC). */
  date: string;
  distanceKm: number;
  durationMinutes: number;
}

export type ProjectionReason =
  | 'NO_RECENT_RUNS'
  | 'INSUFFICIENT_RUNS'
  | 'NO_LONG_ENOUGH_RUN';

export interface ProjectionBenchmark {
  logId: string;
  date: string;
  distanceKm: number;
  durationSeconds: number;
}

export interface ProjectionResult {
  method: 'riegel';
  sufficient: boolean;
  reason: ProjectionReason | null;
  projectedSeconds: number | null;
  benchmark: ProjectionBenchmark | null;
  sampleSize: number;
  windowDays: number;
}

export interface ProjectionOptions {
  windowDays?: number;
  minRuns?: number;
  minCoverageRatio?: number;
}

export interface ProjectionComparison {
  status: 'ahead' | 'on_target' | 'behind';
  deltaSeconds: number;
  projectedSeconds: number;
  targetSeconds: number;
}

// Riegel's endurance exponent: T2 = T1 * (D2 / D1) ^ 1.06
const RIEGEL_EXPONENT = 1.06;
// [H:]M:SS — anchored with bounded quantifiers so malformed input cannot backtrack (T-10-INPUT-01).
const DURATION_REGEX = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/;
const DEFAULT_WINDOW_DAYS = 56;
const DEFAULT_MIN_RUNS = 2;
const DEFAULT_MIN_COVERAGE_RATIO = 0.5;
const ON_TARGET_THRESHOLD_SECONDS = 60;

function shiftUtcDate(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Parses a duration string ("H:MM:SS" or "MM:SS") into total seconds.
 *
 * @param value - Duration text, e.g. "42:30" or "1:05:00"
 * @returns Total seconds
 * @throws Error if the format is invalid or minutes/seconds exceed 59
 */
export function parseDuration(value: string): number {
  const match = DURATION_REGEX.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid duration: ${value}. Expected format: "H:MM:SS" or "MM:SS"`);
  }
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  if (minutes > 59 || seconds > 59) {
    throw new Error(`Invalid duration: ${value}. Minutes and seconds must be 0-59`);
  }
  return hours * 3600 + minutes * 60 + seconds;
}

/**
 * Formats total seconds as "H:MM:SS" (>= 1 hour) or "M:SS".
 *
 * @param totalSeconds - Duration in seconds
 * @returns Formatted duration string
 */
export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const paddedMinutes = String(minutes).padStart(2, '0');
  const paddedSeconds = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${paddedMinutes}:${paddedSeconds}` : `${minutes}:${paddedSeconds}`;
}

/**
 * Projects a finish time for `targetDistanceKm` from recent runs using Riegel.
 * Returns an explicit insufficiency gate instead of guessing.
 *
 * @param logs - Candidate workout logs (already scoped to the user by the caller)
 * @param targetDistanceKm - Race distance to project
 * @param asOfDate - Reference date (YYYY-MM-DD); the window ends here
 * @param options - Window/run-count/coverage overrides
 * @returns Deterministic projection result
 */
export function projectFinishTime(
  logs: ProjectionLog[],
  targetDistanceKm: number,
  asOfDate: string,
  options: ProjectionOptions = {},
): ProjectionResult {
  const windowDays = options.windowDays ?? DEFAULT_WINDOW_DAYS;
  const minRuns = options.minRuns ?? DEFAULT_MIN_RUNS;
  const minCoverageRatio = options.minCoverageRatio ?? DEFAULT_MIN_COVERAGE_RATIO;

  const cutoff = shiftUtcDate(asOfDate, -windowDays);
  const eligible = logs.filter(
    (log) =>
      log.date >= cutoff &&
      log.date <= asOfDate &&
      Number.isFinite(log.distanceKm) &&
      log.distanceKm > 0 &&
      Number.isFinite(log.durationMinutes) &&
      log.durationMinutes > 0,
  );

  if (eligible.length === 0) {
    return {
      method: 'riegel',
      sufficient: false,
      reason: 'NO_RECENT_RUNS',
      projectedSeconds: null,
      benchmark: null,
      sampleSize: 0,
      windowDays,
    };
  }

  if (eligible.length < minRuns) {
    return {
      method: 'riegel',
      sufficient: false,
      reason: 'INSUFFICIENT_RUNS',
      projectedSeconds: null,
      benchmark: null,
      sampleSize: eligible.length,
      windowDays,
    };
  }

  // Longest run is the most defensible anchor; tie-break faster pace, then id for determinism.
  const benchmark = [...eligible].sort((a, b) => {
    if (b.distanceKm !== a.distanceKm) return b.distanceKm - a.distanceKm;
    const paceA = a.durationMinutes / a.distanceKm;
    const paceB = b.durationMinutes / b.distanceKm;
    if (paceA !== paceB) return paceA - paceB;
    return a.id.localeCompare(b.id);
  })[0]!;

  const benchmarkSeconds = Math.round(benchmark.durationMinutes * 60);
  const benchmarkPayload: ProjectionBenchmark = {
    logId: benchmark.id,
    date: benchmark.date,
    distanceKm: benchmark.distanceKm,
    durationSeconds: benchmarkSeconds,
  };

  if (benchmark.distanceKm < targetDistanceKm * minCoverageRatio) {
    return {
      method: 'riegel',
      sufficient: false,
      reason: 'NO_LONG_ENOUGH_RUN',
      projectedSeconds: null,
      benchmark: benchmarkPayload,
      sampleSize: eligible.length,
      windowDays,
    };
  }

  const projectedSeconds = Math.round(
    benchmarkSeconds * Math.pow(targetDistanceKm / benchmark.distanceKm, RIEGEL_EXPONENT),
  );

  return {
    method: 'riegel',
    sufficient: true,
    reason: null,
    projectedSeconds,
    benchmark: benchmarkPayload,
    sampleSize: eligible.length,
    windowDays,
  };
}

/**
 * Compares a projection against a target time.
 * Deltas within 60 seconds either way count as on target.
 *
 * @param projectedSeconds - Projected finish time in seconds
 * @param targetSeconds - Target finish time in seconds
 * @returns Status plus signed delta (projected - target)
 */
export function compareProjection(
  projectedSeconds: number,
  targetSeconds: number,
): ProjectionComparison {
  const deltaSeconds = projectedSeconds - targetSeconds;
  let status: ProjectionComparison['status'];
  if (Math.abs(deltaSeconds) <= ON_TARGET_THRESHOLD_SECONDS) status = 'on_target';
  else if (projectedSeconds < targetSeconds) status = 'ahead';
  else status = 'behind';
  return { status, deltaSeconds, projectedSeconds, targetSeconds };
}
