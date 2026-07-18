import { pgTable, uuid, text, timestamp } from 'drizzle-orm/pg-core';
import { workoutLogs } from './workout-logs';
import { users } from './users';

export const workoutComments = pgTable('workout_comments', {
  id: uuid('id').defaultRandom().primaryKey(),
  workoutLogId: uuid('workout_log_id')
    .notNull()
    .references(() => workoutLogs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
