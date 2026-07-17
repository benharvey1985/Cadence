import { relations } from 'drizzle-orm';
import { planTemplates } from './plan-templates';
import { plans } from './plans';
import { planWeeks } from './plan-weeks';
import { planWorkouts } from './plan-workouts';

export const plansRelations = relations(plans, ({ one, many }) => ({
  template: one(planTemplates, {
    fields: [plans.templateId],
    references: [planTemplates.id],
  }),
  weeks: many(planWeeks),
}));

export const planWeeksRelations = relations(planWeeks, ({ one, many }) => ({
  plan: one(plans, {
    fields: [planWeeks.planId],
    references: [plans.id],
  }),
  workouts: many(planWorkouts),
}));

export const planWorkoutsRelations = relations(planWorkouts, ({ one }) => ({
  week: one(planWeeks, {
    fields: [planWorkouts.planWeekId],
    references: [planWeeks.id],
  }),
}));
