import { sql } from 'drizzle-orm';
import { check, date, jsonb, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

export const milestoneCelebrations = pgTable('milestone_celebrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  milestoneKey: text('milestone_key').notNull(),
  achievedOn: date('achieved_on').notNull(),
  title: text('title').notNull(),
  detail: text('detail').notNull().default(''),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  seenAt: timestamp('seen_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  unique('milestone_celebrations_user_kind_key_unique').on(
    table.userId,
    table.kind,
    table.milestoneKey,
  ),
  check(
    'milestone_celebrations_kind_check',
    sql`${table.kind} IN ('personal_record', 'streak')`,
  ),
]);
