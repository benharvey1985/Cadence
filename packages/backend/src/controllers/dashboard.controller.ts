import type { Request, Response } from 'express';
import { DashboardService } from '../services/dashboard.service';

export class DashboardController {
  static async getDashboard(req: Request, res: Response) {
    const dashboard = await DashboardService.getDashboardData(req.user!.id);
    res.json({ data: dashboard, error: null });
  }
}
