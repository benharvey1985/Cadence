export type WorkoutOutcome = 'completed' | 'partial' | 'skipped';

export interface PrescriptionSegment {
  type: 'walk' | 'run';
  durationSeconds: number;
}

export interface WorkoutPrescription {
  schemaVersion: 1;
  generatorVersion: 'beginner-5k-v1';
  stageIndex: number;
  segments: PrescriptionSegment[];
}

export interface BeginnerStage {
  index: number;
  label: string;
  mainWork: PrescriptionSegment[];
}

export interface BeginnerRulesSnapshot {
  schemaVersion: 1;
  generatorVersion: 'beginner-5k-v1';
  sessionsPerWeek: number;
  sessionDays: number[];
  warmupMinutes: number;
  cooldownMinutes: number;
  initialStage: number;
  targetRpe: { min: number; max: number };
  stages: BeginnerStage[];
}

export interface ActivePlan {
  id: string;
  name: string;
  startDate: string;
  generatorVersion: string;
  rulesSnapshot: BeginnerRulesSnapshot | null;
  currentStage: number | null;
  timeZone: string;
  scheduleVersion: number;
  version?: number;
}

export interface SafetyLock {
  id: string;
  reasonCode: 'pain' | 'illness' | 'injury' | string;
  sourceLogId: string | null;
  createdAt: string;
}

export interface WorkoutCheckIn {
  perceivedEffort: number | null;
  skipReason: string | null;
  soreness: number | null;
  painFlag: boolean | null;
  illnessFlag: boolean | null;
  extraWalkBreaks: number | null;
  actualWorkoutType: 'run_walk' | 'easy_run' | null;
}

export interface WorkoutActual {
  id: string;
  date: string;
  distanceKm: string | null;
  durationMinutes: number;
  perceivedEffort: number | null;
  outcome: WorkoutOutcome | null;
  skipReason: string | null;
  soreness: number | null;
  painFlag: boolean | null;
  illnessFlag: boolean | null;
  extraWalkBreaks: number | null;
  actualWorkoutType: 'run_walk' | 'easy_run' | null;
  notes: string | null;
}

export interface ScheduledWorkout {
  id: string;
  dayIndex: number;
  workoutType: string;
  description: string | null;
  distanceKm: string | null;
  durationMinutes: number | null;
  plannedDistanceKm?: string | null;
  plannedDuration?: number | null;
  plannedDurationMinutes: number | null;
  prescription: WorkoutPrescription | null;
  paceTarget: string | null;
  scheduledDate: string | null;
  outcome: WorkoutOutcome | null;
  checkIn: WorkoutCheckIn;
  actual: WorkoutActual | null;
  status: 'planned' | 'logged' | 'skipped';
}

export interface FreeFormLog {
  id: string;
  date: string;
  distanceKm: string;
  durationMinutes: number;
  perceivedEffort?: number | null;
  notes?: string | null;
  status?: 'logged';
}

export type FreeFormDay = FreeFormLog | {
  date: string;
  logs: FreeFormLog[];
};

export interface WeeklyData {
  weekStart: string;
  weekEnd: string;
  weekNumber: number | null;
  phase: string | null;
  days: ScheduledWorkout[];
  freeFormDays: FreeFormDay[];
  activePlan: ActivePlan | null;
  activeSafetyLock: SafetyLock | null;
}

export interface RecommendationWorkoutState {
  workoutType: string;
  description: string | null;
  plannedDurationMinutes: number | null;
  prescription: WorkoutPrescription | null;
}

export interface FutureWorkoutDiff {
  id: string;
  scheduledDate: string;
  weekNumber: number;
  dayIndex: number;
  current: RecommendationWorkoutState;
  proposed: RecommendationWorkoutState;
  changed: boolean;
}

export interface Recommendation {
  action: 'progress' | 'repeat' | 'reduce' | 'hold' | 'stop';
  reasonCodes: string[];
  canApply: boolean;
  applyBlockers: string[];
  safetyLocked: boolean;
  currentStage: number;
  proposedStage: number;
  rulesVersion?: string;
  expectedScheduleVersion: number;
  asOfDate: string;
  futureWorkoutDiff: FutureWorkoutDiff[];
  previewFingerprint: string;
  evidenceFingerprint: string;
}
