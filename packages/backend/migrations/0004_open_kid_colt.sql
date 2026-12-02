CREATE TABLE "milestone_celebrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"milestone_key" text NOT NULL,
	"achieved_on" date NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"metadata" jsonb,
	"seen_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "milestone_celebrations_user_kind_key_unique" UNIQUE("user_id","kind","milestone_key"),
	CONSTRAINT "milestone_celebrations_kind_check" CHECK ("milestone_celebrations"."kind" IN ('personal_record', 'streak'))
);
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "target_race_time_seconds" integer;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "shared_from_plan_id" uuid;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "shared_from_user_id" uuid;--> statement-breakpoint
ALTER TABLE "milestone_celebrations" ADD CONSTRAINT "milestone_celebrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_shared_from_plan_id_plans_id_fk" FOREIGN KEY ("shared_from_plan_id") REFERENCES "public"."plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_shared_from_user_id_users_id_fk" FOREIGN KEY ("shared_from_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;