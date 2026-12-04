import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, integer, decimal, date, jsonb, index, uniqueIndex, type AnyPgColumn } from 'drizzle-orm/pg-core';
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
  targetRaceTimeSeconds: integer('target_race_time_seconds'),
  status: text('status').default('active').notNull(),
  scheduleVersion: integer('schedule_version').default(1).notNull(),
  generatorVersion: text('generator_version').default('legacy').notNull(),
  rulesSnapshot: jsonb('rules_snapshot').$type<unknown>(),
  currentStage: integer('current_stage'),
  sharedFromPlanId: uuid('shared_from_plan_id').references((): AnyPgColumn => plans.id, { onDelete: 'set null' }),
  sharedFromUserId: uuid('shared_from_user_id').references(() => users.id, { onDelete: 'set null' }),
  timeZone: text('time_zone').default('UTC').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userUpdatedAtIdx: index('plans_user_updated_at_idx').on(table.userId, table.updatedAt),
  userSharedFromUnique: uniqueIndex('plans_user_shared_from_unique')
    .on(table.userId, table.sharedFromPlanId)
    .where(sql`${table.sharedFromPlanId} IS NOT NULL`),
}));
