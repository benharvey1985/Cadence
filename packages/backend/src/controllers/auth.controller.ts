import type { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';

export class AuthController {
  static async me(req: Request, res: Response) {
    res.json({ data: { id: req.user!.id, email: req.user!.email, isAdmin: req.user!.isAdmin }, error: null });
  }

  static async register(req: Request, res: Response) {
    const result = await AuthService.register(req.body);
    res.status(201).json({ data: result, error: null });
  }

  static async login(req: Request, res: Response) {
    const result = await AuthService.login(req.body);
    res.json({ data: result, error: null });
  }

  static async refresh(req: Request, res: Response) {
    const { refreshToken } = req.body;
    const result = await AuthService.refresh(refreshToken);
    res.json({ data: result, error: null });
  }

  static async logout(req: Request, res: Response) {
    const { refreshToken } = req.body;
    await AuthService.logout(refreshToken);
    res.json({ data: { message: 'Logged out successfully' }, error: null });
  }
}
