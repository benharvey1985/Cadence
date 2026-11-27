import { createHash } from 'node:crypto';
import type { BeginnerPrescription } from '../db/schema/plan-templates';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerPrescription,
  getPrescribedDurationMinutes,
  isSupportedBeginnerPlan,
  type SupportedBeginnerPlan,
} from './beginner-plan';

export const RECOMMENDATION_RULES_VERSION = BEGINNER_GENERATOR_VERSION;

export type RecommendationAction = 'progress' | 'repeat' | 'reduce' | 'hold' | 'stop';
export type CohortEvaluation = 'green' | 'amber' | 'red' | 'unknown' | 'stop';

export type RecommendationReasonCode =
  | 'ACTIVE_SAFETY_LOCK'
  | 'PAIN_FLAG'
  | 'ILLNESS_FLAG'
  | 'INJURY_ILLNESS_SKIP'
  | 'INSUFFICIENT_COHORT'
  | 'MISSING_WORKOUT_LOG'
  | 'LEGACY_LOG'
  | 'INCOMPLETE_CHECK_IN'
  | 'IMPLAUSIBLE_DATA'
  | 'ORDINARY_SKIP'
  | 'WORKOUT_TYPE_MISMATCH'
  | 'HIGH_RPE'
  | 'HIGH_SORENESS'
  | 'PARTIAL_OUTCOME'
  | 'AMBER_RPE'
  | 'AMBER_SORENESS'
  | 'EXTRA_WALK_BREAKS'
  | 'DURATION_BELOW_TARGET'
  | 'CONSECUTIVE_AMBER'
  | 'THREE_GREEN_SESSIONS'
  | 'GOAL_STAGE_REACHED'
  | 'STAGE_ZERO_FLOOR'
  | 'REST_RECOMMENDED'
  | 'GREEN_SESSION';

const REASON_PRECEDENCE: RecommendationReasonCode[] = [
  'ACTIVE_SAFETY_LOCK',
  'PAIN_FLAG',
  'ILLNESS_FLAG',
  'INJURY_ILLNESS_SKIP',
  'INSUFFICIENT_COHORT',
  'MISSING_WORKOUT_LOG',
  'LEGACY_LOG',
  'INCOMPLETE_CHECK_IN',
  'IMPLAUSIBLE_DATA',
  'ORDINARY_SKIP',
  'WORKOUT_TYPE_MISMATCH',
  'HIGH_RPE',
  'HIGH_SORENESS',
  'PARTIAL_OUTCOME',
  'AMBER_RPE',
  'AMBER_SORENESS',
  'EXTRA_WALK_BREAKS',
  'DURATION_BELOW_TARGET',
  'CONSECUTIVE_AMBER',
  'THREE_GREEN_SESSIONS',
  'GOAL_STAGE_REACHED',
  'STAGE_ZERO_FLOOR',
  'REST_RECOMMENDED',
  'GREEN_SESSION',
];

export type RecommendationPlan = SupportedBeginnerPlan & {
  id: string;
  scheduleVersion: number;
  updatedAt: Date | string;
};

export interface RecommendationWorkout {
  id: string;
  dayIndex: number;
  weekNumber: number;
  scheduledDate: string;
  plannedDurationMinutes: number | null;
  prescription: BeginnerPrescription | null;
  workoutType: string;
  description?: string | null;
  updatedAt?: Date | string | null;
}

export interface RecommendationLog {
  id: string;
  planWorkoutId: string | null;
  date: string;
  durationMinutes: number;
  outcomeVersion: number;
  outcome: string | null;
  skipReason: string | null;
  perceivedEffort: number | null;
  soreness: number | null;
  painFlag: boolean | null;
  illnessFlag: boolean | null;
  extraWalkBreaks: number | null;
  actualWorkoutType: string | null;
  distanceKm: number | string | null;
  updatedAt: Date | string;
}

export interface RecommendationSafetyLock {
  id: string;
  reasonCode: string;
  sourceLogId: string | null;
  createdAt: Date | string;
}

export interface RecommendationInput {
  plan: RecommendationPlan;
  asOfDate: string;
  workouts: RecommendationWorkout[];
  logs: RecommendationLog[];
  activeSafetyLock: RecommendationSafetyLock | null;
}

