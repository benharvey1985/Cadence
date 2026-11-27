import { pgTable, uuid, text, timestamp, integer, decimal, date, jsonb } from 'drizzle-orm/pg-core';
import { users } from './users';
import { planTemplates } from './plan-templates';

export const plans = pgTable('plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  templateId: uuid('template_id')
    .notNull()
    .references(() => planTemplates.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  raceDate: date('race_date').notNull(),
  startDate: date('start_date').notNull(),
  daysPerWeek: integer('days_per_week').notNull(),
  durationWeeks: integer('duration_weeks').notNull(),
  experienceLevel: text('experience_level'),
  preferredLongRunDay: integer('preferred_long_run_day'),
  targetRacePace: text('target_race_pace'),
  status: text('status').default('active').notNull(),
  scheduleVersion: integer('schedule_version').default(1).notNull(),
  generatorVersion: text('generator_version').default('legacy').notNull(),
  rulesSnapshot: jsonb('rules_snapshot').$type<unknown>(),
  currentStage: integer('current_stage'),
  timeZone: text('time_zone').default('UTC').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
