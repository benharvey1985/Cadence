import { pgTable, uuid, text, timestamp, integer, decimal, boolean, unique } from 'drizzle-orm/pg-core';
import { planWeeks } from './plan-weeks';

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
  paceTarget: text('pace_target'),
  isCompleted: boolean('is_completed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  uniquePlanWeekDay: unique().on(table.planWeekId, table.dayIndex),
}));
