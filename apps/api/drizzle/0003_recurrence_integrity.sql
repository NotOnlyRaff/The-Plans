CREATE TABLE "the_plan"."recurrence_rule_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"valid_from" date,
	"valid_until" date NOT NULL,
	"kind" text NOT NULL,
	"anchor_date" date NOT NULL,
	"interval" integer DEFAULT 1 NOT NULL,
	"weekdays" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"times_per_week" integer,
	"end_date" date,
	"max_occurrences" integer,
	"local_time" time(0),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrence_rule_segments_range" CHECK ("the_plan"."recurrence_rule_segments"."valid_from" is null or "the_plan"."recurrence_rule_segments"."valid_from" <= "the_plan"."recurrence_rule_segments"."valid_until"),
	CONSTRAINT "recurrence_rule_segments_kind" CHECK ("the_plan"."recurrence_rule_segments"."kind" in ('once', 'daily', 'weekly', 'monthly', 'weekly-target'))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."task_checklist_items" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_exceptions" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_exceptions" ADD COLUMN "kept_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_rules" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_rules" ADD COLUMN "effective_from" date;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_rule_segments" ADD CONSTRAINT "recurrence_rule_segments_task_id_recurrence_rules_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."recurrence_rules"("task_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurrence_rule_segments_task" ON "the_plan"."recurrence_rule_segments" USING btree ("task_id","valid_until");