import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { inArray } from 'drizzle-orm';
import { db, pool } from '../db';
import { messages } from '../db/schema/messages';
import { users } from '../db/schema/users';
import { runMigrations } from '../db/migrate';
import { defaultMigrationsFolder } from '../db/migration-files';
import { MessageService } from '../services/message.service';

const describeDatabase = process.env.RUN_DB_TESTS === '1' ? describe : describe.skip;

describeDatabase('message service integration (PostgreSQL 17)', () => {
  let userIds: string[] = [];
  let userId: string;

  async function createUser(name: string) {
    const [user] = await db.insert(users).values({
      email: `messages-${randomUUID()}@example.test`,
      passwordHash: 'test-hash',
      name,
    }).returning();
    userIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    await runMigrations({
      databaseUrl: process.env.DATABASE_URL,
      migrationsFolder: defaultMigrationsFolder(),
    });
  }, 30_000);

  beforeEach(async () => {
    const user = await createUser('Message Runner');
    userId = user.id;
    const firstPartner = await createUser('First Partner');
    const secondPartner = await createUser('Second Partner');

    await db.insert(messages).values([
      {
        senderId: user.id,
        receiverId: firstPartner.id,
        body: 'Old outgoing message',
        createdAt: new Date('2026-01-01T08:00:00.000Z'),
      },
      {
        senderId: firstPartner.id,
        receiverId: user.id,
        body: 'First unread message',
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
      },
      {
        senderId: firstPartner.id,
        receiverId: user.id,
        body: 'Second unread message',
        createdAt: new Date('2026-01-01T11:00:00.000Z'),
      },
      {
        senderId: user.id,
        receiverId: firstPartner.id,
        body: 'Latest with first',
        createdAt: new Date('2026-01-01T11:30:00.000Z'),
      },
      {
        senderId: user.id,
        receiverId: secondPartner.id,
        body: 'Old second conversation',
        createdAt: new Date('2026-01-01T09:00:00.000Z'),
      },
      {
        senderId: secondPartner.id,
        receiverId: user.id,
        body: 'Unread second conversation',
        createdAt: new Date('2026-01-01T09:30:00.000Z'),
      },
      {
        senderId: user.id,
        receiverId: secondPartner.id,
        body: 'Latest with second',
        createdAt: new Date('2026-01-01T12:00:00.000Z'),
      },
    ]);
  });

  afterEach(async () => {
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
    }
    userIds = [];
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns an empty list for a user without messages', async () => {
    const user = await createUser('Empty Inbox');

    await expect(MessageService.getConversations(user.id)).resolves.toEqual([]);
  });

  it('groups both directions by partner with latest message and unread counts', async () => {
    const conversations = await MessageService.getConversations(userId);

    expect(conversations).toHaveLength(2);
    expect(conversations[0]).toMatchObject({
      partner: { name: 'Second Partner' },
      lastMessageBody: 'Latest with second',
      lastMessageAt: new Date('2026-01-01T12:00:00.000Z'),
      unreadCount: 1,
    });
    expect(conversations[1]).toMatchObject({
      partner: { name: 'First Partner' },
      lastMessageBody: 'Latest with first',
      lastMessageAt: new Date('2026-01-01T11:30:00.000Z'),
      unreadCount: 2,
    });
  });
});
