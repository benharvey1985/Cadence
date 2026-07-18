import type { Request, Response } from 'express';
import { CommentService } from '../services/comment.service';

export class CommentController {
  static async list(req: Request, res: Response) {
    const comments = await CommentService.list(req.params.workoutLogId as string, req.user!.id);
    res.json({ data: comments, error: null });
  }

  static async create(req: Request, res: Response) {
    const comment = await CommentService.create(
      req.params.workoutLogId as string,
      req.user!.id,
      req.body.body,
    );
    res.status(201).json({ data: comment, error: null });
  }

  static async remove(req: Request, res: Response) {
    const result = await CommentService.delete(req.params.id as string, req.user!.id);
    res.json({ data: result, error: null });
  }
}
