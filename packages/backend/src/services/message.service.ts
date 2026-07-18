import { eq, and, or, desc, sql } from 'drizzle-orm';
import { db } from '../db';
import { messages } from '../db/schema/messages';
import { AppError } from '../middleware/error.middleware';
import type { SendMessageInput } from '../config/schemas';

export class MessageService {
  static async getConversations(userId: string) {
    // Get all distinct conversation partners with last message time
    const conversationRows = await db.select({
      partnerId: sql<string>`CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END`,
      lastMessageAt: sql<string>`MAX(created_at)`,
      lastMessageBody: sql<string>`,
        (SELECT body FROM messages m2
         WHERE (m2.sender_id = messages.sender_id AND m2.receiver_id = messages.receiver_id)
            OR (m2.sender_id = messages.receiver_id AND m2.receiver_id = messages.sender_id)
         ORDER BY m2.created_at DESC LIMIT 1
        )
      `,
      unreadCount: sql<number>`COUNT(*) FILTER (WHERE receiver_id = ${userId} AND read_at IS NULL)`,
    })
      .from(messages)
      .where(
        or(eq(messages.senderId, userId), eq(messages.receiverId, userId)),
      )
      .groupBy(sql`CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END`)
      .orderBy(desc(sql`MAX(created_at)`)) as any;

    // Enrich with user info
    const enriched = await Promise.all(
      conversationRows.map(async (row: any) => {
        const [user] = await db.select({
          id: sql`id`,
          name: sql`name`,
          email: sql`email`,
        })
          .from(sql`users`)
          .where(sql`id = ${row.partnerId}`)
          .limit(1) as any;

        return {
          partner: user,
          lastMessageAt: row.lastMessageAt,
          lastMessageBody: row.lastMessageBody,
          unreadCount: Number(row.unreadCount),
        };
      }),
    );

    return enriched;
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
