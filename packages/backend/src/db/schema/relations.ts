import { relations } from 'drizzle-orm';
import { planTemplates } from './plan-templates';
import { plans } from './plans';
import { planWeeks } from './plan-weeks';
import { planWorkouts } from './plan-workouts';
import { planRevisions } from './plan-revisions';
import { workoutLogs } from './workout-logs';
import { planSafetyLocks } from './plan-safety-locks';
import { users } from './users';
import { clubs } from './clubs';
import { clubMembers } from './club-members';
import { friendships } from './friendships';
import { activityEntries } from './activity-entries';
import { workoutComments } from './workout-comments';
import { messages } from './messages';
import { milestoneCelebrations } from './milestone-celebrations';

export const plansRelations = relations(plans, ({ one, many }) => ({
  template: one(planTemplates, {
    fields: [plans.templateId],
    references: [planTemplates.id],
  }),
  weeks: many(planWeeks),
  safetyLocks: many(planSafetyLocks),
  revisions: many(planRevisions),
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

export const workoutLogsRelations = relations(workoutLogs, ({ one, many }) => ({
  user: one(users, {
    fields: [workoutLogs.userId],
    references: [users.id],
  }),
  plannedWorkout: one(planWorkouts, {
    fields: [workoutLogs.planWorkoutId],
    references: [planWorkouts.id],
  }),
  comments: many(workoutComments),
  activityEntry: one(activityEntries, {
    fields: [workoutLogs.id],
    references: [activityEntries.workoutLogId],
  }),
  safetyLocks: many(planSafetyLocks),
}));

export const planSafetyLocksRelations = relations(planSafetyLocks, ({ one }) => ({
  plan: one(plans, {
    fields: [planSafetyLocks.planId],
    references: [plans.id],
  }),
  sourceLog: one(workoutLogs, {
    fields: [planSafetyLocks.sourceLogId],
    references: [workoutLogs.id],
  }),
  clearedByUser: one(users, {
    fields: [planSafetyLocks.clearedByUserId],
    references: [users.id],
  }),
}));

// Social relations
export const clubsRelations = relations(clubs, ({ one, many }) => ({
  creator: one(users, {
    fields: [clubs.createdBy],
    references: [users.id],
  }),
  members: many(clubMembers),
}));

export const clubMembersRelations = relations(clubMembers, ({ one }) => ({
  club: one(clubs, {
    fields: [clubMembers.clubId],
    references: [clubs.id],
  }),
  user: one(users, {
    fields: [clubMembers.userId],
    references: [users.id],
  }),
}));

export const friendshipsRelations = relations(friendships, ({ one }) => ({
  requester: one(users, {
    fields: [friendships.requesterId],
    references: [users.id],
  }),
  addressee: one(users, {
    fields: [friendships.addresseeId],
    references: [users.id],
  }),
}));

export const activityEntriesRelations = relations(activityEntries, ({ one }) => ({
  user: one(users, {
    fields: [activityEntries.userId],
    references: [users.id],
  }),
  workoutLog: one(workoutLogs, {
    fields: [activityEntries.workoutLogId],
    references: [workoutLogs.id],
  }),
}));

export const workoutCommentsRelations = relations(workoutComments, ({ one }) => ({
  workoutLog: one(workoutLogs, {
    fields: [workoutComments.workoutLogId],
    references: [workoutLogs.id],
  }),
  user: one(users, {
    fields: [workoutComments.userId],
    references: [users.id],
  }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
  }),
  receiver: one(users, {
    fields: [messages.receiverId],
    references: [users.id],
  }),
}));

export const usersRelations = relations(users, ({ many }) => ({
  milestoneCelebrations: many(milestoneCelebrations),
}));

export const milestoneCelebrationsRelations = relations(milestoneCelebrations, ({ one }) => ({
  user: one(users, {
    fields: [milestoneCelebrations.userId],
    references: [users.id],
  }),
}));
