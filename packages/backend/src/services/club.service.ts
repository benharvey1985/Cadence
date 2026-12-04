import { eq, and, or, desc, sql, isNull, ne } from 'drizzle-orm';
import { db } from '../db';
import { clubs } from '../db/schema/clubs';
import { clubMembers } from '../db/schema/club-members';
import { workoutLogs } from '../db/schema/workout-logs';
import { AppError } from '../middleware/error.middleware';
import type { CreateClubInput, UpdateClubInput } from '../config/schemas';

export class ClubService {
  static async create(userId: string, input: CreateClubInput) {
    const [club] = await db.insert(clubs).values({
      name: input.name,
      description: input.description ?? null,
      createdBy: userId,
      isPublic: input.isPublic ?? true,
    }).returning();

    // Creator becomes admin member
    await db.insert(clubMembers).values({
      clubId: club.id,
      userId,
      role: 'admin',
    });

    // Update denormalized member count
    await db.update(clubs)
      .set({ memberCount: 1 })
      .where(eq(clubs.id, club.id));

    return this.getById(club.id, userId);
  }

  static async list(userId: string) {
    const userClubIds = db.select({ id: clubMembers.clubId })
      .from(clubMembers)
      .where(eq(clubMembers.userId, userId));

    return db.select()
      .from(clubs)
      .where(
        or(
          eq(clubs.isPublic, true),
          sql`${clubs.id} IN (${userClubIds})`,
        ),
      )
      .orderBy(desc(clubs.createdAt));
  }

  static async getById(clubId: string, userId: string) {
    const club = await db.query.clubs.findFirst({
      where: eq(clubs.id, clubId),
      with: {
        creator: { columns: { id: true, name: true } },
        members: {
          with: {
            user: { columns: { id: true, name: true } },
          },
        },
      },
    });

    if (!club) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }

    // A private club id is indistinguishable from a missing one for non-members.
    if (!club.isPublic && !club.members.some((member) => member.userId === userId)) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }

    return club;
  }

  static async update(clubId: string, userId: string, input: UpdateClubInput) {
    await this.requireAdmin(clubId, userId);

    const [club] = await db.update(clubs)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.isPublic !== undefined && { isPublic: input.isPublic }),
        updatedAt: sql`NOW()`,
      })
      .where(eq(clubs.id, clubId))
      .returning();

    if (!club) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }

    return club;
  }

  static async delete(clubId: string, userId: string) {
    await this.requireAdmin(clubId, userId);

    const [club] = await db.delete(clubs)
      .where(eq(clubs.id, clubId))
      .returning();

    if (!club) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }
  }

  static async join(clubId: string, userId: string) {
    const club = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
    if (!club.length) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }

    if (!club[0].isPublic) {
      throw new AppError(403, 'CLUB_NOT_PUBLIC', 'This club requires an invite');
    }

    // Race-safe join: the unique pair makes a second insert a no-op (audit #9).
    const [membership] = await db.insert(clubMembers)
      .values({ clubId, userId })
      .onConflictDoNothing()
      .returning({ id: clubMembers.id });

    if (!membership) {
      throw new AppError(409, 'ALREADY_MEMBER', 'Already a member of this club');
    }

    await db.update(clubs)
      .set({ memberCount: sql`member_count + 1` })
      .where(eq(clubs.id, clubId));

    return { message: 'Joined club successfully' };
  }

  static async removeMember(clubId: string, userId: string, memberId: string) {
    // Leaving is self-service; removing anyone else still requires an admin.
    if (userId !== memberId) {
      await this.requireAdmin(clubId, userId);
    }

    const [target] = await db.select()
      .from(clubMembers)
      .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, memberId)))
      .limit(1);
    if (!target) {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found in club');
    }

    if (target.role === 'admin') {
      const admins = await db.select({ id: clubMembers.id })
        .from(clubMembers)
        .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.role, 'admin')));
      if (admins.length <= 1) {
        throw new AppError(400, 'LAST_ADMIN', 'A club needs at least one admin');
      }
    }

    const [membership] = await db.delete(clubMembers)
      .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, memberId)))
      .returning();

    await db.update(clubs)
      .set({ memberCount: sql`GREATEST(member_count - 1, 0)` })
      .where(eq(clubs.id, clubId));

    return { message: 'Member removed' };
  }

  static async getLeaderboard(clubId: string, userId: string) {
    const [club] = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
    if (!club) {
      throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
    }

    if (!club.isPublic) {
      const [membership] = await db.select({ id: clubMembers.id })
        .from(clubMembers)
        .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, userId)))
        .limit(1);
      if (!membership) {
        throw new AppError(404, 'CLUB_NOT_FOUND', 'Club not found');
      }
    }

    const memberUserIds = db.select({ userId: clubMembers.userId })
      .from(clubMembers)
      .where(eq(clubMembers.clubId, clubId));

    const leaderboard = await db.select({
      userId: workoutLogs.userId,
      totalDistance: sql<string>`SUM(${workoutLogs.distanceKm}::numeric)`,
      runCount: sql<number>`COUNT(*)`,
      userName: sql<string>`MAX(u.name)`,
    })
      .from(workoutLogs)
      .leftJoin(sql`users u`, eq(workoutLogs.userId, sql`u.id`))
      .where(
        and(
          sql`${workoutLogs.userId} IN (${memberUserIds})`,
          sql`${workoutLogs.date} >= DATE_TRUNC('month', CURRENT_DATE)::date`,
          // Keep legacy v0 logs (outcome NULL) while dropping v1 skips.
          or(isNull(workoutLogs.outcome), ne(workoutLogs.outcome, 'skipped')),
        ),
      )
      .groupBy(workoutLogs.userId)
      .orderBy(desc(sql`SUM(${workoutLogs.distanceKm}::numeric)`));

    return leaderboard;
  }

  private static async requireAdmin(clubId: string, userId: string) {
    const [membership] = await db.select()
      .from(clubMembers)
      .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, userId)))
      .limit(1);

    if (!membership || membership.role !== 'admin') {
      throw new AppError(403, 'FORBIDDEN', 'Only club admins can perform this action');
    }
  }
}
