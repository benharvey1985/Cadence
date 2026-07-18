import type { Request, Response } from 'express';
import { UserService } from '../services/user.service';

export class UserController {
  static async list(req: Request, res: Response) {
    const { page, limit, status, search } = req.query;
    const result = await UserService.list({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      status: status as 'active' | 'disabled' | 'all' | undefined,
      search: search as string | undefined,
    });
    res.json({ data: result.users, meta: { total: result.total, page: result.page, limit: result.limit }, error: null });
  }

  static async toggleActive(req: Request, res: Response) {
    const result = await UserService.toggleActive(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async delete(req: Request, res: Response) {
    const result = await UserService.delete(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }
}
