-- Migration 0002 is additive to the frozen 0000/0001 baseline.
-- Serialize legacy log writes before the duplicate preflight and uniqueness change.
LOCK TABLE "workout_logs" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
-- Preflight legacy data before creating one-log-per-planned-workout uniqueness.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "workout_logs"
    WHERE "plan_workout_id" IS NOT NULL
    GROUP BY "plan_workout_id"
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Migration 0002 blocked: duplicate non-null workout_logs.plan_workout_id values prevent one-log-per-planned-workout uniqueness. Remediation: review and merge/delete duplicate legacy logs, or set duplicate plan_workout_id values to NULL, then retry db:migrate.';
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "workout_logs" ALTER COLUMN "distance_km" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "plan_templates" ADD COLUMN "slug" text;
--> statement-breakpoint
DO $$
DECLARE
  colliding_slugs text;
BEGIN
  SELECT string_agg(normalized_slug || ' (' || duplicate_count || ' rows)', ', ' ORDER BY normalized_slug)
  INTO colliding_slugs
  FROM (
    SELECT trim(both '-' from regexp_replace(lower(trim("name")), '[^a-z0-9]+', '-', 'g')) || '-distance' AS normalized_slug,
           count(*) AS duplicate_count
    FROM "plan_templates"
    GROUP BY normalized_slug
    HAVING count(*) > 1
  ) AS collisions;

  IF colliding_slugs IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0002 blocked: normalized plan_templates slug collision for %. Remediation: rename colliding templates so their normalized names are unique, verify a backup, then retry db:migrate.', colliding_slugs;
  END IF;
