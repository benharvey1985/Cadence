import type { Request, Response } from 'express';
import { TemplateService } from '../services/template.service';

export class TemplateController {
  static async list(_req: Request, res: Response) {
    const templates = await TemplateService.listAll();
    res.json({ data: templates, error: null });
  }

  static async getById(req: Request, res: Response) {
    const template = await TemplateService.getById(req.params.id as string);
    res.json({ data: template, error: null });
  }
}
