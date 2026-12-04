import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, integer, decimal, boolean, jsonb, unique, check, index } from 'drizzle-orm/pg-core';
import { planWeeks } from './plan-weeks';
import type { BeginnerPrescription } from './plan-templates';

export const planWorkouts = pgTable('plan_workouts', {
  id: uuid('id').defaultRandom().primaryKey(),
  planWeekId: uuid('plan_week_id')
    .notNull()
    .references(() => planWeeks.id, { onDelete: 'cascade' }),
  dayIndex: integer('day_index').notNull(),
  workoutType: text('workout_type').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }),
  durationMinutes: integer('duration_minutes'),
  plannedDurationMinutes: integer('planned_duration_minutes'),
  paceTarget: text('pace_target'),
  prescription: jsonb('prescription').$type<BeginnerPrescription>(),
  isCompleted: boolean('is_completed').default(false).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  uniquePlanWeekDay: unique().on(table.planWeekId, table.dayIndex),
  planWeekUpdatedAtIdx: index('plan_workouts_week_updated_at_idx').on(table.planWeekId, table.updatedAt),
  plannedDurationPositive: check(
    'plan_workouts_planned_duration_positive_check',
    sql`${table.plannedDurationMinutes} IS NULL OR ${table.plannedDurationMinutes} > 0`,
  ),
  prescriptionShape: check(
    'plan_workouts_prescription_shape_check',
    sql`${table.prescription} IS NULL OR (
      jsonb_typeof(${table.prescription}) = 'object'
      AND jsonb_typeof(${table.prescription} -> 'schemaVersion') = 'number'
      AND ${table.prescription} ->> 'schemaVersion' = '1'
      AND jsonb_typeof(${table.prescription} -> 'stageIndex') = 'number'
      AND ${table.prescription} -> 'stageIndex' >= '0'::jsonb
      AND ${table.prescription} -> 'stageIndex' <= '8'::jsonb
      AND jsonb_typeof(${table.prescription} -> 'segments') = 'array'
      AND jsonb_array_length(${table.prescription} -> 'segments') > 0
    )`,
  ),
}));
