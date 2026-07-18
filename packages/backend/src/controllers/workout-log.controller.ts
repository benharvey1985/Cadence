import type { Request, Response } from 'express';
import { WorkoutLogService } from '../services/workout-log.service';

export class WorkoutLogController {
  static async create(req: Request, res: Response) {
    const result = await WorkoutLogService.create(req.user!.id, req.body);
    res.status(201).json({ data: result, error: null });
  }

  static async getById(req: Request, res: Response) {
    const result = await WorkoutLogService.getById(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async update(req: Request, res: Response) {
    const result = await WorkoutLogService.update(req.params.id as string, req.user!.id, req.body);
    res.json({ data: result, error: null });
  }

  static async remove(req: Request, res: Response) {
    await WorkoutLogService.delete(req.params.id as string, req.user!.id);
    res.json({ data: { message: 'Workout log deleted' }, error: null });
  }

  static async getWeekly(req: Request, res: Response) {
    const date = (req.query.date as string) || new Date().toISOString().slice(0, 10);
    const result = await WorkoutLogService.getWeeklyView(req.user!.id, date);
    res.json({ data: result, error: null, meta: { weekStart: date } });
  }
}
