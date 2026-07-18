import type { Request, Response } from 'express';
import { ClubService } from '../services/club.service';

export class ClubController {
  static async create(req: Request, res: Response) {
    const club = await ClubService.create(req.user!.id, req.body);
    res.status(201).json({ data: club, error: null });
  }

  static async list(req: Request, res: Response) {
    const clubs = await ClubService.list(req.user!.id);
    res.json({ data: clubs, error: null });
  }

  static async getById(req: Request, res: Response) {
    const club = await ClubService.getById(req.params.id as string, req.user!.id);
    res.json({ data: club, error: null });
  }

  static async update(req: Request, res: Response) {
    const club = await ClubService.update(req.params.id as string, req.user!.id, req.body);
    res.json({ data: club, error: null });
  }

  static async remove(req: Request, res: Response) {
    await ClubService.delete(req.params.id as string, req.user!.id);
    res.json({ data: { message: 'Club deleted' }, error: null });
  }

  static async join(req: Request, res: Response) {
    const result = await ClubService.join(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async removeMember(req: Request, res: Response) {
    const result = await ClubService.removeMember(
      req.params.id as string,
      req.user!.id,
      req.params.userId as string,
    );
    res.json({ data: result, error: null });
  }

  static async leaderboard(req: Request, res: Response) {
    const leaderboard = await ClubService.getLeaderboard(req.params.id as string, req.user!.id);
    res.json({ data: leaderboard, error: null, meta: { clubId: req.params.id } });
  }
}
