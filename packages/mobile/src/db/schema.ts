import { appSchema, tableSchema } from '@nozbe/watermelondb';

/**
 * WatermelonDB schema matching the backend Drizzle schema.
 * Column names use camelCase to match the JSON keys returned by the backend sync endpoint.
 */
export const cadenceSchema = appSchema({
  version: 1,
  tables: [
    tableSchema({
      name: 'workout_logs',
      columns: [
        { name: 'planWorkoutId', type: 'string', isOptional: true },
        { name: 'userId', type: 'string' },
        { name: 'date', type: 'string' },
        { name: 'distanceKm', type: 'number' },
        { name: 'durationMinutes', type: 'number' },
        { name: 'perceivedEffort', type: 'number', isOptional: true },
        { name: 'notes', type: 'string', isOptional: true },
        { name: 'heartRateAvg', type: 'number', isOptional: true },
        { name: 'heartRateMax', type: 'number', isOptional: true },
        { name: 'elevationGain', type: 'number', isOptional: true },
        { name: 'temperature', type: 'number', isOptional: true },
        { name: 'weatherConditions', type: 'string', isOptional: true },
        { name: 'routeName', type: 'string', isOptional: true },
        { name: 'shoes', type: 'string', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'plans',
      columns: [
        { name: 'userId', type: 'string' },
        { name: 'templateId', type: 'string' },
        { name: 'name', type: 'string' },
        { name: 'raceDate', type: 'string' },
        { name: 'daysPerWeek', type: 'number' },
        { name: 'durationWeeks', type: 'number' },
        { name: 'experienceLevel', type: 'string', isOptional: true },
        { name: 'preferredLongRunDay', type: 'number', isOptional: true },
        { name: 'targetRacePace', type: 'string', isOptional: true },
        { name: 'status', type: 'string' },
      ],
    }),
    tableSchema({
      name: 'plan_weeks',
      columns: [
        { name: 'planId', type: 'string' },
        { name: 'weekNumber', type: 'number' },
        { name: 'phase', type: 'string' },
        { name: 'totalMileage', type: 'number', isOptional: true },
        { name: 'isRecoveryWeek', type: 'boolean' },
        { name: 'isAdjusted', type: 'boolean' },
        { name: 'adjustmentMetadata', type: 'string', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'plan_workouts',
      columns: [
        { name: 'planWeekId', type: 'string' },
        { name: 'dayIndex', type: 'number' },
        { name: 'workoutType', type: 'string' },
        { name: 'description', type: 'string', isOptional: true },
        { name: 'distanceKm', type: 'number', isOptional: true },
        { name: 'durationMinutes', type: 'number', isOptional: true },
        { name: 'paceTarget', type: 'string', isOptional: true },
        { name: 'isCompleted', type: 'boolean' },
      ],
    }),
  ],
});
