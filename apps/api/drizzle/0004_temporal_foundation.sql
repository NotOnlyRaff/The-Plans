ALTER TABLE "the_plan"."calendar_events" DROP CONSTRAINT "calendar_event_order";--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" DROP CONSTRAINT "schedule_block_order";--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ALTER COLUMN "starts_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ALTER COLUMN "ends_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ALTER COLUMN "starts_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ALTER COLUMN "ends_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "area_id" text;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "scheduled_date" date;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "all_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "status" text DEFAULT 'PLANNED' NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD COLUMN "origin" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "scheduled_date" date;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "all_day" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "status" text DEFAULT 'PLANNED' NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD COLUMN "origin" text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
CREATE INDEX "calendar_event_date_idx" ON "the_plan"."calendar_events" USING btree ("scheduled_date");--> statement-breakpoint
CREATE INDEX "schedule_block_date_idx" ON "the_plan"."schedule_blocks" USING btree ("scheduled_date");--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD CONSTRAINT "calendar_event_status" CHECK ("the_plan"."calendar_events"."status" in ('PLANNED', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD CONSTRAINT "calendar_event_order" CHECK ((
    "the_plan"."calendar_events"."scheduled_date" is not null and "the_plan"."calendar_events"."starts_at" is null and "the_plan"."calendar_events"."ends_at" is null and ("the_plan"."calendar_events"."end_date" is null or "the_plan"."calendar_events"."end_date" >= "the_plan"."calendar_events"."scheduled_date")
  ) or ("the_plan"."calendar_events"."scheduled_date" is null and "the_plan"."calendar_events"."end_date" is null and not "the_plan"."calendar_events"."all_day" and "the_plan"."calendar_events"."starts_at" is not null and "the_plan"."calendar_events"."ends_at" > "the_plan"."calendar_events"."starts_at"));--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD CONSTRAINT "schedule_block_status" CHECK ("the_plan"."schedule_blocks"."status" in ('PLANNED', 'COMPLETED', 'CANCELLED'));--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD CONSTRAINT "schedule_block_order" CHECK ((
    "the_plan"."schedule_blocks"."scheduled_date" is not null and "the_plan"."schedule_blocks"."starts_at" is null and "the_plan"."schedule_blocks"."ends_at" is null and ("the_plan"."schedule_blocks"."end_date" is null or "the_plan"."schedule_blocks"."end_date" = "the_plan"."schedule_blocks"."scheduled_date") and not "the_plan"."schedule_blocks"."all_day"
  ) or ("the_plan"."schedule_blocks"."scheduled_date" is null and "the_plan"."schedule_blocks"."end_date" is null and "the_plan"."schedule_blocks"."starts_at" is not null and ("the_plan"."schedule_blocks"."ends_at" is null or "the_plan"."schedule_blocks"."ends_at" > "the_plan"."schedule_blocks"."starts_at")));--> statement-breakpoint
INSERT INTO the_plan.schedule_blocks(task_id,scheduled_date,starts_at,ends_at,origin)
 SELECT id,scheduled_on,starts_at,ends_at,'legacy' FROM the_plan.tasks
 WHERE scheduled_on IS NOT NULL OR starts_at IS NOT NULL;
--> statement-breakpoint
UPDATE the_plan.tasks SET scheduled_on=NULL,starts_at=NULL,ends_at=NULL
 WHERE scheduled_on IS NOT NULL OR starts_at IS NOT NULL OR ends_at IS NOT NULL;