END $$;
--> statement-breakpoint
UPDATE "plan_templates"
SET "slug" = trim(both '-' from regexp_replace(lower(trim("name")), '[^a-z0-9]+', '-', 'g')) || '-distance';
--> statement-breakpoint
ALTER TABLE "plan_templates" ALTER COLUMN "slug" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "plan_templates" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "plan_templates" ADD COLUMN "generator_version" text DEFAULT 'legacy' NOT NULL;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "start_date" date;
--> statement-breakpoint
UPDATE "plans" SET "start_date" = "created_at"::date;
--> statement-breakpoint
ALTER TABLE "plans" ALTER COLUMN "start_date" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "schedule_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "generator_version" text DEFAULT 'legacy' NOT NULL;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "rules_snapshot" jsonb;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "current_stage" integer;
--> statement-breakpoint
UPDATE "plans" SET "current_stage" = NULL, "rules_snapshot" = NULL;
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "time_zone" text DEFAULT 'UTC' NOT NULL;
--> statement-breakpoint
ALTER TABLE "plan_workouts" ADD COLUMN "planned_duration_minutes" integer;
--> statement-breakpoint
ALTER TABLE "plan_workouts" ADD COLUMN "prescription" jsonb;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "outcome_version" smallint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "outcome" text;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "skip_reason" text;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "soreness" integer;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "pain_flag" boolean;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "illness_flag" boolean;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "extra_walk_breaks" integer;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD COLUMN "actual_workout_type" text;
--> statement-breakpoint
CREATE TABLE "plan_safety_locks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"reason_code" text NOT NULL,
	"source_log_id" uuid,
	"note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"cleared_at" timestamp,
	"cleared_by_user_id" uuid
);
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" ADD CONSTRAINT "plan_safety_locks_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" ADD CONSTRAINT "plan_safety_locks_source_log_id_workout_logs_id_fk" FOREIGN KEY ("source_log_id") REFERENCES "public"."workout_logs"("id") ON DELETE set null ON UPDATE no action NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" ADD CONSTRAINT "plan_safety_locks_cleared_by_user_id_users_id_fk" FOREIGN KEY ("cleared_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" ADD CONSTRAINT "plan_safety_locks_status_check" CHECK ("plan_safety_locks"."status" IN ('active', 'cleared')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" ADD CONSTRAINT "plan_safety_locks_cleared_fields_check" CHECK (("plan_safety_locks"."status" = 'active' AND "plan_safety_locks"."cleared_at" IS NULL AND "plan_safety_locks"."cleared_by_user_id" IS NULL)
      OR ("plan_safety_locks"."status" = 'cleared' AND "plan_safety_locks"."cleared_at" IS NOT NULL)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_templates" ADD CONSTRAINT "plan_templates_slug_version_unique" UNIQUE("slug","version");
--> statement-breakpoint
CREATE UNIQUE INDEX "plan_safety_locks_one_active_per_plan" ON "plan_safety_locks" USING btree ("plan_id") WHERE "plan_safety_locks"."status" = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX "workout_logs_one_log_per_plan_workout" ON "workout_logs" USING btree ("plan_workout_id") WHERE "workout_logs"."plan_workout_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "plan_workouts" ADD CONSTRAINT "plan_workouts_planned_duration_positive_check" CHECK ("plan_workouts"."planned_duration_minutes" IS NULL OR "plan_workouts"."planned_duration_minutes" > 0) NOT VALID;
--> statement-breakpoint
ALTER TABLE "plan_workouts" ADD CONSTRAINT "plan_workouts_prescription_shape_check" CHECK ("plan_workouts"."prescription" IS NULL OR (
      jsonb_typeof("plan_workouts"."prescription") = 'object'
      AND jsonb_typeof("plan_workouts"."prescription" -> 'schemaVersion') = 'number'
      AND "plan_workouts"."prescription" ->> 'schemaVersion' = '1'
      AND jsonb_typeof("plan_workouts"."prescription" -> 'stageIndex') = 'number'
      AND "plan_workouts"."prescription" -> 'stageIndex' >= '0'::jsonb
      AND "plan_workouts"."prescription" -> 'stageIndex' <= '8'::jsonb
      AND jsonb_typeof("plan_workouts"."prescription" -> 'segments') = 'array'
      AND jsonb_array_length("plan_workouts"."prescription" -> 'segments') > 0
    )) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_outcome_version_range_check" CHECK ("workout_logs"."outcome_version" IN (0, 1)) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v0_check_in_fields_null_check" CHECK ("workout_logs"."outcome_version" <> 0 OR (
      "workout_logs"."outcome" IS NULL
      AND "workout_logs"."skip_reason" IS NULL
      AND "workout_logs"."soreness" IS NULL
      AND "workout_logs"."pain_flag" IS NULL
      AND "workout_logs"."illness_flag" IS NULL
      AND "workout_logs"."extra_walk_breaks" IS NULL
      AND "workout_logs"."actual_workout_type" IS NULL
    )) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v1_outcome_allowed_check" CHECK ("workout_logs"."outcome_version" <> 1 OR ("workout_logs"."outcome" IS NOT NULL AND "workout_logs"."outcome" IN ('completed', 'partial', 'skipped'))) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v1_requires_plan_workout_check" CHECK ("workout_logs"."outcome_version" <> 1 OR "workout_logs"."plan_workout_id" IS NOT NULL) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v1_flags_and_ranges_check" CHECK ("workout_logs"."outcome_version" <> 1 OR (
      "workout_logs"."pain_flag" IS NOT NULL
      AND "workout_logs"."illness_flag" IS NOT NULL
      AND ("workout_logs"."perceived_effort" IS NULL OR "workout_logs"."perceived_effort" BETWEEN 1 AND 10)
      AND ("workout_logs"."soreness" IS NULL OR "workout_logs"."soreness" BETWEEN 0 AND 10)
      AND ("workout_logs"."extra_walk_breaks" IS NULL OR "workout_logs"."extra_walk_breaks" BETWEEN 0 AND 20)
    )) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v1_completed_or_partial_check" CHECK ("workout_logs"."outcome_version" <> 1 OR "workout_logs"."outcome" NOT IN ('completed', 'partial') OR (
      "workout_logs"."duration_minutes" > 0
      AND "workout_logs"."perceived_effort" IS NOT NULL
      AND "workout_logs"."soreness" IS NOT NULL
      AND "workout_logs"."extra_walk_breaks" IS NOT NULL
      AND "workout_logs"."actual_workout_type" IN ('run_walk', 'easy_run')
      AND "workout_logs"."skip_reason" IS NULL
      AND ("workout_logs"."distance_km" IS NULL OR "workout_logs"."distance_km" >= 0)
    )) NOT VALID;
