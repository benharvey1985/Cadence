import { relations } from 'drizzle-orm';
import { planTemplates } from './plan-templates';
import { plans } from './plans';
import { planWeeks } from './plan-weeks';
import { planWorkouts } from './plan-workouts';
import { workoutLogs } from './workout-logs';
import { users } from './users';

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

export const planWorkoutsRelations = relations(planWorkouts, ({ one, many }) => ({
  week: one(planWeeks, {
    fields: [planWorkouts.planWeekId],
    references: [planWeeks.id],
  }),
  logs: many(workoutLogs),
}));

export const workoutLogsRelations = relations(workoutLogs, ({ one }) => ({
  user: one(users, {
    fields: [workoutLogs.userId],
    references: [users.id],
  }),
  plannedWorkout: one(planWorkouts, {
    fields: [workoutLogs.planWorkoutId],
    references: [planWorkouts.id],
  }),
}));
