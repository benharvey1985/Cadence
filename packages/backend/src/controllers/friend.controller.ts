import type { Request, Response } from 'express';
import { FriendService } from '../services/friend.service';

export class FriendController {
  static async request(req: Request, res: Response) {
    const result = await FriendService.request(req.user!.id, req.body);
    res.status(201).json({ data: result, error: null });
  }

  static async accept(req: Request, res: Response) {
    const result = await FriendService.accept(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async reject(req: Request, res: Response) {
    const result = await FriendService.reject(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }

  static async list(req: Request, res: Response) {
    const friends = await FriendService.list(req.user!.id);
    res.json({ data: friends, error: null });
  }

  static async listPending(req: Request, res: Response) {
    const pending = await FriendService.listPending(req.user!.id);
    res.json({ data: pending, error: null });
  }

  static async unfriend(req: Request, res: Response) {
    const result = await FriendService.unfriend(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }
}
