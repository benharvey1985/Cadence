import type { Request, Response } from 'express';
import { MessageService } from '../services/message.service';

export class MessageController {
  static async getConversations(req: Request, res: Response) {
    const conversations = await MessageService.getConversations(req.user!.id);
    res.json({ data: conversations, error: null });
  }

  static async getThread(req: Request, res: Response) {
    const thread = await MessageService.getThread(req.user!.id, req.params.userId as string);
    res.json({ data: thread, error: null });
  }

  static async send(req: Request, res: Response) {
    const message = await MessageService.send(req.user!.id, req.body);
    res.status(201).json({ data: message, error: null });
  }

  static async markRead(req: Request, res: Response) {
    const message = await MessageService.markRead(req.params.id as string, req.user!.id);
    res.json({ data: message, error: null });
  }
}
