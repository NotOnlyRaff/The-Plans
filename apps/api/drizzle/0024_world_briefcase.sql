CREATE TYPE "the_plan"."briefcase_kind" AS ENUM('experience', 'role', 'progress', 'career-settings', 'project-profile', 'phase', 'skill', 'evidence', 'knowledge', 'tool', 'opportunity', 'portfolio', 'idea');--> statement-breakpoint
CREATE TABLE "the_plan"."briefcase_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "the_plan"."briefcase_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"entry_date" date,
	"state" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"project_id" uuid,
	"experience_id" uuid,
	"parent_id" uuid,
	"prerequisite_id" uuid,
	"goal_id" uuid,
	"task_id" uuid,
	"resource_id" uuid,
	"milestone_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "briefcase_title_length" CHECK (length(btrim("the_plan"."briefcase_records"."title")) BETWEEN 1 AND 160),
	CONSTRAINT "briefcase_version_positive" CHECK ("the_plan"."briefcase_records"."version" > 0),
	CONSTRAINT "briefcase_project_required" CHECK ("the_plan"."briefcase_records"."kind" NOT IN ('project-profile','phase') OR "the_plan"."briefcase_records"."project_id" IS NOT NULL),
	CONSTRAINT "briefcase_no_self_link" CHECK ("the_plan"."briefcase_records"."id" <> "the_plan"."briefcase_records"."parent_id" AND "the_plan"."briefcase_records"."id" <> "the_plan"."briefcase_records"."prerequisite_id" AND "the_plan"."briefcase_records"."id" <> "the_plan"."briefcase_records"."experience_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."briefcase_revisions" (
	"record_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "briefcase_revisions_record_id_version_pk" PRIMARY KEY("record_id","version")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."briefcase_career_finance" (
	"entry_id" uuid PRIMARY KEY NOT NULL,
	"experience_id" uuid NOT NULL,
	"gross_cents" bigint,
	"work_minutes" integer,
	"benefit" text,
	CONSTRAINT "briefcase_career_finance_gross" CHECK ("the_plan"."briefcase_career_finance"."gross_cents" between 1 and 100000000000),
	CONSTRAINT "briefcase_career_finance_minutes" CHECK ("the_plan"."briefcase_career_finance"."work_minutes" between 1 and 527040),
	CONSTRAINT "briefcase_career_finance_benefit" CHECK (length("the_plan"."briefcase_career_finance"."benefit") between 1 and 500)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."briefcase_project_allocations" (
	"entry_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"cents" bigint NOT NULL,
	CONSTRAINT "briefcase_project_allocations_entry_id_project_id_pk" PRIMARY KEY("entry_id","project_id"),
	CONSTRAINT "briefcase_project_allocation_cents" CHECK ("the_plan"."briefcase_project_allocations"."cents" between 1 and 100000000000)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_records_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_records_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_records_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_records_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_records_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "the_plan"."milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_experience_fk" FOREIGN KEY ("experience_id") REFERENCES "the_plan"."briefcase_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "the_plan"."briefcase_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_records" ADD CONSTRAINT "briefcase_prerequisite_fk" FOREIGN KEY ("prerequisite_id") REFERENCES "the_plan"."briefcase_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_revisions" ADD CONSTRAINT "briefcase_revisions_record_id_briefcase_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."briefcase_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_career_finance" ADD CONSTRAINT "briefcase_career_finance_entry_id_economic_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "the_plan"."economic_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_career_finance" ADD CONSTRAINT "briefcase_career_finance_experience_id_briefcase_records_id_fk" FOREIGN KEY ("experience_id") REFERENCES "the_plan"."briefcase_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_project_allocations" ADD CONSTRAINT "briefcase_project_allocations_entry_id_economic_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "the_plan"."economic_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."briefcase_project_allocations" ADD CONSTRAINT "briefcase_project_allocations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "briefcase_records_kind_date_idx" ON "the_plan"."briefcase_records" USING btree ("kind","archived_at","updated_at");--> statement-breakpoint
CREATE INDEX "briefcase_records_project_idx" ON "the_plan"."briefcase_records" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "briefcase_records_experience_idx" ON "the_plan"."briefcase_records" USING btree ("experience_id");--> statement-breakpoint
CREATE UNIQUE INDEX "briefcase_project_profile_unique" ON "the_plan"."briefcase_records" USING btree ("project_id") WHERE "the_plan"."briefcase_records"."kind" = 'project-profile';--> statement-breakpoint
CREATE UNIQUE INDEX "briefcase_career_settings_unique" ON "the_plan"."briefcase_records" USING btree ("kind") WHERE "the_plan"."briefcase_records"."kind" = 'career-settings';--> statement-breakpoint
CREATE INDEX "briefcase_career_finance_experience" ON "the_plan"."briefcase_career_finance" USING btree ("experience_id");--> statement-breakpoint
CREATE INDEX "briefcase_project_allocations_project" ON "the_plan"."briefcase_project_allocations" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase'));--> statement-breakpoint
CREATE FUNCTION the_plan.check_briefcase_finance_entry() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  movement the_plan.economic_entries%ROWTYPE;
  gross bigint;
  assigned bigint;
BEGIN
  SELECT * INTO movement FROM the_plan.economic_entries WHERE id = NEW.id;
  SELECT gross_cents INTO gross FROM the_plan.briefcase_career_finance WHERE entry_id = NEW.id;
  IF FOUND AND (movement.project_id IS NOT NULL OR movement.kind NOT IN ('income', 'expense')
      OR (gross IS NOT NULL AND (movement.kind <> 'income' OR movement.category <> 'stipendio' OR gross < movement.cents))) THEN
    RAISE EXCEPTION 'Incompatible Briefcase career attribution' USING ERRCODE = '23514';
  END IF;
  SELECT sum(cents) INTO assigned FROM the_plan.briefcase_project_allocations WHERE entry_id = NEW.id;
  IF assigned IS NOT NULL AND (movement.kind <> 'expense' OR movement.project_id IS NOT NULL OR assigned <> movement.cents) THEN
    RAISE EXCEPTION 'Incompatible Briefcase project allocation' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER briefcase_finance_entry_update
AFTER UPDATE ON the_plan.economic_entries
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION the_plan.check_briefcase_finance_entry();
