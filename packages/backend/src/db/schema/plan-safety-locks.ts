import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, check, uniqueIndex } from 'drizzle-orm/pg-core';
import { plans } from './plans';
import { users } from './users';
import { workoutLogs } from './workout-logs';

export const planSafetyLocks = pgTable('plan_safety_locks', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  status: text('status').default('active').notNull(),
  reasonCode: text('reason_code').notNull(),
  sourceLogId: uuid('source_log_id')
    .references(() => workoutLogs.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  clearedAt: timestamp('cleared_at'),
  clearedByUserId: uuid('cleared_by_user_id')
    .references(() => users.id, { onDelete: 'set null' }),
}, (table) => [
  uniqueIndex('plan_safety_locks_one_active_per_plan')
    .on(table.planId)
    .where(sql`${table.status} = 'active'`),
  check(
    'plan_safety_locks_status_check',
    sql`${table.status} IN ('active', 'cleared')`,
  ),
  check(
    'plan_safety_locks_cleared_fields_check',
    sql`(${table.status} = 'active' AND ${table.clearedAt} IS NULL AND ${table.clearedByUserId} IS NULL)
      OR (${table.status} = 'cleared' AND ${table.clearedAt} IS NOT NULL)`,
  ),
]);
