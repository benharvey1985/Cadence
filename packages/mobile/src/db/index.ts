import { Database } from '@nozbe/watermelondb';
import SQLiteAdapter from '@nozbe/watermelondb/adapters/sqlite';
import { cadenceSchema } from './schema';
import WorkoutLog from './models/WorkoutLog';
import Plan from './models/Plan';
import PlanWeek from './models/PlanWeek';
import PlanWorkout from './models/PlanWorkout';

const adapter = new SQLiteAdapter({
  schema: cadenceSchema,
  jsi: true,
  onSetUpError: (error: Error) => {
    console.error('WatermelonDB setup error:', error);
  },
});

export const database = new Database({
  adapter,
  modelClasses: [WorkoutLog, Plan, PlanWeek, PlanWorkout],
});

export { WorkoutLog, Plan, PlanWeek, PlanWorkout };
