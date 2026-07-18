import { Model } from '@nozbe/watermelondb';
import { field, relation } from '@nozbe/watermelondb/decorators';
import type PlanWorkout from './PlanWorkout';

export default class WorkoutLog extends Model {
  static override table = 'workout_logs';

  static override associations = {
    plan_workouts: { type: 'belongs_to' as const, key: 'planWorkoutId' },
  } as const;

  @field('planWorkoutId') planWorkoutId?: string;
  @field('userId') userId!: string;
  @field('date') date!: string;
  @field('distanceKm') distanceKm!: number;
  @field('durationMinutes') durationMinutes!: number;
  @field('perceivedEffort') perceivedEffort?: number;
  @field('notes') notes?: string;
  @field('heartRateAvg') heartRateAvg?: number;
  @field('heartRateMax') heartRateMax?: number;
  @field('elevationGain') elevationGain?: number;
  @field('temperature') temperature?: number;
  @field('weatherConditions') weatherConditions?: string;
  @field('routeName') routeName?: string;
  @field('shoes') shoes?: string;

  @relation('plan_workouts', 'planWorkoutId') planWorkout?: PlanWorkout;
}
