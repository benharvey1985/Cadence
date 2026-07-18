import { pgTable, uuid, text, timestamp, integer, decimal, date } from 'drizzle-orm/pg-core';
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
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  perceivedEffort: integer('perceived_effort'),
  notes: text('notes'),
  heartRateAvg: integer('heart_rate_avg'),
  heartRateMax: integer('heart_rate_max'),
  elevationGain: integer('elevation_gain'),
  temperature: integer('temperature'),
  weatherConditions: text('weather_conditions'),
  routeName: text('route_name'),
  shoes: text('shoes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
