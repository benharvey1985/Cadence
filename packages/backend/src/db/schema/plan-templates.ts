import { pgTable, uuid, text, timestamp, decimal, integer, jsonb } from 'drizzle-orm/pg-core';

export type TemplateConfig = {
  phases: {
    base: { percentage: number; weeklyMileageIncrease: number };
    build: { percentage: number; weeklyMileageIncrease: number };
    peak: { percentage: number; weeklyMileageIncrease: number };
    taper: { percentage: number; weeklyMileageDecrease: number };
  };
  intensityZones: {
    easy: { paceBufferPerKm: string };
    tempo: { paceOffsetPerKm: string };
    interval: { paceOffsetPerKm: string; repetitions?: number[] };
    longRun: { paceBufferPerKm: string };
  };
  defaultDurationWeeks: number;
  defaultDaysPerWeek: number;
};

export const planTemplates = pgTable('plan_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  distanceKm: decimal('distance_km', { precision: 6, scale: 2 }).notNull(),
  defaultDurationWeeks: integer('default_duration_weeks').notNull(),
  defaultDaysPerWeek: integer('default_days_per_week').notNull(),
  config: jsonb('config').$type<TemplateConfig>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
