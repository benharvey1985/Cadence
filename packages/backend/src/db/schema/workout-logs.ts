import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, integer, decimal, date, boolean, smallint, check, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { planWorkouts } from './plan-workouts';

export const workoutLogs = pgTable('workout_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  planWorkoutId: uuid('plan_workout_id')
    .references(() => planWorkouts.id, { onDelete: 'set null' }),
  date: date('date').notNull(),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }),
  durationMinutes: integer('duration_minutes').notNull(),
  perceivedEffort: integer('perceived_effort'),
  outcomeVersion: smallint('outcome_version').default(0).notNull(),
  outcome: text('outcome'),
  skipReason: text('skip_reason'),
  soreness: integer('soreness'),
  painFlag: boolean('pain_flag'),
  illnessFlag: boolean('illness_flag'),
  extraWalkBreaks: integer('extra_walk_breaks'),
  actualWorkoutType: text('actual_workout_type'),
  notes: text('notes'),
  heartRateAvg: integer('heart_rate_avg'),
  heartRateMax: integer('heart_rate_max'),
  elevationGain: integer('elevation_gain'),
  temperature: integer('temperature'),
  weatherConditions: text('weather_conditions'),
  routeName: text('route_name'),
  shoes: text('shoes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userDateIdx: index('workout_logs_user_date_idx').on(table.userId, table.date),
  userUpdatedAtIdx: index('workout_logs_user_updated_at_idx').on(table.userId, table.updatedAt),
  oneLogPerPlanWorkout: uniqueIndex('workout_logs_one_log_per_plan_workout')
    .on(table.planWorkoutId)
    .where(sql`${table.planWorkoutId} IS NOT NULL`),
  outcomeVersionRange: check(
    'workout_logs_outcome_version_range_check',
    sql`${table.outcomeVersion} IN (0, 1)`,
  ),
  legacyCheckInNull: check(
    'workout_logs_v0_check_in_fields_null_check',
    sql`${table.outcomeVersion} <> 0 OR (
      ${table.outcome} IS NULL
      AND ${table.skipReason} IS NULL
      AND ${table.soreness} IS NULL
      AND ${table.painFlag} IS NULL
      AND ${table.illnessFlag} IS NULL
      AND ${table.extraWalkBreaks} IS NULL
      AND ${table.actualWorkoutType} IS NULL
    )`,
  ),
  v1OutcomeAllowed: check(
    'workout_logs_v1_outcome_allowed_check',
    sql`${table.outcomeVersion} <> 1 OR (${table.outcome} IS NOT NULL AND ${table.outcome} IN ('completed', 'partial', 'skipped'))`,
  ),
  v1RequiresPlanWorkout: check(
    'workout_logs_v1_requires_plan_workout_check',
    sql`${table.outcomeVersion} <> 1 OR ${table.planWorkoutId} IS NOT NULL`,
  ),
  v1FlagsAndRanges: check(
    'workout_logs_v1_flags_and_ranges_check',
    sql`${table.outcomeVersion} <> 1 OR (
      ${table.painFlag} IS NOT NULL
      AND ${table.illnessFlag} IS NOT NULL
      AND (${table.perceivedEffort} IS NULL OR ${table.perceivedEffort} BETWEEN 1 AND 10)
      AND (${table.soreness} IS NULL OR ${table.soreness} BETWEEN 0 AND 10)
      AND (${table.extraWalkBreaks} IS NULL OR ${table.extraWalkBreaks} BETWEEN 0 AND 20)
    )`,
  ),
  v1CompletedOrPartial: check(
    'workout_logs_v1_completed_or_partial_check',
    sql`${table.outcomeVersion} <> 1 OR ${table.outcome} NOT IN ('completed', 'partial') OR (
      ${table.durationMinutes} > 0
      AND ${table.perceivedEffort} IS NOT NULL
      AND ${table.soreness} IS NOT NULL
      AND ${table.extraWalkBreaks} IS NOT NULL
      AND ${table.actualWorkoutType} IN ('run_walk', 'easy_run')
      AND ${table.skipReason} IS NULL
      AND (${table.distanceKm} IS NULL OR ${table.distanceKm} >= 0)
    )`,
  ),
  v1Skipped: check(
    'workout_logs_v1_skipped_check',
    sql`${table.outcomeVersion} <> 1 OR ${table.outcome} <> 'skipped' OR (
      ${table.durationMinutes} = 0
      AND ${table.skipReason} IN ('schedule', 'fatigue', 'illness', 'injury', 'weather', 'other')
      AND ${table.perceivedEffort} IS NULL
      AND ${table.soreness} IS NULL
      AND ${table.extraWalkBreaks} IS NULL
      AND ${table.actualWorkoutType} IS NULL
      AND (${table.distanceKm} IS NULL OR ${table.distanceKm} = 0)
    )`,
  ),
}));
