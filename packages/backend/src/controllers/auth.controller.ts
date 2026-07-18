import type { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { env } from '../config/env';

const ACCESS_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api',
  maxAge: 15 * 60 * 1000, // 15 min
};

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

function setTokenCookies(res: Response, accessToken: string, refreshToken: string) {
  res.cookie('accessToken', accessToken, ACCESS_COOKIE_OPTIONS);
  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS);
}

function clearTokenCookies(res: Response) {
  res.clearCookie('accessToken', ACCESS_COOKIE_OPTIONS);
  res.clearCookie('refreshToken', REFRESH_COOKIE_OPTIONS);
}

function isMobileRequest(req: Request): boolean {
  return req.headers['x-client-type'] === 'mobile';
}

function buildAuthData(result: { user: { id: string; email: string; name: string | null; isAdmin: boolean }; accessToken: string; refreshToken: string }, req: Request) {
  const data: Record<string, unknown> = { user: result.user };
  if (isMobileRequest(req)) {
    data.accessToken = result.accessToken;
    data.refreshToken = result.refreshToken;
  }
  return data;
}

export class AuthController {
  static async me(req: Request, res: Response) {
    res.json({ data: { id: req.user!.id, email: req.user!.email, name: req.user!.name, isAdmin: req.user!.isAdmin }, error: null });
  }

  static async register(req: Request, res: Response) {
    const result = await AuthService.register(req.body);
    setTokenCookies(res, result.accessToken, result.refreshToken);
    res.status(201).json({ data: buildAuthData(result, req), error: null });
  }

  static async login(req: Request, res: Response) {
    const result = await AuthService.login(req.body);
    setTokenCookies(res, result.accessToken, result.refreshToken);
    res.json({ data: buildAuthData(result, req), error: null });
  }

  static async refresh(req: Request, res: Response) {
    const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;
    if (!refreshToken) {
      res.status(400).json({
        data: null,
        error: { code: 'VALIDATION_ERROR', message: 'Refresh token is required' },
      });
      return;
    }
    const result = await AuthService.refresh(refreshToken);
    setTokenCookies(res, result.accessToken, result.refreshToken);
    res.json({ data: buildAuthData(result, req), error: null });
  }

  static async logout(req: Request, res: Response) {
    const refreshToken = req.body.refreshToken || req.cookies?.refreshToken;
    if (refreshToken) {
      await AuthService.logout(refreshToken).catch(() => {});
    }
    clearTokenCookies(res);
    res.json({ data: { message: 'Logged out successfully' }, error: null });
  }
}
