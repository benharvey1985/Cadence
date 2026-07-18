import { Model } from '@nozbe/watermelondb';
import { field, children } from '@nozbe/watermelondb/decorators';
import type PlanWeek from './PlanWeek';

export default class Plan extends Model {
  static override table = 'plans';

  static override associations = {
    plan_weeks: { type: 'has_many' as const, foreignKey: 'planId' },
  } as const;

  @field('userId') userId!: string;
  @field('templateId') templateId!: string;
  @field('name') name!: string;
  @field('raceDate') raceDate!: string;
  @field('daysPerWeek') daysPerWeek!: number;
  @field('durationWeeks') durationWeeks!: number;
  @field('experienceLevel') experienceLevel?: string;
  @field('preferredLongRunDay') preferredLongRunDay?: number;
  @field('targetRacePace') targetRacePace?: string;
  @field('status') status!: string;

  @children('plan_weeks') weeks!: PlanWeek[];
}
