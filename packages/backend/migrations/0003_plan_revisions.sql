CREATE TABLE "plan_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"from_schedule_version" integer NOT NULL,
	"to_schedule_version" integer NOT NULL,
	"generator_version" text NOT NULL,
	"rules_version" text NOT NULL,
	"action" text NOT NULL,
	"reason_codes" jsonb NOT NULL,
	"as_of_date" date NOT NULL,
	"current_stage_before" integer NOT NULL,
	"current_stage_after" integer NOT NULL,
	"source_workout_ids" jsonb NOT NULL,
	"source_log_ids" jsonb NOT NULL,
	"preview_fingerprint" text NOT NULL,
	"evidence_fingerprint" text NOT NULL,
	"changes" jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "plan_revisions_plan_id_to_schedule_version_unique" UNIQUE("plan_id","to_schedule_version"),
	CONSTRAINT "plan_revisions_plan_id_idempotency_key_unique" UNIQUE("plan_id","idempotency_key"),
	CONSTRAINT "plan_revisions_action_check" CHECK ("plan_revisions"."action" IN ('progress', 'repeat', 'reduce')),
	CONSTRAINT "plan_revisions_schedule_versions_check" CHECK ("plan_revisions"."from_schedule_version" >= 1 AND "plan_revisions"."to_schedule_version" = "plan_revisions"."from_schedule_version" + 1),
	CONSTRAINT "plan_revisions_stages_check" CHECK ("plan_revisions"."current_stage_before" BETWEEN 0 AND 8
      AND "plan_revisions"."current_stage_after" BETWEEN 0 AND 8
      AND (
        ("plan_revisions"."action" = 'progress' AND "plan_revisions"."current_stage_after" = "plan_revisions"."current_stage_before" + 1)
        OR ("plan_revisions"."action" = 'repeat' AND "plan_revisions"."current_stage_after" = "plan_revisions"."current_stage_before")
        OR ("plan_revisions"."action" = 'reduce' AND "plan_revisions"."current_stage_after" <= "plan_revisions"."current_stage_before")
      ))
);
--> statement-breakpoint
ALTER TABLE "plan_revisions" ADD CONSTRAINT "plan_revisions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_revisions" ADD CONSTRAINT "plan_revisions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;