export interface CohortEvaluationRecord {
  workoutId: string;
  logId: string | null;
  scheduledDate: string;
  weekNumber: number;
  dayIndex: number;
  plannedDurationMinutes: number | null;
  evaluation: CohortEvaluation;
  reasonCodes: RecommendationReasonCode[];
}

export interface RecommendationWorkoutState {
  workoutType: string;
  plannedDurationMinutes: number | null;
  prescription: BeginnerPrescription | null;
}

export interface FutureWorkoutDiffEntry {
  id: string;
  scheduledDate: string;
  weekNumber: number;
  dayIndex: number;
  current: RecommendationWorkoutState;
  proposed: RecommendationWorkoutState;
  changed: boolean;
}

export interface RecommendationResult {
  action: RecommendationAction;
  reasonCodes: RecommendationReasonCode[];
  canApply: false;
  safetyLocked: boolean;
  currentStage: number;
  proposedStage: number;
  rulesVersion: typeof RECOMMENDATION_RULES_VERSION;
  expectedScheduleVersion: number;
  asOfDate: string;
  sourceWorkoutIds: string[];
  sourceLogIds: string[];
  cohortEvaluations: CohortEvaluationRecord[];
  futureWorkoutDiff: FutureWorkoutDiffEntry[];
  fingerprint: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isUtcCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function parsePrescriptionStage(prescription: unknown): number | null {
  if (!isRecord(prescription)
    || prescription.schemaVersion !== 1
    || prescription.generatorVersion !== BEGINNER_GENERATOR_VERSION
    || !Number.isInteger(prescription.stageIndex)
    || (prescription.stageIndex as number) < 0
    || (prescription.stageIndex as number) > 8
    || !Array.isArray(prescription.segments)
    || prescription.segments.length === 0) {
    return null;
  }
  const validSegments = prescription.segments.every((segment) => isRecord(segment)
    && (segment.type === 'walk' || segment.type === 'run')
    && isPositiveInteger(segment.durationSeconds));
  return validSegments ? prescription.stageIndex as number : null;
}

function isCurrentStageWorkout(workout: RecommendationWorkout, currentStage: number): boolean {
  if (workout.workoutType === 'rest') return false;
  const prescriptionStage = parsePrescriptionStage(workout.prescription);
  // Malformed required workouts stay in the cohort so they cannot disappear.
  return prescriptionStage === null || prescriptionStage === currentStage;
}

function compareWorkouts(a: RecommendationWorkout, b: RecommendationWorkout): number {
  if (a.scheduledDate !== b.scheduledDate) return a.scheduledDate < b.scheduledDate ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function timestampValue(value: Date | string): number {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(timestamp) ? Number.NEGATIVE_INFINITY : timestamp;
}

function compareLogs(a: RecommendationLog, b: RecommendationLog): number {
  const aUpdatedAt = timestampValue(a.updatedAt);
  const bUpdatedAt = timestampValue(b.updatedAt);
  if (aUpdatedAt !== bUpdatedAt) return aUpdatedAt < bUpdatedAt ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function isValidPrescription(
  prescription: BeginnerPrescription | null,
  stage: number,
  plannedDurationMinutes: number | null,
): boolean {
  const expected = buildBeginnerPrescription(BEGINNER_5K_CONFIG, stage);
  return plannedDurationMinutes === getPrescribedDurationMinutes(expected)
    && JSON.stringify(canonicalize(prescription)) === JSON.stringify(canonicalize(expected));
}

function isValidDistance(value: RecommendationLog['distanceKm']): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric >= 0;
}

function orderedUnique(reasonCodes: RecommendationReasonCode[]): RecommendationReasonCode[] {
  const present = new Set(reasonCodes);
  return REASON_PRECEDENCE.filter((reasonCode) => present.delete(reasonCode));
}

function expectedWorkoutType(stage: number): 'run_walk' | 'easy_run' {
  return stage < 6 ? 'run_walk' : 'easy_run';
}

function evaluation(
  workout: RecommendationWorkout,
  log: RecommendationLog | null,
  currentStage: number,
): CohortEvaluationRecord {
  const base = {
    workoutId: workout.id,
    logId: log?.id ?? null,
    scheduledDate: workout.scheduledDate,
    weekNumber: workout.weekNumber,
    dayIndex: workout.dayIndex,
    plannedDurationMinutes: workout.plannedDurationMinutes,
  };
  const result = (kind: CohortEvaluation, reasonCodes: RecommendationReasonCode[]): CohortEvaluationRecord => ({
    ...base,
    evaluation: kind,
    reasonCodes: orderedUnique(reasonCodes),
  });

  const plannedDuration = workout.plannedDurationMinutes;
  const invalidWorkout = !isValidPrescription(workout.prescription, currentStage, plannedDuration);
  if (!log) {
    return result('unknown', [invalidWorkout ? 'IMPLAUSIBLE_DATA' : 'MISSING_WORKOUT_LOG']);
  }
  if (log.outcomeVersion !== 1) {
    return result('unknown', [log.outcomeVersion === 0 ? 'LEGACY_LOG' : 'IMPLAUSIBLE_DATA']);
  }

  // Medical evidence outranks incomplete or implausible adaptation data.
  const medicalReasons: RecommendationReasonCode[] = [];
  if (log.painFlag === true) medicalReasons.push('PAIN_FLAG');
  if (log.illnessFlag === true) medicalReasons.push('ILLNESS_FLAG');
  if (log.outcome === 'skipped' && (log.skipReason === 'injury' || log.skipReason === 'illness')) {
    medicalReasons.push('INJURY_ILLNESS_SKIP');
  }
  if (medicalReasons.length > 0) return result('stop', medicalReasons);

  if (typeof log.painFlag !== 'boolean' || typeof log.illnessFlag !== 'boolean') {
    return result('unknown', ['INCOMPLETE_CHECK_IN']);
  }
  if (log.outcome !== 'completed' && log.outcome !== 'partial' && log.outcome !== 'skipped') {
    return result('unknown', ['INCOMPLETE_CHECK_IN']);
  }
  if (invalidWorkout || plannedDuration === null) return result('unknown', ['IMPLAUSIBLE_DATA']);
  if (!isUtcCalendarDate(log.date) || log.date !== workout.scheduledDate || !isValidDistance(log.distanceKm)) {
    return result('unknown', ['IMPLAUSIBLE_DATA']);
  }

  if (log.outcome === 'skipped') {
    if (log.skipReason !== 'schedule' && log.skipReason !== 'fatigue'
      && log.skipReason !== 'weather' && log.skipReason !== 'other') {
      return result('unknown', ['INCOMPLETE_CHECK_IN']);
    }
    if (log.durationMinutes !== 0) return result('unknown', ['IMPLAUSIBLE_DATA']);
    const runFields = [
      log.perceivedEffort,
      log.soreness,
      log.extraWalkBreaks,
      log.actualWorkoutType,
    ];
    if (runFields.some((value) => value === undefined)) return result('unknown', ['INCOMPLETE_CHECK_IN']);
    if (runFields.some((value) => value !== null)) return result('unknown', ['IMPLAUSIBLE_DATA']);
    if (log.distanceKm !== null && log.distanceKm !== undefined && Number(log.distanceKm) !== 0) {
      return result('unknown', ['IMPLAUSIBLE_DATA']);
    }
    return result('unknown', ['ORDINARY_SKIP']);
  }

  const required = [
    log.durationMinutes,
    log.perceivedEffort,
    log.soreness,
    log.extraWalkBreaks,
    log.actualWorkoutType,
  ];
  if (required.some((value) => value === null || value === undefined)) {
    return result('unknown', ['INCOMPLETE_CHECK_IN']);
  }
  if (!isPositiveInteger(log.durationMinutes)
    || !isIntegerInRange(log.perceivedEffort, 1, 10)
    || !isIntegerInRange(log.soreness, 0, 10)
    || !isIntegerInRange(log.extraWalkBreaks, 0, 20)
    || (log.actualWorkoutType !== 'run_walk' && log.actualWorkoutType !== 'easy_run')
    || log.skipReason !== null) {
    return result('unknown', ['IMPLAUSIBLE_DATA']);
  }

  const durationAtTarget = log.durationMinutes * 100 >= plannedDuration * 90;
  if (log.actualWorkoutType !== expectedWorkoutType(currentStage)) {
    return result('unknown', ['WORKOUT_TYPE_MISMATCH']);
  }

  const redReasons: RecommendationReasonCode[] = [];
  if (log.perceivedEffort >= 7) redReasons.push('HIGH_RPE');
  if (log.soreness >= 7) redReasons.push('HIGH_SORENESS');
  if (redReasons.length > 0) return result('red', redReasons);

  const amberReasons: RecommendationReasonCode[] = [];
  if (log.outcome === 'partial') amberReasons.push('PARTIAL_OUTCOME');
  if (log.perceivedEffort >= 5 && log.perceivedEffort <= 6) amberReasons.push('AMBER_RPE');
  if (log.soreness >= 4 && log.soreness <= 6) amberReasons.push('AMBER_SORENESS');
  if (log.extraWalkBreaks > 0) amberReasons.push('EXTRA_WALK_BREAKS');
  if (log.outcome === 'completed' && !durationAtTarget) amberReasons.push('DURATION_BELOW_TARGET');
  if (amberReasons.length > 0) return result('amber', amberReasons);

  return result('green', ['GREEN_SESSION']);
}

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) normalized[key] = canonicalize(value[key]);
    }
    return normalized;
  }
  return value;
}

