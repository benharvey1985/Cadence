import { createHash } from 'node:crypto';
import type { BeginnerPrescription, BeginnerPlanConfig, IntermediatePlanConfig, AdvancedPlanConfig } from '../db/schema/plan-templates';
import {
  BEGINNER_5K_CONFIG,
  BEGINNER_GENERATOR_VERSION,
  buildBeginnerPrescription,
  buildBeginnerSchedule,
  getPrescribedDurationMinutes,
  isSupportedBeginnerPlan,
  type SupportedBeginnerPlan,
} from './beginner-plan';
import {
  INTERMEDIATE_GENERATOR_VERSION,
  isIntermediatePlanConfig,
} from './intermediate-plan';
import {
  ADVANCED_GENERATOR_VERSION,
  isAdvancedPlanConfig,
} from './advanced-plan';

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
  status: string;
  scheduleVersion: number;
  updatedAt: Date | string;
  generatorVersion: string;
  rulesSnapshot: unknown;
  experienceLevel: string | null;
};

export type SupportedPlanConfig = BeginnerPlanConfig | IntermediatePlanConfig | AdvancedPlanConfig;

function getCohortWindowSessions(plan: RecommendationPlan): number {
  const rules = plan.rulesSnapshot as SupportedPlanConfig | undefined;
  if (!rules) return 3;
  if (isIntermediatePlanConfig(rules)) return rules.cohortWindowSessions ?? 4;
  if (isAdvancedPlanConfig(rules)) return rules.cohortWindowSessions ?? 5;
  return 3;
}

export function isSupportedPlan(plan: RecommendationPlan): boolean {
  const rules = plan.rulesSnapshot;
  if (isSupportedBeginnerPlan(plan)) return true;
  if (rules && typeof rules === 'object' && rules !== null) {
    const r = rules as Record<string, unknown>;
    if (isIntermediatePlanConfig(r)) return true;
    if (isAdvancedPlanConfig(r)) return true;
  }
  return false;
}

