import { eq, and, or, inArray, desc, sql } from 'drizzle-orm';
import { db } from '../db';
import { workoutLogs } from '../db/schema/workout-logs';
import { activityEntries } from '../db/schema/activity-entries';
import { friendships } from '../db/schema/friendships';
import { clubMembers } from '../db/schema/club-members';
import { users } from '../db/schema/users';
import { AppError } from '../middleware/error.middleware';

export class FeedService {
  static async getFeed(userId: string, cursor?: string, limit = 20) {
    // Get friend user IDs
    const friendRows = await db.select()
      .from(friendships)
      .where(
        and(
          or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
          eq(friendships.status, 'accepted'),
        ),
      );

    const friendIds = new Set<string>();
    for (const f of friendRows) {
      friendIds.add(f.requesterId === userId ? f.addresseeId : f.requesterId);
    }

    // Get club member user IDs (excluding self)
    const clubMemberRows = await db.select()
      .from(clubMembers)
      .where(eq(clubMembers.userId, userId));

    const clubIds = clubMemberRows.map((cm) => cm.clubId);

    let clubMemberIds: string[] = [];
    if (clubIds.length > 0) {
      const cm = await db.select({ userId: clubMembers.userId })
        .from(clubMembers)
        .where(inArray(clubMembers.clubId, clubIds));
      clubMemberIds = cm.map((r) => r.userId).filter((id) => id !== userId);
    }

    // Union of friends and club members
    const visibleUserIds = [...new Set([...friendIds, ...clubMemberIds])];

    if (visibleUserIds.length === 0) {
      return { entries: [], nextCursor: null };
    }

    // Privacy: public entries from anyone visible, plus club-only from club members
    const conditions = [];
    for (const vid of visibleUserIds) {
      const isClubMember = clubMemberIds.includes(vid);
      if (isClubMember) {
        conditions.push(
          and(
            eq(activityEntries.userId, vid),
            or(
              eq(activityEntries.privacy, 'public'),
              eq(activityEntries.privacy, 'club-only'),
            ),
          ),
        );
      } else {
        conditions.push(
          and(
            eq(activityEntries.userId, vid),
            eq(activityEntries.privacy, 'public'),
          ),
        );
      }
    }

    const whereClause = cursor
      ? and(or(...conditions), sql`${activityEntries.createdAt} < ${new Date(cursor)}::timestamp`)
      : or(...conditions);

    const entries = await db.select({
      id: activityEntries.id,
      userId: activityEntries.userId,
      privacy: activityEntries.privacy,
      createdAt: activityEntries.createdAt,
      workoutLogId: activityEntries.workoutLogId,
    })
      .from(activityEntries)
      .where(whereClause)
      .orderBy(desc(activityEntries.createdAt))
      .limit(limit + 1);

    const hasMore = entries.length > limit;
    const results = hasMore ? entries.slice(0, limit) : entries;
    const nextCursor = hasMore ? results[results.length - 1].createdAt.toISOString() : null;

    // Enrich in two queries instead of two per entry (audit #8).
    const workoutIds = [...new Set(results.map((e) => e.workoutLogId).filter((id): id is string => !!id))];
    const userIds = [...new Set(results.map((e) => e.userId))];

    const [workoutRows, userRows] = await Promise.all([
      workoutIds.length
        ? db.select({
            id: workoutLogs.id,
            date: workoutLogs.date,
            distanceKm: workoutLogs.distanceKm,
            durationMinutes: workoutLogs.durationMinutes,
            perceivedEffort: workoutLogs.perceivedEffort,
            notes: workoutLogs.notes,
          }).from(workoutLogs).where(inArray(workoutLogs.id, workoutIds))
        : Promise.resolve([]),
      userIds.length
        ? db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds))
        : Promise.resolve([]),
    ]);

    const workoutById = new Map(workoutRows.map((w) => [w.id, w]));
    const userById = new Map(userRows.map((u) => [u.id, u]));

    const enriched = results.map((entry) => ({
      ...entry,
      workout: entry.workoutLogId ? workoutById.get(entry.workoutLogId) ?? null : null,
      user: userById.get(entry.userId) ?? null,
    }));

    return { entries: enriched, nextCursor };
  }
}
