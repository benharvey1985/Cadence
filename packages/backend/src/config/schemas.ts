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

// Optional so a cookie-only web client can post an empty or absent body.
export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').optional(),
}).strict();

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').optional(),
}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;

const syncTableChangesSchema = z.object({
  created: z.array(z.record(z.string(), z.unknown())),
  updated: z.array(z.record(z.string(), z.unknown())),
  deleted: z.array(z.string()),
}).strict();

export const syncRequestSchema = z.object({
  // Preserve pull's Date-parse semantics while rejecting malformed values at 400.
  lastPulledAt: z.string().refine(
    (value) => !Number.isNaN(Date.parse(value)),
    'lastPulledAt must be a valid date string',
  ).nullable(),
  changes: z.record(z.string(), syncTableChangesSchema)
    .refine(
      (changes) => Object.keys(changes).every((tableName) => [
        'workout_logs',
        'plans',
        'plan_weeks',
        'plan_workouts',
      ].includes(tableName)),
      'changes contains an unknown table',
    )
    .nullable(),
}).strict();

export type SyncRequestInput = z.infer<typeof syncRequestSchema>;

// Plan & Template schemas
// Anchored and bounded so malformed input cannot backtrack or reach the services (T-10-INPUT-01).
const RACE_TIME_REGEX = /^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)$/; // [H:]M:SS
const PACE_REGEX = /^\d+:[0-5]\d\/(km|mi)$/;
const raceTimeField = z.string().trim().regex(RACE_TIME_REGEX, 'Use H:MM:SS or MM:SS');
const racePaceField = z.string().trim().regex(PACE_REGEX, 'Use M:SS/km or M:SS/mi');

export const createPlanSchema = z.object({
  templateId: z.string().uuid(),
  name: z.string().min(1).max(100).optional(),
  raceDate: z.string().date(),
  startDate: z.string().date().optional(),
  timeZone: z.literal('UTC').optional(),
  daysPerWeek: z.number().int().min(2).max(7),
  durationWeeks: z.number().int().min(4).max(52),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  preferredLongRunDay: z.number().int().min(0).max(6).optional(),
  targetRacePace: racePaceField.optional(),
  targetRaceTime: raceTimeField.optional(),
});

export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  status: z.enum(['active', 'completed', 'archived', 'paused']).optional(),
  raceDate: z.string().date().optional(),
  startDate: z.string().date().optional(),
  daysPerWeek: z.number().int().min(2).max(7).optional(),
  durationWeeks: z.number().int().min(4).max(52).optional(),
  experienceLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(),
  preferredLongRunDay: z.number().int().min(0).max(6).optional(),
  targetRacePace: racePaceField.optional(),
  targetRaceTime: raceTimeField.nullable().optional(),
  timeZone: z.string().optional(),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const applyRecommendationSchema = z.object({
  expectedScheduleVersion: z.number().int().min(1),
  previewFingerprint: z.string().regex(/^[a-f0-9]{64}$/, 'Preview fingerprint must be 64 lowercase hex characters'),
  asOfDate: z.string().date(),
}).strict();

export type ApplyRecommendationInput = z.infer<typeof applyRecommendationSchema>;

export const sharePlanSchema = z.object({
  recipientEmail: z.string().trim().email('Invalid email address'),
}).strict();

export type SharePlanInput = z.infer<typeof sharePlanSchema>;

// Template Config validation schemas
const phaseSchema = z.object({
  percentage: z.number().min(0).max(1),
  weeklyMileageIncrease: z.number().optional(),
  weeklyMileageDecrease: z.number().optional(),
});

const intensityZonesSchema = z.object({
  easy: z.object({ paceBufferPerKm: z.string() }),
  tempo: z.object({ paceOffsetPerKm: z.string() }),
  interval: z.object({ paceOffsetPerKm: z.string(), repetitions: z.array(z.number()).optional() }),
  longRun: z.object({ paceBufferPerKm: z.string() }),
});

const baseTemplateConfigSchema = z.object({
  phases: z.object({
    base: phaseSchema,
    build: phaseSchema,
    peak: phaseSchema,
    taper: phaseSchema,
  }),
  intensityZones: intensityZonesSchema,
  defaultDurationWeeks: z.number().int().positive(),
  defaultDaysPerWeek: z.number().int().min(2).max(7),
});

