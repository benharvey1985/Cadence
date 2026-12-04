import type { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import {
  REFRESH_COOKIE,
  clearRefreshCookieOptions,
  readRefreshCookie,
  refreshCookieOptions,
} from '../lib/cookies';
import { AppError } from '../middleware/error.middleware';

export class AuthController {
  static async me(req: Request, res: Response) {
    res.json({ data: { id: req.user!.id, email: req.user!.email, isAdmin: req.user!.isAdmin }, error: null });
  }

  static async register(req: Request, res: Response) {
    const result = await AuthService.register(req.body);
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());
    res.status(201).json({ data: result, error: null });
  }

  static async login(req: Request, res: Response) {
    const result = await AuthService.login(req.body);
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());
    res.json({ data: result, error: null });
  }

  static async refresh(req: Request, res: Response) {
    const bodyToken: string | undefined = req.body?.refreshToken;
    const token = bodyToken ?? readRefreshCookie(req.headers.cookie);
    if (!token) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid or expired refresh token');
    }

    const result = await AuthService.refresh(token);
    res.cookie(REFRESH_COOKIE, result.refreshToken, refreshCookieOptions());

    // Body mode is mobile, which needs the rotated pair. Cookie mode is the web
    // client: never hand it a refresh token, or XSS can read a 7-day credential.
    const data = bodyToken
      ? result
      : { accessToken: result.accessToken, user: result.user };
    res.json({ data, error: null });
  }

  static async logout(req: Request, res: Response) {
    const token: string | undefined = req.body?.refreshToken ?? readRefreshCookie(req.headers.cookie);
    if (token) await AuthService.logout(token);

    res.clearCookie(REFRESH_COOKIE, clearRefreshCookieOptions());
    res.json({ data: { message: 'Logged out successfully' }, error: null });
  }
}