--> statement-breakpoint
ALTER TABLE "workout_logs" ADD CONSTRAINT "workout_logs_v1_skipped_check" CHECK ("workout_logs"."outcome_version" <> 1 OR "workout_logs"."outcome" <> 'skipped' OR (
      "workout_logs"."duration_minutes" = 0
      AND "workout_logs"."skip_reason" IN ('schedule', 'fatigue', 'illness', 'injury', 'weather', 'other')
      AND "workout_logs"."perceived_effort" IS NULL
      AND "workout_logs"."soreness" IS NULL
      AND "workout_logs"."extra_walk_breaks" IS NULL
      AND "workout_logs"."actual_workout_type" IS NULL
      AND ("workout_logs"."distance_km" IS NULL OR "workout_logs"."distance_km" = 0)
    )) NOT VALID;
--> statement-breakpoint
INSERT INTO "plan_templates" ("slug", "version", "generator_version", "name", "description", "distance_km", "default_duration_weeks", "default_days_per_week", "config")
VALUES (
  'beginner-5k-time',
  1,
  'beginner-5k-v1',
  'Beginner 5K Time',
  'Adaptive walk/run plan with rest days and repeatable stages',
  '5.00',
  12,
  3,
  '{"schemaVersion":1,"generatorVersion":"beginner-5k-v1","sessionsPerWeek":3,"sessionDays":[1,3,5],"warmupMinutes":5,"cooldownMinutes":5,"initialStage":0,"targetRpe":{"min":2,"max":4},"stages":[{"index":0,"label":"6 × (1 min run / 2 min walk)","mainWork":[{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":120}]},{"index":1,"label":"8 × (1 min run / 90 sec walk)","mainWork":[{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90},{"type":"run","durationSeconds":60},{"type":"walk","durationSeconds":90}]},{"index":2,"label":"6 × (90 sec run / 2 min walk)","mainWork":[{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":90},{"type":"walk","durationSeconds":120}]},{"index":3,"label":"4 × (3 min run / 2 min walk)","mainWork":[{"type":"run","durationSeconds":180},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":180},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":180},{"type":"walk","durationSeconds":120},{"type":"run","durationSeconds":180},{"type":"walk","durationSeconds":120}]},{"index":4,"label":"3 × (5 min run / 3 min walk)","mainWork":[{"type":"run","durationSeconds":300},{"type":"walk","durationSeconds":180},{"type":"run","durationSeconds":300},{"type":"walk","durationSeconds":180},{"type":"run","durationSeconds":300},{"type":"walk","durationSeconds":180}]},{"index":5,"label":"2 × (8 min run / 3 min walk)","mainWork":[{"type":"run","durationSeconds":480},{"type":"walk","durationSeconds":180},{"type":"run","durationSeconds":480},{"type":"walk","durationSeconds":180}]},{"index":6,"label":"20 min continuous easy run","mainWork":[{"type":"run","durationSeconds":1200}]},{"index":7,"label":"25 min continuous easy run","mainWork":[{"type":"run","durationSeconds":1500}]},{"index":8,"label":"30 min continuous easy run","mainWork":[{"type":"run","durationSeconds":1800}]}]}'::jsonb
);
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" VALIDATE CONSTRAINT "plan_safety_locks_plan_id_plans_id_fk";
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" VALIDATE CONSTRAINT "plan_safety_locks_source_log_id_workout_logs_id_fk";
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" VALIDATE CONSTRAINT "plan_safety_locks_cleared_by_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" VALIDATE CONSTRAINT "plan_safety_locks_status_check";
--> statement-breakpoint
ALTER TABLE "plan_safety_locks" VALIDATE CONSTRAINT "plan_safety_locks_cleared_fields_check";
--> statement-breakpoint
ALTER TABLE "plan_workouts" VALIDATE CONSTRAINT "plan_workouts_planned_duration_positive_check";
--> statement-breakpoint
ALTER TABLE "plan_workouts" VALIDATE CONSTRAINT "plan_workouts_prescription_shape_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_outcome_version_range_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v0_check_in_fields_null_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v1_outcome_allowed_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v1_requires_plan_workout_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v1_flags_and_ranges_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v1_completed_or_partial_check";
--> statement-breakpoint
ALTER TABLE "workout_logs" VALIDATE CONSTRAINT "workout_logs_v1_skipped_check";
