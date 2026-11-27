import { sql } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { plans } from './plans';
import { users } from './users';

export const planRevisions = pgTable('plan_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id')
    .notNull()
    .references(() => plans.id, { onDelete: 'cascade' }),
  actorUserId: uuid('actor_user_id')
    .references(() => users.id, { onDelete: 'set null' }),
  fromScheduleVersion: integer('from_schedule_version').notNull(),
  toScheduleVersion: integer('to_schedule_version').notNull(),
  generatorVersion: text('generator_version').notNull(),
  rulesVersion: text('rules_version').notNull(),
  action: text('action').notNull(),
  reasonCodes: jsonb('reason_codes').$type<string[]>().notNull(),
  asOfDate: date('as_of_date').notNull(),
  currentStageBefore: integer('current_stage_before').notNull(),
  currentStageAfter: integer('current_stage_after').notNull(),
  sourceWorkoutIds: jsonb('source_workout_ids').$type<string[]>().notNull(),
  sourceLogIds: jsonb('source_log_ids').$type<string[]>().notNull(),
  previewFingerprint: text('preview_fingerprint').notNull(),
  evidenceFingerprint: text('evidence_fingerprint').notNull(),
  changes: jsonb('changes').$type<unknown>().notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  unique('plan_revisions_plan_id_to_schedule_version_unique')
    .on(table.planId, table.toScheduleVersion),
  unique('plan_revisions_plan_id_idempotency_key_unique')
    .on(table.planId, table.idempotencyKey),
  check(
    'plan_revisions_action_check',
    sql`${table.action} IN ('progress', 'repeat', 'reduce')`,
  ),
  check(
    'plan_revisions_schedule_versions_check',
    sql`${table.fromScheduleVersion} >= 1 AND ${table.toScheduleVersion} = ${table.fromScheduleVersion} + 1`,
  ),
  check(
    'plan_revisions_stages_check',
    sql`${table.currentStageBefore} BETWEEN 0 AND 8
      AND ${table.currentStageAfter} BETWEEN 0 AND 8
      AND (
        (${table.action} = 'progress' AND ${table.currentStageAfter} = ${table.currentStageBefore} + 1)
        OR (${table.action} = 'repeat' AND ${table.currentStageAfter} = ${table.currentStageBefore})
        OR (${table.action} = 'reduce' AND ${table.currentStageAfter} <= ${table.currentStageBefore})
      )`,
  ),
]);