export interface RecommendationWorkout {
  id: string;
  dayIndex: number;
  weekNumber: number;
  scheduledDate: string;
  plannedDurationMinutes: number | null;
  prescription: BeginnerPrescription | null;
  workoutType: string;
  description?: string | null;
  distanceKm: string | null;
  paceTarget: string | null;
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
  serverDate?: string;
  appliedEvidenceFingerprints: string[];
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
  description: string | null;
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

export type RecommendationApplyBlocker =
  | 'ACTION_NOT_APPLICABLE'
  | 'PLAN_NOT_ACTIVE'
  | 'SAFETY_LOCK'
  | 'AS_OF_DATE_MISMATCH'
  | 'NO_FUTURE_WEEKS'
  | 'FUTURE_WORKOUT_LOGS'
  | 'EVIDENCE_ALREADY_APPLIED';

type RecommendationWithoutFingerprints = Omit<
  RecommendationResult,
  'fingerprint' | 'previewFingerprint' | 'evidenceFingerprint'
>;

export interface RecommendationResult {
  action: RecommendationAction;
  reasonCodes: RecommendationReasonCode[];
  canApply: boolean;
  applyBlockers: RecommendationApplyBlocker[];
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
  evidenceFingerprint: string;
  previewFingerprint: string;
  /** @deprecated Use previewFingerprint. Retained for existing preview clients. */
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

/** UTC week containing asOfDate, relative to the plan's Sunday start date. */
export function getCurrentWeek(planStartDate: string, asOfDate: string): number {
  if (!isUtcCalendarDate(planStartDate) || !isUtcCalendarDate(asOfDate)) {
    throw new Error('plan.startDate and asOfDate must be valid UTC YYYY-MM-DD dates');
  }
  const start = Date.parse(`${planStartDate}T00:00:00.000Z`);
  const asOf = Date.parse(`${asOfDate}T00:00:00.000Z`);
  return Math.max(0, Math.floor((asOf - start) / (7 * 24 * 60 * 60 * 1000)) + 1);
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
  if (required.some((value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === ''))) {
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

function evaluateIntermediateAdvanced(
  workout: RecommendationWorkout,
  log: RecommendationLog | null,
  _currentStage: number,
  _plan: RecommendationPlan,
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

  const plannedDistance = typeof workout.distanceKm === 'string' ? parseFloat(workout.distanceKm) : null;
  const hasDistance = plannedDistance !== null && !Number.isNaN(plannedDistance);
  const hasPaceTarget = workout.paceTarget !== null && workout.paceTarget !== undefined;

  if (!log) {
    return result('unknown', [hasDistance || hasPaceTarget ? 'IMPLAUSIBLE_DATA' : 'MISSING_WORKOUT_LOG']);
  }
  if (log.outcomeVersion !== 1) {
    return result('unknown', [log.outcomeVersion === 0 ? 'LEGACY_LOG' : 'IMPLAUSIBLE_DATA']);
  }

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
  if (!isUtcCalendarDate(log.date) || log.date !== workout.scheduledDate || !isValidDistance(log.distanceKm)) {
    return result('unknown', ['IMPLAUSIBLE_DATA']);
  }

  if (log.outcome === 'skipped') {
    if (log.skipReason !== 'schedule' && log.skipReason !== 'fatigue'
      && log.skipReason !== 'weather' && log.skipReason !== 'other') {
      return result('unknown', ['INCOMPLETE_CHECK_IN']);
    }
    if (log.durationMinutes !== 0) return result('unknown', ['IMPLAUSIBLE_DATA']);
    return result('unknown', ['ORDINARY_SKIP']);
  }

  const required = [
    log.durationMinutes,
    log.perceivedEffort,
    log.soreness,
    log.actualWorkoutType,
  ];
  if (required.some((value) => value === null || value === undefined)) {
    return result('unknown', ['INCOMPLETE_CHECK_IN']);
  }
  if (!isPositiveInteger(log.durationMinutes)
    || !isIntegerInRange(log.perceivedEffort, 1, 10)
    || !isIntegerInRange(log.soreness, 0, 10)
    || log.actualWorkoutType === null
    || !['easy_run', 'tempo', 'interval', 'long_run', 'rest'].includes(log.actualWorkoutType)) {
    return result('unknown', ['IMPLAUSIBLE_DATA']);
  }

  // Distance/pace adherence for non-beginner plans
  const distanceAdherence = hasDistance && log.distanceKm !== null
    ? Number(log.distanceKm) / plannedDistance!
    : 1.0;
  const distanceKmValue = log.distanceKm !== null ? String(log.distanceKm) : '0';
  const paceAdherence = hasPaceTarget && log.distanceKm !== null && log.durationMinutes
    ? (log.durationMinutes * 60) / (Number(distanceKmValue) * 1000) // placeholder for pace check
    : 1.0;

  const redReasons: RecommendationReasonCode[] = [];
  const amberReasons: RecommendationReasonCode[] = [];

  if (distanceAdherence < 0.7) redReasons.push('WORKOUT_TYPE_MISMATCH');
  if (log.perceivedEffort >= 8) redReasons.push('HIGH_RPE');
  if (log.soreness >= 7) redReasons.push('HIGH_SORENESS');

  if (distanceAdherence < 0.9) amberReasons.push('PARTIAL_OUTCOME');
  if (log.perceivedEffort >= 6) amberReasons.push('AMBER_RPE');
  if (log.soreness >= 4) amberReasons.push('AMBER_SORENESS');

  if (redReasons.length > 0) return result('red', redReasons);
  if (amberReasons.length > 0) return result('amber', amberReasons);

  return result('green', ['GREEN_SESSION']);
}

function evaluationDispatch(
  workout: RecommendationWorkout,
  log: RecommendationLog | null,
  currentStage: number,
  plan: RecommendationPlan,
): CohortEvaluationRecord {
  const genVersion = plan.generatorVersion;
  if (genVersion.startsWith('beginner')) {
    return evaluation(workout, log, currentStage);
  }
  if (genVersion.startsWith('intermediate') || genVersion.startsWith('advanced')) {
    return evaluateIntermediateAdvanced(workout, log, currentStage, plan);
  }
  // Legacy plans fall through to beginner evaluation
  return evaluation(workout, log, currentStage);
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
    description: workout.description ?? null,
    plannedDurationMinutes: workout.plannedDurationMinutes,
    prescription: workout.prescription,
  };
}

function buildFutureWorkoutDiff(
  input: RecommendationInput,
  action: RecommendationAction,
  proposedStage: number,
  currentWeek: number,
): FutureWorkoutDiffEntry[] {
  const genVersion = input.plan.generatorVersion;
  const isBeginner = genVersion === BEGINNER_GENERATOR_VERSION;

  const proposedWorkouts = isBeginner && (action === 'progress' || action === 'repeat' || action === 'reduce')
    ? buildBeginnerSchedule(1, input.plan.rulesSnapshot, proposedStage)[0]!.workouts
    : null;
  return input.workouts
    .filter((workout) => Number.isInteger(workout.weekNumber)
      && workout.weekNumber > currentWeek
      && isUtcCalendarDate(workout.scheduledDate))
    .sort(compareWorkouts)
    .map((workout) => {
      const current = workoutState(workout);
      let proposed = current;
      const proposedWorkout = proposedWorkouts?.[workout.dayIndex];
      if (proposedWorkout) {
        proposed = {
          workoutType: proposedWorkout.workoutType,
          description: proposedWorkout.description,
          plannedDurationMinutes: proposedWorkout.plannedDurationMinutes,
          prescription: proposedWorkout.prescription,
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

function evidenceFingerprint(
  input: RecommendationInput,
  result: RecommendationWithoutFingerprints,
  sourceLogIds: string[],
): string {
  const logById = new Map(input.logs.map((log) => [log.id, log]));
  const payload = {
    rulesVersion: RECOMMENDATION_RULES_VERSION,
    plan: {
      id: input.plan.id,
      currentStage: input.plan.currentStage,
    },
    sourceWorkouts: result.sourceWorkoutIds.map((id) =>
      input.workouts.find((candidate) => candidate.id === id)!),
    sourceLogs: sourceLogIds.map((id) => logById.get(id) ?? { id }),
    safetyLock: input.activeSafetyLock ?? null,
  };
  return createHash('sha256').update(JSON.stringify(canonicalize(payload)), 'utf8').digest('hex');
}

function previewFingerprint(
  input: RecommendationInput,
  result: RecommendationWithoutFingerprints & { evidenceFingerprint: string },
  sourceLogIds: string[],
): string {
  const logById = new Map(input.logs.map((log) => [log.id, log]));
  const payload = {
    plan: {
      id: input.plan.id,
      status: input.plan.status,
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
  if (!isSupportedPlan(input.plan)
    || !Number.isInteger(input.plan.scheduleVersion)
    || input.plan.scheduleVersion < 1) {
    throw new Error('Recommendation requires a supported plan and schedule version');
  }
  if (!isUtcCalendarDate(input.asOfDate)) {
    throw new Error('asOfDate must be a valid UTC YYYY-MM-DD date');
  }
  const serverDate = input.serverDate ?? input.asOfDate;
  if (!isUtcCalendarDate(serverDate)) {
    throw new Error('serverDate must be a valid UTC YYYY-MM-DD date');
  }
  if (typeof input.plan.startDate !== 'string') {
    throw new Error('Recommendation requires a plan startDate');
  }

  const currentWeek = getCurrentWeek(input.plan.startDate, input.asOfDate);
  const currentStage = input.plan.currentStage;
  const cohortWindow = getCohortWindowSessions(input.plan);
  const cohort = input.workouts
    .filter((workout) => isCurrentStageWorkout(workout, currentStage)
      && isUtcCalendarDate(workout.scheduledDate)
      && workout.scheduledDate <= input.asOfDate)
    .sort(compareWorkouts)
    .slice(-cohortWindow);

  const logsByWorkout = new Map<string, RecommendationLog[]>();
  for (const log of input.logs) {
    if (!log.planWorkoutId) continue;
    const linked = logsByWorkout.get(log.planWorkoutId) ?? [];
    linked.push(log);
    logsByWorkout.set(log.planWorkoutId, linked);
  }
  for (const linked of logsByWorkout.values()) linked.sort(compareLogs);

  const cohortEvaluations = cohort.map((workout) => evaluationDispatch(
    workout,
    logsByWorkout.get(workout.id)?.at(-1) ?? null,
    currentStage,
    input.plan,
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
  const minCohort = getCohortWindowSessions(input.plan);

  let action: RecommendationAction;
  let proposedStage = currentStage;
  let reasonCodes: RecommendationReasonCode[];
  const genVersion = input.plan.generatorVersion;
  const isBeginner = genVersion === BEGINNER_GENERATOR_VERSION;
  const maxStage = isBeginner ? 8 : 99; // non-beginner plans don't have a fixed goal stage

  if (input.activeSafetyLock || stopEvaluations.length > 0) {
    action = 'stop';
    reasonCodes = [
      ...(input.activeSafetyLock ? ['ACTIVE_SAFETY_LOCK' as const] : []),
      ...stopEvaluations.flatMap((record) => record.reasonCodes),
    ];
  } else if (cohortEvaluations.length < minCohort || unknownEvaluations.length > 0) {
    action = 'hold';
    reasonCodes = [
      ...(cohortEvaluations.length < minCohort ? ['INSUFFICIENT_COHORT' as const] : []),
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
  } else if (isBeginner && currentStage === 8) {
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

  const futureWorkoutDiff = buildFutureWorkoutDiff(input, action, proposedStage, currentWeek);
  const resultWithoutFingerprints: RecommendationWithoutFingerprints = {
    action,
    reasonCodes: orderedUnique(reasonCodes),
    canApply: false,
    applyBlockers: [],
    safetyLocked,
    currentStage,
    proposedStage,
    rulesVersion: RECOMMENDATION_RULES_VERSION,
    expectedScheduleVersion: input.plan.scheduleVersion,
    asOfDate: input.asOfDate,
    sourceWorkoutIds,
    sourceLogIds,
    cohortEvaluations,
    futureWorkoutDiff,
  };

  const evidence = evidenceFingerprint(input, resultWithoutFingerprints, sourceLogIds);
  const futureWorkoutIds = new Set(futureWorkoutDiff.map((workout) => workout.id));
  const applyBlockers: RecommendationApplyBlocker[] = [];
  if (action !== 'progress' && action !== 'repeat' && action !== 'reduce') {
    applyBlockers.push('ACTION_NOT_APPLICABLE');
  }
  if (input.plan.status !== 'active') applyBlockers.push('PLAN_NOT_ACTIVE');
  if (safetyLocked) applyBlockers.push('SAFETY_LOCK');
  if (input.asOfDate !== serverDate) applyBlockers.push('AS_OF_DATE_MISMATCH');
  if (futureWorkoutDiff.length === 0) applyBlockers.push('NO_FUTURE_WEEKS');
  if (input.logs.some((log) => log.planWorkoutId !== null && futureWorkoutIds.has(log.planWorkoutId))) {
    applyBlockers.push('FUTURE_WORKOUT_LOGS');
  }
  if (input.appliedEvidenceFingerprints.includes(evidence)) {
    applyBlockers.push('EVIDENCE_ALREADY_APPLIED');
  }

  const resultWithEvidence: RecommendationWithoutFingerprints & { evidenceFingerprint: string } = {
    ...resultWithoutFingerprints,
    canApply: applyBlockers.length === 0,
    applyBlockers,
    evidenceFingerprint: evidence,
  };
  const preview = previewFingerprint(input, resultWithEvidence, sourceLogIds);

  return {
    ...resultWithEvidence,
    previewFingerprint: preview,
    fingerprint: preview,
  };
}
