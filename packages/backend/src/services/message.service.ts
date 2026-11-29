import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db';
import { messages } from '../db/schema/messages';
import { users } from '../db/schema/users';
import { AppError } from '../middleware/error.middleware';
import type { SendMessageInput } from '../config/schemas';

export class MessageService {
  static async getConversations(userId: string) {
    const conversationRows = await db.select({
      partnerId: sql<string>`partner_id`,
      lastMessageAt: sql<string>`last_message_at`,
      lastMessageBody: sql<string>`last_message_body`,
    })
      .from(sql`
        (SELECT DISTINCT ON (partner_id) partner_id, created_at AS last_message_at, body AS last_message_body
         FROM (
           SELECT CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END AS partner_id,
                  created_at, body
           FROM messages
           WHERE sender_id = ${userId} OR receiver_id = ${userId}
         ) AS user_messages
         ORDER BY partner_id, created_at DESC
        ) AS latest_messages
      `)
      .orderBy(desc(sql`last_message_at`));

    if (conversationRows.length === 0) return [];

    const [unreadRows, partners] = await Promise.all([
      db.select({
        partnerId: sql<string>`partner_id`,
        unreadCount: sql<number>`COUNT(*)`,
      })
        .from(sql`
          (SELECT sender_id AS partner_id
           FROM messages
           WHERE receiver_id = ${userId} AND read_at IS NULL
          ) AS unread_messages
        `)
        .groupBy(sql`partner_id`),
      db.select({
        id: users.id,
        name: users.name,
        email: users.email,
      })
        .from(users)
        .where(inArray(users.id, conversationRows.map((row) => row.partnerId))),
    ]);

    const unreadByPartner = new Map(
      unreadRows.map((row) => [row.partnerId, Number(row.unreadCount)]),
    );
    const partnerById = new Map(partners.map((partner) => [partner.id, partner]));

    return conversationRows
      .map((row) => ({
        partner: partnerById.get(row.partnerId)!,
        lastMessageAt: new Date(row.lastMessageAt),
        lastMessageBody: row.lastMessageBody,
        unreadCount: unreadByPartner.get(row.partnerId) ?? 0,
      }))
      .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
  }

  static async getThread(userId: string, otherUserId: string) {
    const thread = await db.select()
      .from(messages)
      .where(
        or(
          and(eq(messages.senderId, userId), eq(messages.receiverId, otherUserId)),
          and(eq(messages.senderId, otherUserId), eq(messages.receiverId, userId)),
        ),
      )
      .orderBy(desc(messages.createdAt));

    return thread;
  }

  static async send(userId: string, input: SendMessageInput) {
    if (userId === input.receiverId) {
      throw new AppError(400, 'INVALID_REQUEST', 'Cannot send a message to yourself');
    }

    const [message] = await db.insert(messages).values({
      senderId: userId,
      receiverId: input.receiverId,
      body: input.body,
    }).returning();

    return message;
  }

  static async markRead(messageId: string, userId: string) {
    const [message] = await db.select()
      .from(messages)
      .where(eq(messages.id, messageId))
      .limit(1);

    if (!message) {
      throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
    }

    if (message.receiverId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the recipient can mark a message as read');
    }

    const [updated] = await db.update(messages)
      .set({ readAt: sql`NOW()` })
      .where(eq(messages.id, messageId))
      .returning();

    return updated;
  }
}