function workoutState(workout: RecommendationWorkout): RecommendationWorkoutState {
  return {
    workoutType: workout.workoutType,
    plannedDurationMinutes: workout.plannedDurationMinutes,
    prescription: workout.prescription,
  };
}

function buildFutureWorkoutDiff(
  input: RecommendationInput,
  action: RecommendationAction,
  proposedStage: number,
): FutureWorkoutDiffEntry[] {
  const applyStage = action === 'progress' || action === 'reduce';
  return input.workouts
    .filter((workout) => isUtcCalendarDate(workout.scheduledDate) && workout.scheduledDate > input.asOfDate)
    .sort(compareWorkouts)
    .map((workout) => {
      const current = workoutState(workout);
      let proposed = current;
      if (applyStage && workout.workoutType !== 'rest') {
        const prescription = buildBeginnerPrescription(input.plan.rulesSnapshot, proposedStage);
        proposed = {
          workoutType: expectedWorkoutType(proposedStage),
          plannedDurationMinutes: getPrescribedDurationMinutes(prescription),
          prescription,
        };
      }
      return {
        id: workout.id,
        scheduledDate: workout.scheduledDate,
        weekNumber: workout.weekNumber,
        dayIndex: workout.dayIndex,
        current,
        proposed,
        changed: JSON.stringify(canonicalize(current)) !== JSON.stringify(canonicalize(proposed)),
      };
    });
}

