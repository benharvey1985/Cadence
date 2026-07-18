import type { Request, Response } from 'express';
import { FeedService } from '../services/feed.service';

export class FeedController {
  static async getFeed(req: Request, res: Response) {
    const cursor = req.query.cursor as string | undefined;
    const feed = await FeedService.getFeed(req.user!.id, cursor);
    res.json({ data: feed.entries, error: null, meta: { nextCursor: feed.nextCursor } });
  }
}
