import bcrypt from 'bcrypt';
import { eq, sql } from 'drizzle-orm';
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
    const existing = await db.select().from(users)
      .where(sql`lower(${users.email}) = ${email}`).limit(1);
    if (existing.length > 0) {
      throw new AppError(409, 'EMAIL_EXISTS', 'A user with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    // First registered user gets admin role
    const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
    const isAdmin = existingUsers.length === 0;

    const [user] = await db.insert(users).values({
      email,
      passwordHash,
      name: input.name ?? null,
      isAdmin,
      isActive: true,
    }).returning();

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
    if (!user) {
      throw new AppError(401, 'USER_NOT_FOUND', 'User not found');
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

    await db.insert(refreshTokens).values({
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
