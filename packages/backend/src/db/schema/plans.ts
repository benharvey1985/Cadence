import { pgTable, uuid, text, timestamp, integer, decimal, date } from 'drizzle-orm/pg-core';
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
  daysPerWeek: integer('days_per_week').notNull(),
  durationWeeks: integer('duration_weeks').notNull(),
  experienceLevel: text('experience_level'),
  preferredLongRunDay: integer('preferred_long_run_day'),
  targetRacePace: text('target_race_pace'),
  status: text('status').default('active').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
