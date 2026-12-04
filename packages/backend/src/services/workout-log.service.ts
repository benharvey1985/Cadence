import { eq, and, inArray, isNull, between, asc, ne, sql } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { planWorkouts } from '../db/schema/plan-workouts';
import { planWeeks } from '../db/schema/plan-weeks';
import { plans } from '../db/schema/plans';
import { AppError } from '../middleware/error.middleware';
import { DashboardService } from './dashboard.service';
import {
  createWorkoutLogSchema,
  updateWorkoutLogSchema,
  type CreateWorkoutLogInput,
  type UpdateWorkoutLogInput,
  type WorkoutLogOutcome,
} from '../config/schemas';
import { isSupportedBeginnerPlan } from './beginner-plan';
import { getScheduledDate } from './plan-dates';
import { insertTombstones } from './sync-tombstone.service';
import {
  SafetyLockService,
  type DbTransaction,
  type SafetyLockReasonCode,
} from './safety-lock.service';

const CHECK_IN_FIELDS = [
  'skipReason',
  'soreness',
  'painFlag',
  'illnessFlag',
  'extraWalkBreaks',
  'actualWorkoutType',
] as const;

export interface WorkoutLogState {
  planWorkoutId?: string | null;
  date?: string;
  distanceKm?: number | null;
  durationMinutes?: number | null;
  outcome?: WorkoutLogOutcome | null;
  skipReason?: string | null;
  perceivedEffort?: number | null;
  soreness?: number | null;
  painFlag?: boolean | null;
  illnessFlag?: boolean | null;
  extraWalkBreaks?: number | null;
  actualWorkoutType?: string | null;
  notes?: string | null;
  heartRateAvg?: number | null;
  heartRateMax?: number | null;
  elevationGain?: number | null;
  temperature?: number | null;
  weatherConditions?: string | null;
  routeName?: string | null;
  shoes?: string | null;
}

export interface NormalizedWorkoutLogState extends WorkoutLogState {
  planWorkoutId: string | null;
  date: string;
  distanceKm: number | null;
  durationMinutes: number;
  outcome: WorkoutLogOutcome | null;
  outcomeVersion: 0 | 1;
  skipReason: string | null;
  perceivedEffort: number | null;
  soreness: number | null;
  painFlag: boolean | null;
  illnessFlag: boolean | null;
  extraWalkBreaks: number | null;
  actualWorkoutType: string | null;
  notes: string | null;
  heartRateAvg: number | null;
  heartRateMax: number | null;
  elevationGain: number | null;
  temperature: number | null;
  weatherConditions: string | null;
  routeName: string | null;
  shoes: string | null;
}

function invalid(message: string, details?: unknown): never {
  throw new AppError(400, 'INVALID_WORKOUT_LOG', message, details);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function mergeDefined(
  current: WorkoutLogState,
  patch: WorkoutLogState,
): WorkoutLogState {
  const merged = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) {
      (merged as Record<string, unknown>)[key] = value;
    }
  }
  return merged;
}

