ALTER TABLE "activity_entries" ADD COLUMN "club_id" uuid;--> statement-breakpoint
ALTER TABLE "activity_entries" ADD CONSTRAINT "activity_entries_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_entries_club_id_idx" ON "activity_entries" USING btree ("club_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plans_user_shared_from_unique" ON "plans" USING btree ("user_id","shared_from_plan_id") WHERE "plans"."shared_from_plan_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "activity_entries" ADD CONSTRAINT "activity_entries_club_only_requires_club" CHECK ("activity_entries"."privacy" <> 'club-only' OR "activity_entries"."club_id" IS NOT NULL);