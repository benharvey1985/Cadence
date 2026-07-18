import { eq, and, or, desc } from 'drizzle-orm';
import { db } from '../db';
import { friendships } from '../db/schema/friendships';
import { AppError } from '../middleware/error.middleware';
import type { FriendRequestInput } from '../config/schemas';

export class FriendService {
  static async request(userId: string, input: FriendRequestInput) {
    if (userId === input.addresseeId) {
      throw new AppError(400, 'INVALID_REQUEST', 'Cannot send friend request to yourself');
    }

    // Check if friendship already exists
    const existing = await db.select()
      .from(friendships)
      .where(
        or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, input.addresseeId)),
          and(eq(friendships.requesterId, input.addresseeId), eq(friendships.addresseeId, userId)),
        ),
      )
      .limit(1);

    if (existing.length) {
      if (existing[0].status === 'accepted') {
        throw new AppError(409, 'ALREADY_FRIENDS', 'Already friends with this user');
      }
      if (existing[0].status === 'pending') {
        throw new AppError(409, 'REQUEST_EXISTS', 'A friend request already exists');
      }
      // If rejected, allow re-request by updating
      const [updated] = await db.update(friendships)
        .set({ status: 'pending' })
        .where(eq(friendships.id, existing[0].id))
        .returning();
      return updated;
    }

    const [friendship] = await db.insert(friendships).values({
      requesterId: userId,
      addresseeId: input.addresseeId,
      status: 'pending',
    }).returning();

    return friendship;
  }

  static async accept(friendshipId: string, userId: string) {
    const [friendship] = await db.select()
      .from(friendships)
      .where(eq(friendships.id, friendshipId))
      .limit(1);

    if (!friendship) {
      throw new AppError(404, 'FRIENDSHIP_NOT_FOUND', 'Friend request not found');
    }

    if (friendship.addresseeId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the recipient can accept this request');
    }

    if (friendship.status !== 'pending') {
      throw new AppError(400, 'INVALID_STATUS', 'Friend request is not pending');
    }

    const [updated] = await db.update(friendships)
      .set({ status: 'accepted' })
      .where(eq(friendships.id, friendshipId))
      .returning();

    return updated;
  }

  static async reject(friendshipId: string, userId: string) {
    const [friendship] = await db.select()
      .from(friendships)
      .where(eq(friendships.id, friendshipId))
      .limit(1);

    if (!friendship) {
      throw new AppError(404, 'FRIENDSHIP_NOT_FOUND', 'Friend request not found');
    }

    if (friendship.addresseeId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Only the recipient can reject this request');
    }

    const [updated] = await db.update(friendships)
      .set({ status: 'rejected' })
      .where(eq(friendships.id, friendshipId))
      .returning();

    return updated;
  }

  static async list(userId: string) {
    const accepted = await db.query.friendships.findMany({
      where: and(
        or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
        eq(friendships.status, 'accepted'),
      ),
      with: {
        requester: { columns: { id: true, name: true, email: true } },
        addressee: { columns: { id: true, name: true, email: true } },
      },
    });

    return accepted.map((f: Record<string, any>) => ({
      id: f.id,
      friend: f.requester.id === userId ? f.addressee : f.requester,
      since: f.createdAt,
    }));
  }

  static async listPending(userId: string) {
    const pending = await db.query.friendships.findMany({
      where: and(eq(friendships.addresseeId, userId), eq(friendships.status, 'pending')),
      with: {
        requester: { columns: { id: true, name: true, email: true } },
      },
      orderBy: [desc(friendships.createdAt)],
    });

    return pending.map((f) => ({
      id: f.id,
      requester: f.requester,
      createdAt: f.createdAt,
    }));
  }

  static async unfriend(friendshipId: string, userId: string) {
    const [friendship] = await db.select()
      .from(friendships)
      .where(eq(friendships.id, friendshipId))
      .limit(1);

    if (!friendship) {
      throw new AppError(404, 'FRIENDSHIP_NOT_FOUND', 'Friendship not found');
    }

    if (friendship.requesterId !== userId && friendship.addresseeId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot unfriend someone you are not friends with');
    }

    await db.delete(friendships).where(eq(friendships.id, friendshipId));

    return { message: 'Unfriended successfully' };
  }
}
