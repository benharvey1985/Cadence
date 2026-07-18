import { pgTable, uuid, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { clubs } from './clubs';
import { users } from './users';

export const clubMembers = pgTable('club_members', {
  id: uuid('id').defaultRandom().primaryKey(),
  clubId: uuid('club_id')
    .notNull()
    .references(() => clubs.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').default('member').notNull(), // 'admin' | 'member'
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
}, (table) => ({
  uniqueClubUser: unique().on(table.clubId, table.userId),
}));
