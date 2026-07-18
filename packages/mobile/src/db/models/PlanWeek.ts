import { Model } from '@nozbe/watermelondb';
import { field, relation, children } from '@nozbe/watermelondb/decorators';
import type Plan from './Plan';
import type PlanWorkout from './PlanWorkout';

export default class PlanWeek extends Model {
  static override table = 'plan_weeks';

  static override associations = {
    plans: { type: 'belongs_to' as const, key: 'planId' },
    plan_workouts: { type: 'has_many' as const, foreignKey: 'planWeekId' },
  } as const;

  @field('planId') planId!: string;
  @field('weekNumber') weekNumber!: number;
  @field('phase') phase!: string;
  @field('totalMileage') totalMileage?: number;
  @field('isRecoveryWeek') isRecoveryWeek!: boolean;
  @field('isAdjusted') isAdjusted!: boolean;
  @field('adjustmentMetadata') adjustmentMetadata?: string;

  @relation('plans', 'planId') plan?: Plan;
  @children('plan_workouts') workouts!: PlanWorkout[];
}