function fingerprint(input: RecommendationInput, result: Omit<RecommendationResult, 'fingerprint'>, sourceLogIds: string[]): string {
  const logById = new Map(input.logs.map((log) => [log.id, log]));
  const payload = {
    plan: {
      id: input.plan.id,
      generatorVersion: input.plan.generatorVersion,
      scheduleVersion: input.plan.scheduleVersion,
      currentStage: input.plan.currentStage,
      updatedAt: input.plan.updatedAt,
    },
    rulesVersion: RECOMMENDATION_RULES_VERSION,
    rulesSnapshot: input.plan.rulesSnapshot,
    asOfDate: input.asOfDate,
    sourceWorkouts: result.sourceWorkoutIds.map((id) =>
      input.workouts.find((candidate) => candidate.id === id)!),
    sourceLogs: sourceLogIds.map((id) => logById.get(id) ?? { id }),
    safetyLock: input.activeSafetyLock ?? null,
    result,
  };
  return createHash('sha256').update(JSON.stringify(canonicalize(payload)), 'utf8').digest('hex');
}

/** Pure, read-only decision engine. Inputs are never mutated. */
export function buildRecommendation(input: RecommendationInput): RecommendationResult {
  if (!isSupportedBeginnerPlan(input.plan)
    || !Number.isInteger(input.plan.scheduleVersion)
    || input.plan.scheduleVersion < 1) {
    throw new Error('Recommendation requires a supported beginner plan and schedule version');
  }
  if (!isUtcCalendarDate(input.asOfDate)) {
    throw new Error('asOfDate must be a valid UTC YYYY-MM-DD date');
  }

  const currentStage = input.plan.currentStage;
  const cohort = input.workouts
    .filter((workout) => isCurrentStageWorkout(workout, currentStage)
      && isUtcCalendarDate(workout.scheduledDate)
      && workout.scheduledDate <= input.asOfDate)
    .sort(compareWorkouts)
    .slice(-3);

  const logsByWorkout = new Map<string, RecommendationLog[]>();
  for (const log of input.logs) {
    if (!log.planWorkoutId) continue;
    const linked = logsByWorkout.get(log.planWorkoutId) ?? [];
    linked.push(log);
    logsByWorkout.set(log.planWorkoutId, linked);
  }
  for (const linked of logsByWorkout.values()) linked.sort(compareLogs);

  const cohortEvaluations = cohort.map((workout) => evaluation(
    workout,
    logsByWorkout.get(workout.id)?.at(-1) ?? null,
    currentStage,
  ));
  const sourceWorkoutIds = cohort.map((workout) => workout.id);
  const sourceLogIds = cohortEvaluations
    .map((record) => record.logId)
    .filter((id): id is string => id !== null);
  if (input.activeSafetyLock?.sourceLogId && !sourceLogIds.includes(input.activeSafetyLock.sourceLogId)) {
    sourceLogIds.push(input.activeSafetyLock.sourceLogId);
  }

  const stopEvaluations = cohortEvaluations.filter((record) => record.evaluation === 'stop');
  const unknownEvaluations = cohortEvaluations.filter((record) => record.evaluation === 'unknown');
  const redEvaluations = cohortEvaluations.filter((record) => record.evaluation === 'red');
  const amberEvaluations = cohortEvaluations.filter((record) => record.evaluation === 'amber');
  const safetyLocked = Boolean(input.activeSafetyLock) || stopEvaluations.length > 0;

  let action: RecommendationAction;
  let proposedStage = currentStage;
  let reasonCodes: RecommendationReasonCode[];

  if (input.activeSafetyLock || stopEvaluations.length > 0) {
    action = 'stop';
    reasonCodes = [
      ...(input.activeSafetyLock ? ['ACTIVE_SAFETY_LOCK' as const] : []),
      ...stopEvaluations.flatMap((record) => record.reasonCodes),
    ];
  } else if (cohortEvaluations.length < 3 || unknownEvaluations.length > 0) {
    action = 'hold';
    reasonCodes = [
      ...(cohortEvaluations.length < 3 ? ['INSUFFICIENT_COHORT' as const] : []),
      ...unknownEvaluations.flatMap((record) => record.reasonCodes),
    ];
  } else if (redEvaluations.length > 0) {
    action = 'reduce';
    proposedStage = Math.max(0, currentStage - 1);
    reasonCodes = redEvaluations.flatMap((record) => record.reasonCodes);
  } else if (cohortEvaluations.some((record, index) => index > 0
    && record.evaluation === 'amber'
    && cohortEvaluations[index - 1]?.evaluation === 'amber')) {
    action = 'reduce';
    proposedStage = Math.max(0, currentStage - 1);
    reasonCodes = ['CONSECUTIVE_AMBER'];
  } else if (amberEvaluations.length > 0) {
    action = 'repeat';
    reasonCodes = amberEvaluations.flatMap((record) => record.reasonCodes);
  } else if (currentStage === 8) {
    action = 'hold';
    reasonCodes = ['THREE_GREEN_SESSIONS', 'GOAL_STAGE_REACHED'];
  } else {
    action = 'progress';
    proposedStage = currentStage + 1;
    reasonCodes = ['THREE_GREEN_SESSIONS'];
  }

  if (action === 'reduce' && currentStage === 0) {
    reasonCodes.push('STAGE_ZERO_FLOOR', 'REST_RECOMMENDED');
  }

  const resultWithoutFingerprint: Omit<RecommendationResult, 'fingerprint'> = {
    action,
    reasonCodes: orderedUnique(reasonCodes),
    canApply: false,
    safetyLocked,
    currentStage,
    proposedStage,
    rulesVersion: RECOMMENDATION_RULES_VERSION,
    expectedScheduleVersion: input.plan.scheduleVersion,
    asOfDate: input.asOfDate,
    sourceWorkoutIds,
    sourceLogIds,
    cohortEvaluations,
    futureWorkoutDiff: buildFutureWorkoutDiff(input, action, proposedStage),
  };

  return {
    ...resultWithoutFingerprint,
    fingerprint: fingerprint(input, resultWithoutFingerprint, sourceLogIds),
  };
}
