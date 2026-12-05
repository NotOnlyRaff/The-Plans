CREATE TABLE "the_plan"."calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"task_id" uuid,
	"project_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"flexibility" text DEFAULT 'FIXED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_event_title" CHECK (length(btrim("the_plan"."calendar_events"."title")) between 1 and 200),
	CONSTRAINT "calendar_event_order" CHECK ("the_plan"."calendar_events"."ends_at" > "the_plan"."calendar_events"."starts_at"),
	CONSTRAINT "calendar_event_flexibility" CHECK ("the_plan"."calendar_events"."flexibility" in ('FIXED', 'FLEXIBLE'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."schedule_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"occurrence_key" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"flexibility" text DEFAULT 'FLEXIBLE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_block_order" CHECK ("the_plan"."schedule_blocks"."ends_at" > "the_plan"."schedule_blocks"."starts_at"),
	CONSTRAINT "schedule_block_flexibility" CHECK ("the_plan"."schedule_blocks"."flexibility" in ('FIXED', 'FLEXIBLE'))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD CONSTRAINT "calendar_events_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."calendar_events" ADD CONSTRAINT "calendar_events_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."schedule_blocks" ADD CONSTRAINT "schedule_blocks_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_event_range_idx" ON "the_plan"."calendar_events" USING btree ("starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "calendar_event_task_idx" ON "the_plan"."calendar_events" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "schedule_block_range_idx" ON "the_plan"."schedule_blocks" USING btree ("starts_at","ends_at");--> statement-breakpoint
CREATE INDEX "schedule_block_task_idx" ON "the_plan"."schedule_blocks" USING btree ("task_id");