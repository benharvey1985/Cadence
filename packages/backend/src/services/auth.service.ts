import bcrypt from 'bcrypt';
import { and, eq, lt, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../db';
import { users } from '../db/schema/users';
import { refreshTokens } from '../db/schema/refresh-tokens';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt';
import { AppError } from '../middleware/error.middleware';

const BCRYPT_ROUNDS = 12;

interface RegisterInput {
  email: string;
  password: string;
  name?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; name: string | null; isAdmin: boolean };
}

export class AuthService {
  static async register(input: RegisterInput): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    let user: typeof users.$inferSelect;
    try {
      user = await db.transaction(async (tx) => {
        // Serialise "first user becomes admin" and the duplicate-email check so
        // two concurrent registrations cannot both win (audit #5).
        await tx.execute(sql`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`);

        const [existing] = await tx.select({ id: users.id }).from(users)
          .where(sql`lower(${users.email}) = ${email}`).limit(1);
        if (existing) {
          throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists');
        }

        const existingUsers = await tx.select({ id: users.id }).from(users).limit(1);
        const isAdmin = existingUsers.length === 0;

        const [created] = await tx.insert(users).values({
          email,
          passwordHash,
          name: input.name ?? null,
          isAdmin,
          isActive: true,
        }).returning();
        return created;
      });
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists');
      }
      throw err;
    }

    return this.generateTokenPair(user);
  }

  static async login(input: LoginInput): Promise<AuthResult> {
    const [user] = await db.select().from(users)
      .where(sql`lower(${users.email}) = ${input.email.trim().toLowerCase()}`).limit(1);
    if (!user) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    if (!user.isActive) {
      throw new AppError(401, 'ACCOUNT_DISABLED', 'This account has been disabled');
    }

    return this.generateTokenPair(user);
  }

  static async refresh(refreshTokenStr: string): Promise<AuthResult> {
    let payload;
    try {
      payload = await verifyRefreshToken(refreshTokenStr);
    } catch {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token');
    }

    const [stored] = await db.select()
      .from(refreshTokens)
      .where(eq(refreshTokens.id, payload.jti))
      .limit(1);

    if (!stored || stored.revoked) {
      // Token reuse detected — revoke all tokens for user (family rotation)
      if (stored?.userId) {
        await db.update(refreshTokens)
          .set({ revoked: true })
          .where(eq(refreshTokens.userId, stored.userId));
      }
      throw new AppError(401, 'TOKEN_REUSE', 'Refresh token has been revoked');
    }

    // Revoke used token (rotation)
    await db.update(refreshTokens)
      .set({ revoked: true })
      .where(eq(refreshTokens.id, payload.jti));

    const [user] = await db.select().from(users).where(eq(users.id, payload.sub)).limit(1);
    if (!user || !user.isActive) {
      throw new AppError(401, 'USER_NOT_FOUND', 'User not found or disabled');
    }

    return this.generateTokenPair(user);
  }

  static async logout(refreshTokenStr: string): Promise<void> {
    let payload;
    try {
      payload = await verifyRefreshToken(refreshTokenStr);
    } catch {
      // Token already invalid — logout is best-effort
      return;
    }

    await db.update(refreshTokens)
      .set({ revoked: true })
      .where(eq(refreshTokens.id, payload.jti));
  }

  private static async generateTokenPair(user: { id: string; email: string; name: string | null; isAdmin: boolean }): Promise<AuthResult> {
    const jti = randomUUID();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    // Keep the table bounded: drop this user's expired rows on issue.
    await db.delete(refreshTokens)
      .where(and(eq(refreshTokens.userId, user.id), lt(refreshTokens.expiresAt, new Date())));

    // The id is the jti: refresh lookup and rotation are keyed on it.
    await db.insert(refreshTokens).values({
      id: jti,
      userId: user.id,
      tokenHash: jti,
      expiresAt,
    });

    const accessToken = await signAccessToken({
      sub: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    });

    const refreshToken = await signRefreshToken({
      sub: user.id,
      jti,
    });

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin },
    };
  }
}
