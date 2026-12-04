import { eq, and, desc, or } from 'drizzle-orm';
import { db } from '../db';
import { workoutComments } from '../db/schema/workout-comments';
import { workoutLogs } from '../db/schema/workout-logs';
import { friendships } from '../db/schema/friendships';
import { AppError } from '../middleware/error.middleware';

export class CommentService {
  static async list(workoutLogId: string, _userId: string) {
    // Verify workout exists
    const [workout] = await db.select()
      .from(workoutLogs)
      .where(eq(workoutLogs.id, workoutLogId))
      .limit(1);

    if (!workout) {
      throw new AppError(404, 'WORKOUT_NOT_FOUND', 'Workout log not found');
    }

    await this.assertCanView(workout.userId, _userId);

    return db.query.workoutComments.findMany({
      where: eq(workoutComments.workoutLogId, workoutLogId),
      with: {
        user: { columns: { id: true, name: true } },
      },
      orderBy: [desc(workoutComments.createdAt)],
    });
  }

  static async create(workoutLogId: string, userId: string, body: string) {
    // Verify workout exists
    const [workout] = await db.select()
      .from(workoutLogs)
      .where(eq(workoutLogs.id, workoutLogId))
      .limit(1);

    if (!workout) {
      throw new AppError(404, 'WORKOUT_NOT_FOUND', 'Workout log not found');
    }

    await this.assertCanView(workout.userId, userId);

    const [comment] = await db.insert(workoutComments).values({
      workoutLogId,
      userId,
      body,
    }).returning();

    return this.getById(comment.id);
  }

  static async delete(commentId: string, userId: string) {
    const [comment] = await db.select()
      .from(workoutComments)
      .where(eq(workoutComments.id, commentId))
      .limit(1);

    if (!comment) {
      throw new AppError(404, 'COMMENT_NOT_FOUND', 'Comment not found');
    }

    if (comment.userId !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot delete another user\'s comment');
    }

    await db.delete(workoutComments).where(eq(workoutComments.id, commentId));

    return { message: 'Comment deleted' };
  }

  /** Owner or an accepted friend may see/comment; the log itself is private. */
  private static async assertCanView(ownerId: string, viewerId: string) {
    if (ownerId === viewerId) return;
    const [friendship] = await db.select({ id: friendships.id })
      .from(friendships)
      .where(and(
        eq(friendships.status, 'accepted'),
        or(
          and(eq(friendships.requesterId, ownerId), eq(friendships.addresseeId, viewerId)),
          and(eq(friendships.requesterId, viewerId), eq(friendships.addresseeId, ownerId)),
        ),
      ))
      .limit(1);
    if (!friendship) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot view or comment on this workout');
    }
  }

  private static async getById(commentId: string) {
    const [comment] = await db.query.workoutComments.findMany({
      where: eq(workoutComments.id, commentId),
      with: {
        user: { columns: { id: true, name: true } },
      },
    });

    return comment;
  }
}