export const beginnerPlanConfigSchema = baseTemplateConfigSchema.extend({
  tier: z.literal('beginner'),
  schemaVersion: z.literal(1),
  generatorVersion: z.literal('beginner-5k-v1'),
  sessionsPerWeek: z.literal(3),
  sessionDays: z.tuple([z.literal(1), z.literal(3), z.literal(5)]),
  warmupMinutes: z.literal(5),
  cooldownMinutes: z.literal(5),
  initialStage: z.literal(0),
  targetRpe: z.object({ min: z.literal(2), max: z.literal(4) }),
  stages: z.array(z.object({
    index: z.number().int(),
    label: z.string(),
    mainWork: z.array(z.object({
      type: z.enum(['walk', 'run']),
      durationSeconds: z.number().int().positive(),
    })),
  })),
});

export const legacyTemplateConfigSchema = baseTemplateConfigSchema.extend({
  tier: z.literal('legacy'),
}).passthrough();

export const intermediatePlanConfigSchema = baseTemplateConfigSchema.extend({
  tier: z.literal('intermediate'),
  qualitySessionsPerWeek: z.literal(2),
  longRunProgression: z.enum(['moderate', 'aggressive']),
  maxWeeklyMileage: z.number().positive().max(100),
  cohortWindowSessions: z.literal(4),
});

export const advancedPlanConfigSchema = baseTemplateConfigSchema.extend({
  tier: z.literal('advanced'),
  qualitySessionsPerWeek: z.literal(3),
  longRunProgression: z.literal('aggressive'),
  maxWeeklyMileage: z.number().positive().max(150),
  includesDoubleDays: z.boolean(),
  cohortWindowSessions: z.literal(5),
});

export const tieredPlanConfigSchema = z.discriminatedUnion('tier', [
  beginnerPlanConfigSchema,
  intermediatePlanConfigSchema,
  advancedPlanConfigSchema,
  legacyTemplateConfigSchema,
]);

export type BeginnerPlanConfigInput = z.infer<typeof beginnerPlanConfigSchema>;
export type LegacyTemplateConfigInput = z.infer<typeof legacyTemplateConfigSchema>;
export type IntermediatePlanConfigInput = z.infer<typeof intermediatePlanConfigSchema>;
export type AdvancedPlanConfigInput = z.infer<typeof advancedPlanConfigSchema>;
export type TieredPlanConfigInput = z.infer<typeof tieredPlanConfigSchema>;

// Workout log schemas
export type WorkoutLogOutcome = 'completed' | 'partial' | 'skipped';

const workoutLogMetadataShape = {
  date: z.string().date(),
  perceivedEffort: z.number().int().min(1).max(10).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  heartRateAvg: z.number().int().positive().optional().nullable(),
  heartRateMax: z.number().int().positive().optional().nullable(),
  elevationGain: z.number().int().optional().nullable(),
  temperature: z.number().int().optional().nullable(),
  weatherConditions: z.string().max(50).optional().nullable(),
  routeName: z.string().max(100).optional().nullable(),
  shoes: z.string().max(100).optional().nullable(),
};

const v0CheckInShape = {
  outcome: z.undefined().optional(),
  skipReason: z.null().optional(),
  soreness: z.null().optional(),
  painFlag: z.null().optional(),
  illnessFlag: z.null().optional(),
  extraWalkBreaks: z.null().optional(),
  actualWorkoutType: z.null().optional(),
};

const v0WorkoutLogSchema = z.object({
  ...workoutLogMetadataShape,
  ...v0CheckInShape,
  planWorkoutId: z.string().uuid().optional().nullable(),
  distanceKm: z.number().positive(),
  durationMinutes: z.number().int().positive(),
}).strict();

const v1CompletedWorkoutLogSchema = z.object({
  ...workoutLogMetadataShape,
  outcome: z.literal('completed'),
  planWorkoutId: z.string().uuid(),
  distanceKm: z.number().nonnegative().optional().nullable(),
  durationMinutes: z.number().int().positive(),
  skipReason: z.null().optional(),
  soreness: z.number().int().min(0).max(10),
  painFlag: z.boolean(),
  illnessFlag: z.boolean(),
  extraWalkBreaks: z.number().int().min(0).max(20),
  actualWorkoutType: z.enum(['run_walk', 'easy_run']),
}).strict();

const v1PartialWorkoutLogSchema = z.object({
  ...workoutLogMetadataShape,
  outcome: z.literal('partial'),
  planWorkoutId: z.string().uuid(),
  distanceKm: z.number().nonnegative().optional().nullable(),
  durationMinutes: z.number().int().positive(),
  skipReason: z.null().optional(),
  soreness: z.number().int().min(0).max(10),
  painFlag: z.boolean(),
  illnessFlag: z.boolean(),
  extraWalkBreaks: z.number().int().min(0).max(20),
  actualWorkoutType: z.enum(['run_walk', 'easy_run']),
}).strict();

