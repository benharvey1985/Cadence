import { eq, and, desc } from 'drizzle-orm';
import { db } from '../db';
import { workoutComments } from '../db/schema/workout-comments';
import { workoutLogs } from '../db/schema/workout-logs';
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

    return db.query.workoutComments.findMany({
      where: eq(workoutComments.workoutLogId, workoutLogId),
      with: {
        user: { columns: { id: true, name: true, email: true } },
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

  private static async getById(commentId: string) {
    const [comment] = await db.query.workoutComments.findMany({
      where: eq(workoutComments.id, commentId),
      with: {
        user: { columns: { id: true, name: true, email: true } },
      },
    });

    return comment;
  }
}
