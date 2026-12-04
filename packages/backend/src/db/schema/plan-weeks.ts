import { pgTable, uuid, text, timestamp, integer, decimal, boolean, jsonb, unique, index } from 'drizzle-orm/pg-core';
import { plans } from './plans';

export const planWeeks = pgTable('plan_weeks', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  weekNumber: integer('week_number').notNull(),
  phase: text('phase').notNull(),
  totalMileage: decimal('total_mileage', { precision: 6, scale: 2 }),
  isRecoveryWeek: boolean('is_recovery_week').default(false).notNull(),
  isAdjusted: boolean('is_adjusted').default(false).notNull(),
  adjustmentMetadata: jsonb('adjustment_metadata'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  uniquePlanWeek: unique().on(table.planId, table.weekNumber),
  planUpdatedAtIdx: index('plan_weeks_plan_updated_at_idx').on(table.planId, table.updatedAt),
}));