/** Validate and normalize the merged state used by both HTTP and sync writes. */
export function normalizeWorkoutLogState(
  input: WorkoutLogState,
  existing?: WorkoutLogState,
  existingOutcomeVersion = 0,
): NormalizedWorkoutLogState {
  const merged = mergeDefined(existing ?? {}, input);
  const outcome = merged.outcome ?? null;
  const outcomeVersion = outcome === null ? 0 : 1;

  if (existingOutcomeVersion === 1 && outcomeVersion === 0) {
    invalid('A V1 workout log cannot be downgraded to V0');
  }
  if (!isCalendarDate(merged.date)) {
    invalid('A valid workout date is required');
  }

  const planWorkoutId = merged.planWorkoutId ?? null;
  if (planWorkoutId !== null && !isUuid(planWorkoutId)) {
    invalid('A valid planWorkoutId is required');
  }

  const duration = merged.durationMinutes;
  if (!Number.isInteger(duration)) {
    invalid('A whole-number duration is required');
  }

  const normalized: NormalizedWorkoutLogState = {
    planWorkoutId,
    date: merged.date,
    distanceKm: merged.distanceKm ?? null,
    durationMinutes: duration as number,
    outcome,
    outcomeVersion,
    skipReason: merged.skipReason ?? null,
    perceivedEffort: merged.perceivedEffort ?? null,
    soreness: merged.soreness ?? null,
    painFlag: merged.painFlag ?? null,
    illnessFlag: merged.illnessFlag ?? null,
    extraWalkBreaks: merged.extraWalkBreaks ?? null,
    actualWorkoutType: merged.actualWorkoutType ?? null,
    notes: merged.notes ?? null,
    heartRateAvg: merged.heartRateAvg ?? null,
    heartRateMax: merged.heartRateMax ?? null,
    elevationGain: merged.elevationGain ?? null,
    temperature: merged.temperature ?? null,
    weatherConditions: merged.weatherConditions ?? null,
    routeName: merged.routeName ?? null,
    shoes: merged.shoes ?? null,
  };

  if (outcomeVersion === 0) {
    if (normalized.distanceKm === null || !Number.isFinite(normalized.distanceKm) || Number(normalized.distanceKm) <= 0) {
      invalid('Distance must be positive');
    }
    if (Number(normalized.durationMinutes) <= 0) {
      invalid('Duration must be positive');
    }
    for (const field of CHECK_IN_FIELDS) {
      normalized[field] = null;
    }
    normalized.outcome = null;
    return normalized;
  }

  if (!planWorkoutId) {
    invalid('planWorkoutId is required for V1 workout logs');
  }
  if (normalized.distanceKm !== null && (!Number.isFinite(normalized.distanceKm) || Number(normalized.distanceKm) < 0)) {
    invalid('Distance must be nonnegative');
  }
  if (typeof normalized.painFlag !== 'boolean' || typeof normalized.illnessFlag !== 'boolean') {
    invalid('painFlag and illnessFlag must be explicit booleans');
  }

  if (outcome === 'skipped') {
    if (Number(normalized.durationMinutes) !== 0) {
      invalid('Skipped workouts require zero duration');
    }
    if (
      typeof normalized.skipReason !== 'string'
      || !['schedule', 'fatigue', 'illness', 'injury', 'weather', 'other'].includes(normalized.skipReason)
    ) {
      invalid('A valid skipReason is required for skipped workouts');
    }
    normalized.perceivedEffort = null;
    normalized.soreness = null;
    normalized.extraWalkBreaks = null;
    normalized.actualWorkoutType = null;
    normalized.distanceKm = null;
    return normalized;
  }

  if (Number(normalized.durationMinutes) <= 0) {
    invalid('Completed and partial workouts require positive duration');
  }
  if (
    normalized.perceivedEffort === null
    || !Number.isInteger(normalized.perceivedEffort)
    || normalized.perceivedEffort < 1
    || normalized.perceivedEffort > 10
  ) {
    invalid('perceivedEffort must be an integer from 1 to 10');
  }
  if (
    normalized.soreness === null
    || !Number.isInteger(normalized.soreness)
    || normalized.soreness < 0
    || normalized.soreness > 10
  ) {
    invalid('soreness must be an integer from 0 to 10');
  }
  if (
    normalized.extraWalkBreaks === null
    || !Number.isInteger(normalized.extraWalkBreaks)
    || normalized.extraWalkBreaks < 0
    || normalized.extraWalkBreaks > 20
  ) {
    invalid('extraWalkBreaks must be an integer from 0 to 20');
  }
  if (
    normalized.actualWorkoutType !== 'run_walk'
    && normalized.actualWorkoutType !== 'easy_run'
  ) {
    invalid('actualWorkoutType must be run_walk or easy_run');
  }
  normalized.skipReason = null;
  return normalized;
}

function rowToState(row: typeof workoutLogs.$inferSelect): WorkoutLogState {
  return {
    planWorkoutId: row.planWorkoutId,
    date: row.date,
    distanceKm: row.distanceKm === null ? null : Number(row.distanceKm),
    durationMinutes: row.durationMinutes,
    outcome: (row.outcome as WorkoutLogOutcome | null),
    skipReason: row.skipReason,
    perceivedEffort: row.perceivedEffort,
    soreness: row.soreness,
    painFlag: row.painFlag,
    illnessFlag: row.illnessFlag,
    extraWalkBreaks: row.extraWalkBreaks,
    actualWorkoutType: row.actualWorkoutType,
    notes: row.notes,
    heartRateAvg: row.heartRateAvg,
    heartRateMax: row.heartRateMax,
    elevationGain: row.elevationGain,
    temperature: row.temperature,
    weatherConditions: row.weatherConditions,
    routeName: row.routeName,
    shoes: row.shoes,
  };
}

function databaseErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export function mapWorkoutLogDbError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  switch (databaseErrorCode(error)) {
    case '23505':
      return new AppError(409, 'DUPLICATE_WORKOUT_LOG', 'A log already exists for this planned workout');
    case '23514':
      return new AppError(400, 'INVALID_WORKOUT_LOG', 'Workout log violates a database check constraint');
    case '23503':
      return new AppError(400, 'INVALID_WORKOUT_REFERENCE', 'Workout log references an invalid record');
    case '55P03':
    case '40P01':
      return new AppError(409, 'PLAN_BUSY', 'Plan is busy; retry the request');
    default:
      return error;
  }
}

function parseCreate(input: CreateWorkoutLogInput): CreateWorkoutLogInput {
  const parsed = createWorkoutLogSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workout log', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

function parseUpdate(input: UpdateWorkoutLogInput): UpdateWorkoutLogInput {
  const parsed = updateWorkoutLogSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid workout log update', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

function safetyTransitionReason(
  previous: WorkoutLogState,
  next: NormalizedWorkoutLogState,
): SafetyLockReasonCode | null {
  if (next.outcome === 'skipped' && (next.skipReason === 'injury' || next.skipReason === 'illness')) {
    const alreadySkippedForSameReason = previous.outcome === 'skipped'
      && previous.skipReason === next.skipReason;
    if (!alreadySkippedForSameReason) return next.skipReason;
  }
  if (next.painFlag === true && previous.painFlag !== true) return 'pain';
  if (next.illnessFlag === true && previous.illnessFlag !== true) return 'illness';
  return null;
}

function logValues(userId: string, state: NormalizedWorkoutLogState, now: Date) {
  return {
    userId,
    planWorkoutId: state.planWorkoutId,
    date: state.date,
    distanceKm: state.distanceKm === null ? null : String(state.distanceKm),
    durationMinutes: state.durationMinutes,
    outcome: state.outcome,
    outcomeVersion: state.outcomeVersion,
    skipReason: state.skipReason,
    perceivedEffort: state.perceivedEffort,
    soreness: state.soreness,
    painFlag: state.painFlag,
    illnessFlag: state.illnessFlag,
    extraWalkBreaks: state.extraWalkBreaks,
    actualWorkoutType: state.actualWorkoutType,
    notes: state.notes,
    heartRateAvg: state.heartRateAvg,
    heartRateMax: state.heartRateMax,
    elevationGain: state.elevationGain,
    temperature: state.temperature,
    weatherConditions: state.weatherConditions,
    routeName: state.routeName,
    shoes: state.shoes,
    createdAt: now,
    updatedAt: now,
  };
}

export class WorkoutLogService {
  static async create(userId: string, input: CreateWorkoutLogInput, clientId?: string) {
    try {
      return await db.transaction((tx) => this.createInTransaction(tx, userId, input, clientId));
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }
  }

  /** Shared by HTTP and the atomic sync transaction. */
  static async createInTransaction(
    tx: DbTransaction,
    userId: string,
    input: CreateWorkoutLogInput,
    clientId?: string,
  ) {
    await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
    const parsed = parseCreate(input);
    const state = normalizeWorkoutLogState(parsed);
    const planId = state.planWorkoutId
      ? await this.validatePlannedLog(tx, userId, state.planWorkoutId, state.date)
      : null;

    const now = new Date();
    let log: typeof workoutLogs.$inferSelect;
    try {
      [log] = await tx.insert(workoutLogs).values({
        ...logValues(userId, state, now),
        ...(clientId !== undefined && { id: clientId }),
      }).returning();
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }

    // Feed entries are produced here so HTTP create and sync push both get one.
    // privacy must be explicit: the column defaults to 'private', which the feed filters out.
    await tx.insert(activityEntries).values({
      userId,
      workoutLogId: log.id,
      privacy: 'public',
    });

    if (planId) {
      await SafetyLockService.activateForLog(
        tx,
        planId,
        log.id,
        safetyTransitionReason({}, state),
      );
    }

    return log;
  }

  static async update(id: string, userId: string, input: UpdateWorkoutLogInput) {
    try {
      return await db.transaction((tx) => this.updateInTransaction(tx, id, userId, input));
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }
  }

  /** Shared by HTTP and the atomic sync transaction. */
  static async updateInTransaction(
    tx: DbTransaction,
    id: string,
    userId: string,
    input: UpdateWorkoutLogInput,
  ) {
    await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);
    const parsed = parseUpdate(input);
    const [initial] = await tx.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .limit(1);

    if (!initial) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }

    // Every planned-log mutation takes the plan lock before the log lock.
    // A free-form log that is being linked also locks its destination plan.
    const targetPlanWorkoutId = initial.planWorkoutId !== null
      ? initial.planWorkoutId
      : parsed.planWorkoutId ?? null;
    if (targetPlanWorkoutId !== null) {
      await this.lockPlanForWorkout(tx, userId, targetPlanWorkoutId);
    }

    const [existing] = await tx.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .limit(1)
      .for('update');

    if (!existing) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }
    if (existing.planWorkoutId !== initial.planWorkoutId) {
      throw new AppError(409, 'WORKOUT_LOG_CHANGED', 'Workout log plan linkage changed during update');
    }

    if (
      existing.planWorkoutId !== null
      && parsed.planWorkoutId !== undefined
      && parsed.planWorkoutId !== existing.planWorkoutId
    ) {
      throw new AppError(400, 'PLAN_WORKOUT_IMMUTABLE', 'planWorkoutId cannot be unlinked or changed');
    }
    if (existing.outcomeVersion === 1 && parsed.date !== undefined && parsed.date !== existing.date) {
      throw new AppError(400, 'WORKOUT_DATE_IMMUTABLE', 'V1 workout date cannot be changed');
    }

    const previous = rowToState(existing);
    const state = normalizeWorkoutLogState(parsed, previous, existing.outcomeVersion);
    const planId = state.planWorkoutId
      ? await this.validatePlannedLog(tx, userId, state.planWorkoutId, state.date, id)
      : null;

    let log: typeof workoutLogs.$inferSelect;
    try {
      [log] = await tx.update(workoutLogs)
        .set({
          userId,
          planWorkoutId: state.planWorkoutId,
          date: state.date,
          distanceKm: state.distanceKm === null ? null : String(state.distanceKm),
          durationMinutes: state.durationMinutes,
          outcome: state.outcome,
          outcomeVersion: state.outcomeVersion,
          skipReason: state.skipReason,
          perceivedEffort: state.perceivedEffort,
          soreness: state.soreness,
          painFlag: state.painFlag,
          illnessFlag: state.illnessFlag,
          extraWalkBreaks: state.extraWalkBreaks,
          actualWorkoutType: state.actualWorkoutType,
          notes: state.notes,
          heartRateAvg: state.heartRateAvg,
          heartRateMax: state.heartRateMax,
          elevationGain: state.elevationGain,
          temperature: state.temperature,
          weatherConditions: state.weatherConditions,
          routeName: state.routeName,
          shoes: state.shoes,
          updatedAt: new Date(),
        })
        .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
        .returning();
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }

    if (!log) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }

    if (planId) {
      await SafetyLockService.activateForLog(
        tx,
        planId,
        log.id,
        safetyTransitionReason(previous, state),
      );
    }

    return log;
  }

  private static async lockPlanForWorkout(
    tx: DbTransaction,
    userId: string,
    planWorkoutId: string,
  ) {
    const [owned] = await tx.select({ planId: plans.id })
      .from(planWorkouts)
      .innerJoin(planWeeks, eq(planWeeks.id, planWorkouts.planWeekId))
      .innerJoin(plans, and(eq(plans.id, planWeeks.planId), eq(plans.userId, userId)))
      .where(eq(planWorkouts.id, planWorkoutId))
      .limit(1);

    if (!owned) {
      throw new AppError(400, 'PLAN_WORKOUT_NOT_FOUND', 'Planned workout does not belong to user');
    }

    return SafetyLockService.lockPlanRow(tx, owned.planId, userId);
  }

  private static async validatePlannedLog(
    tx: DbTransaction,
    userId: string,
    planWorkoutId: string,
    date: string,
    excludeLogId?: string,
  ): Promise<string> {
    const [owned] = await tx.select({ workout: planWorkouts, week: planWeeks, plan: plans })
      .from(planWorkouts)
      .innerJoin(planWeeks, eq(planWeeks.id, planWorkouts.planWeekId))
      .innerJoin(plans, and(eq(plans.id, planWeeks.planId), eq(plans.userId, userId)))
      .where(eq(planWorkouts.id, planWorkoutId))
      .limit(1);

    if (!owned) {
      throw new AppError(400, 'PLAN_WORKOUT_NOT_FOUND', 'Planned workout does not belong to user');
    }

    // This lock serializes duplicate checks and safety-lock transitions per plan.
    const plan = await SafetyLockService.lockPlanRow(tx, owned.plan.id, userId);

    if (isSupportedBeginnerPlan(plan)) {
      const scheduledDate = getScheduledDate(plan, owned.week.weekNumber, owned.workout.dayIndex);
      if (date !== scheduledDate) {
        throw new AppError(
          400,
          'WORKOUT_DATE_MISMATCH',
          `Workout date must match the scheduled date (${scheduledDate})`,
        );
      }
    }

    const [duplicate] = await tx.select({ id: workoutLogs.id })
      .from(workoutLogs)
      .where(and(
        eq(workoutLogs.planWorkoutId, planWorkoutId),
        ...(excludeLogId !== undefined ? [ne(workoutLogs.id, excludeLogId)] : []),
      ))
      .limit(1);

    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_WORKOUT_LOG', 'A log already exists for this planned workout');
    }

    return plan.id;
  }

  static async delete(id: string, userId: string) {
    try {
      await db.transaction((tx) => this.deleteInTransaction(tx, id, userId));
    } catch (error) {
      throw mapWorkoutLogDbError(error);
    }
  }

  /**
   * Shared by HTTP delete and sync push. `ignoreMissing` turns a missing or
   * foreign id into `false` so a repeated push delete is a no-op (WatermelonDB
   * contract); a changed plan linkage still rejects with 409.
   */
  static async deleteInTransaction(
    tx: DbTransaction,
    id: string,
    userId: string,
    options: { ignoreMissing?: boolean } = {},
  ): Promise<boolean> {
    const ignoreMissing = options.ignoreMissing ?? false;
    const notFound = () => {
      if (ignoreMissing) return false;
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    };

    await tx.execute(sql`SET LOCAL lock_timeout = '2s'`);

    const [initial] = await tx.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .limit(1);

    if (!initial) return notFound();

    // Match apply and PlanService.delete: plan row first, log row second.
    // The active safety lock is deliberately never cleared here.
    if (initial.planWorkoutId !== null) {
      await this.lockPlanForWorkout(tx, userId, initial.planWorkoutId);
    }

    // The FK is ON DELETE SET NULL, so deleting only the log would leave a
    // ghost feed entry pointing at nothing.
    await tx.delete(activityEntries).where(eq(activityEntries.workoutLogId, id));

    const [existing] = await tx.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .limit(1)
      .for('update');

    if (!existing) return notFound();
    if (existing.planWorkoutId !== initial.planWorkoutId) {
      throw new AppError(409, 'WORKOUT_LOG_CHANGED', 'Workout log plan linkage changed during delete');
    }

    // Same transaction as the hard delete: a rollback removes both, so a
    // tombstone can never describe a live row.
    await insertTombstones(tx, userId, [{ table: 'workout_logs', id }]);

    const [deleted] = await tx.delete(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)))
      .returning();

    if (!deleted) return notFound();

    return true;
  }

  static async getById(id: string, userId: string) {
    const [log] = await db.select()
      .from(workoutLogs)
      .where(and(eq(workoutLogs.id, id), eq(workoutLogs.userId, userId)));

    if (!log) {
      throw new AppError(404, 'WORKOUT_LOG_NOT_FOUND', 'Workout log not found');
    }

    return log;
  }

  static async getPersonalRecords(userId: string) {
    return DashboardService.getPersonalRecords(userId);
  }

  static async getWeeklyView(userId: string, dateStr: string) {
    if (!isCalendarDate(dateStr)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'date must be a valid YYYY-MM-DD date');
    }

    const requested = new Date(`${dateStr}T00:00:00.000Z`);
    const weekStart = new Date(requested);
    weekStart.setUTCDate(requested.getUTCDate() - requested.getUTCDay());
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekStart.getUTCDate() + 6);
    weekEnd.setUTCHours(23, 59, 59, 999);

    const weekStartISO = weekStart.toISOString();
    const weekEndISO = weekEnd.toISOString();
    const fmtWeekStart = weekStartISO.slice(0, 10);
    const fmtWeekEnd = weekEndISO.slice(0, 10);

    const activePlan = await db.query.plans.findFirst({
      where: and(eq(plans.userId, userId), eq(plans.status, 'active')),
    });

    const activePlanIdentity = activePlan ? {
      id: activePlan.id,
      name: activePlan.name,
      startDate: activePlan.startDate,
      generatorVersion: activePlan.generatorVersion,
      rulesSnapshot: activePlan.rulesSnapshot,
      currentStage: activePlan.currentStage,
      timeZone: activePlan.timeZone,
      scheduleVersion: activePlan.scheduleVersion,
      version: activePlan.scheduleVersion,
    } : null;
    const activeSafetyLock = activePlan
      ? await SafetyLockService.getActiveForPlan(activePlan.id, userId)
      : null;

    const getFreeFormLogs = () => db.select()
      .from(workoutLogs)
      .where(and(
        eq(workoutLogs.userId, userId),
        isNull(workoutLogs.planWorkoutId),
        between(workoutLogs.date, fmtWeekStart, fmtWeekEnd),
      ));

    if (!activePlan) {
      const freeFormLogs = await getFreeFormLogs();
      return {
        weekStart: weekStartISO,
        weekEnd: weekEndISO,
        weekNumber: null,
        phase: null,
        days: [],
        freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
        activePlan: null,
        activeSafetyLock: null,
      };
    }

    let weekNumber: number;
    if (isSupportedBeginnerPlan(activePlan)) {
      const [year, month, day] = activePlan.startDate.split('-').map(Number);
      const planStartUtc = Date.UTC(year, month - 1, day);
      weekNumber = Math.max(1, Math.floor((weekStart.getTime() - planStartUtc) / (7 * 24 * 60 * 60 * 1000)) + 1);
    } else {
      // Legacy plans intentionally retain their original createdAt semantics.
      const msDiff = weekStart.getTime() - new Date(activePlan.createdAt).getTime();
      weekNumber = Math.max(1, Math.floor(msDiff / (7 * 24 * 60 * 60 * 1000)) + 1);
    }

    const planWeek = await db.query.planWeeks.findFirst({
      where: and(eq(planWeeks.planId, activePlan.id), eq(planWeeks.weekNumber, weekNumber)),
      with: {
        workouts: {
          orderBy: (fields) => [asc(fields.dayIndex)],
        },
      },
    });

    if (!planWeek) {
      const freeFormLogs = await getFreeFormLogs();
      return {
        weekStart: weekStartISO,
        weekEnd: weekEndISO,
        weekNumber,
        phase: null,
        days: [],
        freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
        activePlan: activePlanIdentity,
        activeSafetyLock,
      };
    }

    const weekWorkouts = ((planWeek as any).workouts ?? []) as Array<{
      id: string;
      dayIndex: number;
      workoutType: string;
      description: string | null;
      distanceKm: string | null;
      durationMinutes: number | null;
      plannedDurationMinutes: number | null;
      prescription: unknown;
      paceTarget: string | null;
      isCompleted: boolean;
    }>;
    const planWorkoutIds = weekWorkouts.map((workout) => workout.id);
    const logs = planWorkoutIds.length > 0
      ? await db.select()
          .from(workoutLogs)
          .where(and(
            inArray(workoutLogs.planWorkoutId, planWorkoutIds),
            eq(workoutLogs.userId, userId),
          ))
      : [];

    const logMap = new Map<string, typeof logs[0]>();
    for (const log of logs) {
      if (log.planWorkoutId) logMap.set(log.planWorkoutId, log);
    }

    const days = weekWorkouts.map((workout) => {
      const actual = logMap.get(workout.id) ?? null;
      const { isCompleted: _staleIsCompleted, ...prescription } = workout;
      return {
        ...prescription,
        scheduledDate: isSupportedBeginnerPlan(activePlan)
          ? getScheduledDate(activePlan, weekNumber, workout.dayIndex)
          : null,
        prescription: workout.prescription,
        plannedDistanceKm: workout.distanceKm,
        plannedDuration: workout.plannedDurationMinutes ?? workout.durationMinutes,
        outcome: actual?.outcome ?? null,
        checkIn: {
          perceivedEffort: actual?.perceivedEffort ?? null,
          skipReason: actual?.skipReason ?? null,
          soreness: actual?.soreness ?? null,
          painFlag: actual?.painFlag ?? null,
          illnessFlag: actual?.illnessFlag ?? null,
          extraWalkBreaks: actual?.extraWalkBreaks ?? null,
          actualWorkoutType: actual?.actualWorkoutType ?? null,
        },
        actual,
        status: actual ? (actual.outcome === 'skipped' ? 'skipped' as const : 'logged' as const) : 'planned' as const,
      };
    });

    const freeFormLogs = await getFreeFormLogs();
    return {
      weekStart: weekStartISO,
      weekEnd: weekEndISO,
      weekNumber,
      phase: planWeek.phase,
      days,
      freeFormDays: freeFormLogs.map((log) => ({ ...log, status: 'logged' as const })),
      activePlan: activePlanIdentity,
      activeSafetyLock,
    };
  }
}
