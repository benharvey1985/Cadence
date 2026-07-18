import { Model } from '@nozbe/watermelondb';
import { field, relation } from '@nozbe/watermelondb/decorators';
import type PlanWeek from './PlanWeek';

export default class PlanWorkout extends Model {
  static override table = 'plan_workouts';

  static override associations = {
    plan_weeks: { type: 'belongs_to' as const, key: 'planWeekId' },
  } as const;

  @field('planWeekId') planWeekId!: string;
  @field('dayIndex') dayIndex!: number;
  @field('workoutType') workoutType!: string;
  @field('description') description?: string;
  @field('distanceKm') distanceKm?: number;
  @field('durationMinutes') durationMinutes?: number;
  @field('paceTarget') paceTarget?: string;
  @field('isCompleted') isCompleted!: boolean;

  @relation('plan_weeks', 'planWeekId') week?: PlanWeek;
}
