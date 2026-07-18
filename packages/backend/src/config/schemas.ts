import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;

// Plan & Template schemas
export const createPlanSchema = z.object({
  templateId: z.string().uuid(),
  name: z.string().min(1).max(100).optional(),
  raceDate: z.string().date(),
  daysPerWeek: z.number().int().min(2).max(7),
  durationWeeks: z.number().int().min(4).max(52),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  preferredLongRunDay: z.number().int().min(0).max(6).optional(),
  targetRacePace: z.string().optional(),
});

export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  status: z.enum(['active', 'completed', 'archived']).optional(),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

// Workout log schemas
export const createWorkoutLogSchema = z.object({
  planWorkoutId: z.string().uuid().optional().nullable(),
  date: z.string().date(),
  distanceKm: z.number().positive(),
  durationMinutes: z.number().int().positive(),
  perceivedEffort: z.number().int().min(1).max(10).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  heartRateAvg: z.number().int().positive().optional().nullable(),
  heartRateMax: z.number().int().positive().optional().nullable(),
  elevationGain: z.number().int().optional().nullable(),
  temperature: z.number().int().optional().nullable(),
  weatherConditions: z.string().max(50).optional().nullable(),
  routeName: z.string().max(100).optional().nullable(),
  shoes: z.string().max(100).optional().nullable(),
});

export const updateWorkoutLogSchema = createWorkoutLogSchema.partial();

export type CreateWorkoutLogInput = z.infer<typeof createWorkoutLogSchema>;
export type UpdateWorkoutLogInput = z.infer<typeof updateWorkoutLogSchema>;

// Social schemas
export const createClubSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

export const updateClubSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  isPublic: z.boolean().optional(),
});

export const friendRequestSchema = z.object({
  addresseeId: z.string().uuid(),
});

export const sendMessageSchema = z.object({
  receiverId: z.string().uuid(),
  body: z.string().min(1).max(2000),
});

export const createCommentSchema = z.object({
  body: z.string().min(1).max(1000),
});

export type CreateClubInput = z.infer<typeof createClubSchema>;
export type UpdateClubInput = z.infer<typeof updateClubSchema>;
export type FriendRequestInput = z.infer<typeof friendRequestSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
