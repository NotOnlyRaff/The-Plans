CREATE TABLE "the_plan"."temporal_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"action" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "the_plan"."time_preferences" DROP CONSTRAINT "time_preference_day";--> statement-breakpoint
CREATE INDEX "temporal_history_target_idx" ON "the_plan"."temporal_history" USING btree ("target_id","created_at");--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD CONSTRAINT "calendar_events_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."time_preferences" ADD CONSTRAINT "time_preference_day" CHECK (("the_plan"."time_preferences"."date" is not null and "the_plan"."time_preferences"."weekday" is null) or ("the_plan"."time_preferences"."date" is null and "the_plan"."time_preferences"."weekday" is not null and "the_plan"."time_preferences"."weekday" between 1 and 7));