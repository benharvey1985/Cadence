import { pgTable, text, uuid, timestamp, primaryKey, index } from 'drizzle-orm/pg-core';
import { users } from './users';

export const syncTombstones = pgTable('sync_tombstones', {
  tableName: text('table_name').notNull(),
  recordId: uuid('record_id').notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  pk: primaryKey({ columns: [table.tableName, table.recordId] }),
  userDeletedIdx: index('sync_tombstones_user_deleted_idx').on(table.userId, table.deletedAt),
}));
