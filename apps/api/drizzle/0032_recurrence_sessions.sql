ALTER TABLE "the_plan"."recurrence_exceptions" ADD COLUMN "step_snapshot" jsonb;
--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_exceptions" ADD COLUMN "rescheduled_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "the_plan"."recurrence_occurrence_steps" (
	"task_id" uuid NOT NULL,
	"occurrence_key" text NOT NULL,
	"step_task_id" uuid NOT NULL,
	"step_title" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrence_occurrence_steps_pk" PRIMARY KEY("task_id","occurrence_key","step_task_id"),
	CONSTRAINT "recurrence_occurrence_steps_completion" CHECK (("completed") = ("completed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_occurrence_steps" ADD CONSTRAINT "recurrence_occurrence_steps_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."recurrence_rules"("task_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_occurrence_steps" ADD CONSTRAINT "recurrence_occurrence_steps_step_task_id_fk" FOREIGN KEY ("step_task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "recurrence_occurrence_steps_occ_idx" ON "the_plan"."recurrence_occurrence_steps" USING btree ("task_id","occurrence_key","sort_order");
