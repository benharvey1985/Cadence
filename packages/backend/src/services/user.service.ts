import { eq, and, like, sql } from 'drizzle-orm';
import { db } from '../db';
import { users } from '../db/schema/users';
import { AppError } from '../middleware/error.middleware';

export interface ListUsersInput {
  page?: number;
  limit?: number;
  status?: 'active' | 'disabled' | 'all';
  search?: string;
}

export interface ListUsersResult {
  users: Array<{
    id: string;
    email: string;
    name: string | null;
    isAdmin: boolean;
    isActive: boolean;
    createdAt: string;
  }>;
  total: number;
  page: number;
  limit: number;
}

export class UserService {
  static async list(input: ListUsersInput): Promise<ListUsersResult> {
    const page = input.page ?? 1;
    const limit = Math.min(input.limit ?? 50, 100);
    const offset = (page - 1) * limit;

    const conditions = [];

    if (input.status === 'active') {
      conditions.push(eq(users.isActive, true));
    } else if (input.status === 'disabled') {
      conditions.push(eq(users.isActive, false));
    }

    if (input.search) {
      conditions.push(
        sql`(${like(users.email, `%${input.search}%`)} OR ${like(users.name, `%${input.search}%`)})`,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [rows, countResult] = await Promise.all([
      db.select({
        id: users.id,
        email: users.email,
        name: users.name,
        isAdmin: users.isAdmin,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
        .from(users)
        .where(whereClause)
        .orderBy(users.createdAt)
        .limit(limit)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` })
        .from(users)
        .where(whereClause),
    ]);

    const total = Number(countResult[0]?.count ?? 0);

    return {
      users: rows.map((u) => ({
        ...u,
        createdAt: u.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
    };
  }

  static async toggleActive(userId: string, adminUserId: string) {
    if (userId === adminUserId) {
      throw new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot disable your own account');
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    const [updated] = await db.update(users)
      .set({ isActive: !user.isActive, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        isAdmin: users.isAdmin,
        isActive: users.isActive,
        createdAt: users.createdAt,
      });

    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  static async delete(userId: string, adminUserId: string) {
    if (userId === adminUserId) {
      throw new AppError(400, 'CANNOT_MODIFY_SELF', 'You cannot delete your own account');
    }

    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    await db.delete(users).where(eq(users.id, userId));

    return { message: 'User deleted successfully' };
  }
}
