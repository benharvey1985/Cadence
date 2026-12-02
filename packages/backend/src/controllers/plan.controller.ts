import type { Request, Response } from 'express';
import { PlanService } from '../services/plan.service';

export class PlanController {
  static async create(req: Request, res: Response) {
    const plan = await PlanService.create(req.user!.id, req.body);
    res.status(201).json({ data: plan, error: null });
  }

  static async list(req: Request, res: Response) {
    const plans = await PlanService.listByUser(req.user!.id);
    res.json({ data: plans, error: null });
  }

  static async getById(req: Request, res: Response) {
    const plan = await PlanService.getWithSchedule(req.params.id as string, req.user!.id);
    res.json({ data: plan, error: null });
  }

  static async progress(req: Request, res: Response) {
    const stats = await PlanService.getProgressStats(req.params.id as string, req.user!.id);
    res.json({ data: stats, error: null });
  }

  static async projection(req: Request, res: Response) {
    const projection = await PlanService.getProjection(req.params.id as string, req.user!.id);
    res.json({ data: projection, error: null });
  }

  static async update(req: Request, res: Response) {
    const plan = await PlanService.update(req.params.id as string, req.user!.id, req.body);
    res.json({ data: plan, error: null });
  }

  static async remove(req: Request, res: Response) {
    await PlanService.delete(req.params.id as string, req.user!.id);
    res.json({ data: { message: 'Plan deleted' }, error: null });
  }

  static async duplicate(req: Request, res: Response) {
    const newPlanId = await PlanService.duplicate(req.params.id as string, req.user!.id);
    res.status(201).json({ data: { newPlanId }, error: null });
  }

  static async share(req: Request, res: Response) {
    const newPlanId = await PlanService.share(req.params.id as string, req.user!.id, req.body);
    res.status(201).json({ data: { newPlanId }, error: null });
  }
}