const v1SkippedWorkoutLogSchema = z.object({
  ...workoutLogMetadataShape,
  outcome: z.literal('skipped'),
  planWorkoutId: z.string().uuid(),
  distanceKm: z.union([z.literal(0), z.null()]).optional(),
  durationMinutes: z.literal(0),
  skipReason: z.enum(['schedule', 'fatigue', 'illness', 'injury', 'weather', 'other']),
  perceivedEffort: z.null().optional(),
  soreness: z.null().optional(),
  painFlag: z.boolean(),
  illnessFlag: z.boolean(),
  extraWalkBreaks: z.null().optional(),
  actualWorkoutType: z.null().optional(),
}).strict();

export const createWorkoutLogSchema = z.union([
  v0WorkoutLogSchema,
  v1CompletedWorkoutLogSchema,
  v1PartialWorkoutLogSchema,
  v1SkippedWorkoutLogSchema,
]);

/**
 * Updates are intentionally partial. The service validates the merged final
 * state so an outcome-only transition cannot bypass the create invariants.
 */
export const updateWorkoutLogSchema = z.object({
  planWorkoutId: z.string().uuid().nullable().optional(),
  distanceKm: z.number().nonnegative().nullable().optional(),
  durationMinutes: z.number().int().nonnegative().optional(),
  outcome: z.enum(['completed', 'partial', 'skipped']).optional(),
  skipReason: z.enum(['schedule', 'fatigue', 'illness', 'injury', 'weather', 'other']).nullable().optional(),
  soreness: z.number().int().min(0).max(10).nullable().optional(),
  painFlag: z.boolean().nullable().optional(),
  illnessFlag: z.boolean().nullable().optional(),
  extraWalkBreaks: z.number().int().min(0).max(20).nullable().optional(),
  actualWorkoutType: z.enum(['run_walk', 'easy_run']).nullable().optional(),
  ...workoutLogMetadataShape,
  date: z.string().date().optional(),
}).strict().superRefine((input, ctx) => {
  if (input.outcome === undefined) {
    if (input.distanceKm !== undefined && input.distanceKm !== null && input.distanceKm <= 0) {
      ctx.addIssue({ code: 'custom', path: ['distanceKm'], message: 'Distance must be positive' });
    }
    if (input.durationMinutes !== undefined && input.durationMinutes <= 0) {
      ctx.addIssue({ code: 'custom', path: ['durationMinutes'], message: 'Duration must be positive' });
    }
    return;
  }

  if (input.outcome === 'skipped') {
    if (input.durationMinutes !== undefined && input.durationMinutes !== 0) {
      ctx.addIssue({ code: 'custom', path: ['durationMinutes'], message: 'Skipped workouts require zero duration' });
    }
    if (input.distanceKm !== undefined && input.distanceKm !== null && input.distanceKm !== 0) {
      ctx.addIssue({ code: 'custom', path: ['distanceKm'], message: 'Skipped workouts cannot have distance' });
    }
    const forbiddenValues = [
      input.perceivedEffort,
      input.soreness,
      input.extraWalkBreaks,
      input.actualWorkoutType,
    ];
    if (forbiddenValues.some((value) => value !== undefined && value !== null)) {
      ctx.addIssue({ code: 'custom', path: ['outcome'], message: 'Skipped workouts cannot include run check-in fields' });
    }
    return;
  }

  if (input.durationMinutes !== undefined && input.durationMinutes <= 0) {
    ctx.addIssue({ code: 'custom', path: ['durationMinutes'], message: 'Duration must be positive' });
  }
  if (input.skipReason !== undefined && input.skipReason !== null) {
    ctx.addIssue({ code: 'custom', path: ['skipReason'], message: 'Completed workouts cannot have a skip reason' });
  }
});

export type CreateWorkoutLogInput = z.infer<typeof createWorkoutLogSchema>;
export type UpdateWorkoutLogInput = z.infer<typeof updateWorkoutLogSchema>;

export const SAFETY_LOCK_CLEAR_CONFIRMATION = 'CLEAR_SAFETY_LOCK';

export const clearSafetyLockSchema = z.object({
  lockId: z.string().uuid(),
  confirmation: z.literal(SAFETY_LOCK_CLEAR_CONFIRMATION),
  note: z.string().trim().min(1).max(1000).optional(),
}).strict();

export type ClearSafetyLockInput = z.infer<typeof clearSafetyLockSchema>;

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