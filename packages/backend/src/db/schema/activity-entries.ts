import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { users } from './users';
import { workoutLogs } from './workout-logs';

export const activityEntries = pgTable('activity_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  workoutLogId: uuid('workout_log_id')
    .references(() => workoutLogs.id, { onDelete: 'set null' }),
  privacy: text('privacy').default('private').notNull(), // 'public' | 'club-only' | 'private'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  userCreatedAtIdx: index().on(table.userId, table.createdAt),
}));
