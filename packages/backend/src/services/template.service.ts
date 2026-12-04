import { eq } from 'drizzle-orm';
import { db } from '../db';
import { planTemplates } from '../db/schema/plan-templates';
import { AppError } from '../middleware/error.middleware';

export class TemplateService {
  static async listAll() {
    return db.select({
      id: planTemplates.id,
      slug: planTemplates.slug,
      version: planTemplates.version,
      generatorVersion: planTemplates.generatorVersion,
      name: planTemplates.name,
      description: planTemplates.description,
      distanceKm: planTemplates.distanceKm,
      defaultDurationWeeks: planTemplates.defaultDurationWeeks,
      defaultDaysPerWeek: planTemplates.defaultDaysPerWeek,
    }).from(planTemplates);
  }

  static async getById(id: string) {
    const [template] = await db.select()
      .from(planTemplates)
      .where(eq(planTemplates.id, id))
      .limit(1);

    if (!template) {
      throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Template not found');
    }

    return template;
  }
}
