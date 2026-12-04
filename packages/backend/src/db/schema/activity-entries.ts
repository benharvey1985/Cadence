import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, index, check } from 'drizzle-orm/pg-core';
import { users } from './users';
import { workoutLogs } from './workout-logs';
import { clubs } from './clubs';

export const activityEntries = pgTable('activity_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  workoutLogId: uuid('workout_log_id')
    .references(() => workoutLogs.id, { onDelete: 'set null' }),
  clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'set null' }),
  privacy: text('privacy').default('private').notNull(), // 'public' | 'club-only' | 'private'
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => ({
  userCreatedAtIdx: index().on(table.userId, table.createdAt),
  clubIdIdx: index('activity_entries_club_id_idx').on(table.clubId),
  clubOnlyRequiresClub: check(
    'activity_entries_club_only_requires_club',
    sql`${table.privacy} <> 'club-only' OR ${table.clubId} IS NOT NULL`,
  ),
}));
