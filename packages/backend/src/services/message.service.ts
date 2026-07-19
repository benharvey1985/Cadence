import { eq, and, or, desc, sql } from 'drizzle-orm';
import { db } from '../db';
import { messages } from '../db/schema/messages';
import { AppError } from '../middleware/error.middleware';
import type { SendMessageInput } from '../config/schemas';

export class MessageService {
  static async getConversations(userId: string) {
    const rows = await db.execute(sql`
      SELECT
        CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END AS partner_id,
        body AS last_message_body,
        created_at AS last_message_at,
        (SELECT COUNT(*) FROM messages m
          WHERE m.receiver_id = ${userId}
            AND m.read_at IS NULL
            AND (
              (m.sender_id = messages.sender_id AND m.receiver_id = messages.receiver_id)
              OR (m.sender_id = messages.receiver_id AND m.receiver_id = messages.sender_id)
            )
        )::int AS unread_count
      FROM messages
      WHERE ${userId} IN (sender_id, receiver_id)
      ORDER BY created_at DESC
    `) as any;

    // Deduplicate: keep only the latest message per partner
    const seen = new Set<string>();
    const conversationRows: any[] = [];
    for (const row of rows.rows || rows) {
      const key = String(row.partner_id);
      if (!seen.has(key)) {
        seen.add(key);
        conversationRows.push(row);
      }
    }

    const enriched = await Promise.all(
      conversationRows.map(async (row: any) => {
        const [user] = await db.select({
          id: sql`id`,
          name: sql`name`,
          email: sql`email`,
        })
          .from(sql`users`)
          .where(sql`id = ${row.partner_id}`)
          .limit(1) as any;

        return {
          partner: user,
          lastMessageAt: row.last_message_at,
          lastMessageBody: row.last_message_body,
          unreadCount: Number(row.unread_count),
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
