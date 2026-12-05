CREATE TYPE "the_plan"."goal_horizon" AS ENUM('SHORT', 'MEDIUM', 'LONG');--> statement-breakpoint
CREATE TYPE "the_plan"."world_activity_action" AS ENUM('CREATED', 'UPDATED', 'ARCHIVED', 'RESTORED');--> statement-breakpoint
CREATE TYPE "the_plan"."world_status" AS ENUM('PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED');--> statement-breakpoint
CREATE TABLE "the_plan"."activity_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"action" text NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origin" text DEFAULT 'local' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "attachment_nonempty" CHECK ("the_plan"."attachments"."size" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	CONSTRAINT "tags_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_areas" (
	"task_id" uuid NOT NULL,
	"area_id" text NOT NULL,
	CONSTRAINT "task_areas_task_id_area_id_pk" PRIMARY KEY("task_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task_id" uuid NOT NULL,
	"text" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"completed_at" timestamp with time zone,
	"promoted_task_id" uuid,
	CONSTRAINT "task_checklist_items_promoted_task_id_unique" UNIQUE("promoted_task_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_dependencies" (
	"task_id" uuid NOT NULL,
	"dependency_id" uuid NOT NULL,
	"kind" text DEFAULT 'BLOCKED_BY' NOT NULL,
	CONSTRAINT "task_dependencies_task_id_dependency_id_pk" PRIMARY KEY("task_id","dependency_id"),
	CONSTRAINT "task_dependency_distinct" CHECK ("the_plan"."task_dependencies"."task_id" <> "the_plan"."task_dependencies"."dependency_id"),
	CONSTRAINT "task_dependency_kind" CHECK ("the_plan"."task_dependencies"."kind" = 'BLOCKED_BY')
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_links" (
	"task_id" uuid NOT NULL,
	"url" text NOT NULL,
	CONSTRAINT "task_links_task_id_url_pk" PRIMARY KEY("task_id","url")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_tags" (
	"task_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "task_tags_task_id_tag_id_pk" PRIMARY KEY("task_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"area_id" text,
	"project_id" uuid,
	"goal_id" uuid,
	"topic_id" uuid,
	"parent_id" uuid,
	"status" text DEFAULT 'TODO' NOT NULL,
	"priority" text DEFAULT 'MEDIUM' NOT NULL,
	"importance" integer,
	"priority_mode" text DEFAULT 'MANUAL' NOT NULL,
	"essential" boolean,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"due_on" date,
	"due_at" timestamp with time zone,
	"scheduled_on" date,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"estimated_minutes" integer,
	"actual_minutes" integer,
	"auto_complete_children" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "task_title_present" CHECK (length(btrim("the_plan"."tasks"."title")) between 1 and 200),
	CONSTRAINT "task_not_own_parent" CHECK ("the_plan"."tasks"."parent_id" is distinct from "the_plan"."tasks"."id"),
	CONSTRAINT "task_status_valid" CHECK ("the_plan"."tasks"."status" in ('TODO', 'IN_PROGRESS', 'WAITING', 'BLOCKED', 'COMPLETED', 'CANCELLED')),
	CONSTRAINT "task_priority_valid" CHECK ("the_plan"."tasks"."priority" in ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
	CONSTRAINT "task_importance_valid" CHECK ("the_plan"."tasks"."importance" between 1 and 5),
	CONSTRAINT "task_priority_mode_valid" CHECK ("the_plan"."tasks"."priority_mode" in ('MANUAL', 'ASSISTED')),
	CONSTRAINT "task_completion_consistent" CHECK (("the_plan"."tasks"."status" = 'COMPLETED') = ("the_plan"."tasks"."completed_at" is not null)),
	CONSTRAINT "task_deadline_single_form" CHECK ("the_plan"."tasks"."due_on" is null or "the_plan"."tasks"."due_at" is null),
	CONSTRAINT "task_schedule_form" CHECK ("the_plan"."tasks"."scheduled_on" is null or ("the_plan"."tasks"."starts_at" is null and "the_plan"."tasks"."ends_at" is null)),
	CONSTRAINT "task_schedule_order" CHECK ("the_plan"."tasks"."ends_at" is null or ("the_plan"."tasks"."starts_at" is not null and "the_plan"."tasks"."ends_at" > "the_plan"."tasks"."starts_at")),
	CONSTRAINT "task_duration_valid" CHECK (coalesce("the_plan"."tasks"."estimated_minutes", 0) >= 0 and coalesce("the_plan"."tasks"."actual_minutes", 0) >= 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."area_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"area_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" "the_plan"."world_status" DEFAULT 'PLANNED' NOT NULL,
	"entry_date" date,
	"duration_minutes" integer,
	"actual_minutes" integer,
	"progress" integer,
	"subject" text,
	"principle_key" text,
	"topic_id" uuid,
	"project_id" uuid,
	"goal_id" uuid,
	"body_text" text,
	CONSTRAINT "area_records_duration_range" CHECK ("the_plan"."area_records"."duration_minutes" >= 0 AND "the_plan"."area_records"."actual_minutes" >= 0),
	CONSTRAINT "area_records_progress_range" CHECK ("the_plan"."area_records"."progress" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."areas" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"accent" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."goal_areas" (
	"goal_id" uuid NOT NULL,
	"area_id" text NOT NULL,
	CONSTRAINT "goal_areas_goal_id_area_id_pk" PRIMARY KEY("goal_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "the_plan"."world_status" DEFAULT 'PLANNED' NOT NULL,
	"horizon" "the_plan"."goal_horizon",
	"target_date" date,
	"progress" integer,
	CONSTRAINT "goal_progress_range" CHECK ("the_plan"."goals"."progress" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"goal_id" uuid,
	"project_id" uuid,
	"target_date" date,
	"completed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "milestones_one_container" CHECK (num_nonnulls("the_plan"."milestones"."goal_id", "the_plan"."milestones"."project_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."project_areas" (
	"project_id" uuid NOT NULL,
	"area_id" text NOT NULL,
	CONSTRAINT "project_areas_project_id_area_id_pk" PRIMARY KEY("project_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."project_goals" (
	"project_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	CONSTRAINT "project_goals_project_id_goal_id_pk" PRIMARY KEY("project_id","goal_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" "the_plan"."world_status" DEFAULT 'PLANNED' NOT NULL,
	"start_date" date,
	"target_date" date,
	"progress" integer,
	"bpm" integer,
	"musical_key" text,
	"genre" text,
	"daw" text,
	CONSTRAINT "project_progress_range" CHECK ("the_plan"."projects"."progress" BETWEEN 0 AND 100),
	CONSTRAINT "project_bpm_range" CHECK ("the_plan"."projects"."bpm" BETWEEN 1 AND 999),
	CONSTRAINT "project_dates_order" CHECK ("the_plan"."projects"."target_date" >= "the_plan"."projects"."start_date")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"area_id" text NOT NULL,
	"url" text,
	"topic_id" uuid,
	"project_id" uuid,
	"goal_id" uuid,
	"record_id" uuid
);
--> statement-breakpoint
CREATE TABLE "the_plan"."topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"area_id" text NOT NULL,
	"parent_id" uuid,
	"project_id" uuid,
	CONSTRAINT "topics_no_self_parent" CHECK ("the_plan"."topics"."parent_id" <> "the_plan"."topics"."id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."world_activity_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"area_id" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" "the_plan"."world_activity_action" NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."area_record_tasks" (
	"task_id" uuid NOT NULL,
	"record_id" uuid NOT NULL,
	CONSTRAINT "area_record_tasks_record_id_task_id_pk" PRIMARY KEY("record_id","task_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."task_resources" (
	"task_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	CONSTRAINT "task_resources_resource_id_task_id_pk" PRIMARY KEY("resource_id","task_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."recurrence_exceptions" (
	"task_id" uuid NOT NULL,
	"occurrence_key" text NOT NULL,
	"kind" text NOT NULL,
	"original_date" date,
	"original_time" time(0),
	"window_start" date,
	"window_end" date,
	"slot" integer,
	"scheduled_date" date,
	"scheduled_time" time(0),
	"time_override_set" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"completed_at" timestamp with time zone,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrence_exceptions_task_id_occurrence_key_pk" PRIMARY KEY("task_id","occurrence_key"),
	CONSTRAINT "recurrence_exceptions_status" CHECK ("the_plan"."recurrence_exceptions"."status" in ('pending', 'completed', 'skipped')),
	CONSTRAINT "recurrence_exceptions_completion" CHECK (("the_plan"."recurrence_exceptions"."status" = 'completed') = ("the_plan"."recurrence_exceptions"."completed_at" is not null)),
	CONSTRAINT "recurrence_exceptions_identity" CHECK ((
    "the_plan"."recurrence_exceptions"."kind" = 'scheduled' and "the_plan"."recurrence_exceptions"."original_date" is not null and "the_plan"."recurrence_exceptions"."window_start" is null and "the_plan"."recurrence_exceptions"."window_end" is null and "the_plan"."recurrence_exceptions"."slot" is null
    or "the_plan"."recurrence_exceptions"."kind" = 'weekly-target' and "the_plan"."recurrence_exceptions"."original_date" is null and "the_plan"."recurrence_exceptions"."original_time" is null and "the_plan"."recurrence_exceptions"."window_start" is not null and "the_plan"."recurrence_exceptions"."window_end" is not null and "the_plan"."recurrence_exceptions"."window_end" >= "the_plan"."recurrence_exceptions"."window_start" and "the_plan"."recurrence_exceptions"."slot" is not null and "the_plan"."recurrence_exceptions"."slot" between 1 and 21
  ))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."recurrence_rules" (
	"task_id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"anchor_date" date NOT NULL,
	"interval" integer DEFAULT 1 NOT NULL,
	"weekdays" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"times_per_week" integer,
	"end_date" date,
	"max_occurrences" integer,
	"local_time" time(0),
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrence_rules_kind" CHECK ("the_plan"."recurrence_rules"."kind" in ('once', 'daily', 'weekly', 'monthly', 'weekly-target')),
	CONSTRAINT "recurrence_rules_interval" CHECK ("the_plan"."recurrence_rules"."interval" between 1 and 365),
	CONSTRAINT "recurrence_rules_unit_interval" CHECK ("the_plan"."recurrence_rules"."kind" not in ('weekly-target', 'once') or "the_plan"."recurrence_rules"."interval" = 1),
	CONSTRAINT "recurrence_rules_end" CHECK ("the_plan"."recurrence_rules"."end_date" is null or "the_plan"."recurrence_rules"."end_date" >= "the_plan"."recurrence_rules"."anchor_date"),
	CONSTRAINT "recurrence_rules_limit" CHECK ("the_plan"."recurrence_rules"."max_occurrences" is null or "the_plan"."recurrence_rules"."max_occurrences" between 1 and 10000),
	CONSTRAINT "recurrence_rules_weekdays" CHECK (case when "the_plan"."recurrence_rules"."kind" = 'weekly' then cardinality("the_plan"."recurrence_rules"."weekdays") between 1 and 7 and "the_plan"."recurrence_rules"."weekdays" <@ array[1, 2, 3, 4, 5, 6, 7] else cardinality("the_plan"."recurrence_rules"."weekdays") = 0 end),
	CONSTRAINT "recurrence_rules_target" CHECK (case when "the_plan"."recurrence_rules"."kind" = 'weekly-target' then "the_plan"."recurrence_rules"."times_per_week" is not null and "the_plan"."recurrence_rules"."times_per_week" between 1 and 21 and "the_plan"."recurrence_rules"."local_time" is null else "the_plan"."recurrence_rules"."times_per_week" is null end)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."activity_log" ADD CONSTRAINT "activity_log_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."attachments" ADD CONSTRAINT "attachments_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_areas" ADD CONSTRAINT "task_areas_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_areas" ADD CONSTRAINT "task_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_checklist_items" ADD CONSTRAINT "task_checklist_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_checklist_items" ADD CONSTRAINT "task_checklist_items_promoted_task_id_tasks_id_fk" FOREIGN KEY ("promoted_task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_dependencies" ADD CONSTRAINT "task_dependencies_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_dependencies" ADD CONSTRAINT "task_dependencies_dependency_id_tasks_id_fk" FOREIGN KEY ("dependency_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_links" ADD CONSTRAINT "task_links_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_tags" ADD CONSTRAINT "task_tags_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_tags" ADD CONSTRAINT "task_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "the_plan"."tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."tasks" ADD CONSTRAINT "tasks_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."tasks" ADD CONSTRAINT "tasks_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."tasks" ADD CONSTRAINT "tasks_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."tasks" ADD CONSTRAINT "tasks_parent_id_tasks_id_fk" FOREIGN KEY ("parent_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_records" ADD CONSTRAINT "area_records_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_records" ADD CONSTRAINT "area_records_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_records" ADD CONSTRAINT "area_records_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_records" ADD CONSTRAINT "area_records_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."goal_areas" ADD CONSTRAINT "goal_areas_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."goal_areas" ADD CONSTRAINT "goal_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."milestones" ADD CONSTRAINT "milestones_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."milestones" ADD CONSTRAINT "milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."project_areas" ADD CONSTRAINT "project_areas_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."project_areas" ADD CONSTRAINT "project_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."project_goals" ADD CONSTRAINT "project_goals_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."project_goals" ADD CONSTRAINT "project_goals_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."resources" ADD CONSTRAINT "resources_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."resources" ADD CONSTRAINT "resources_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."resources" ADD CONSTRAINT "resources_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."resources" ADD CONSTRAINT "resources_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."resources" ADD CONSTRAINT "resources_record_id_area_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."area_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."topics" ADD CONSTRAINT "topics_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."topics" ADD CONSTRAINT "topics_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."topics" ADD CONSTRAINT "topics_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."world_activity_log" ADD CONSTRAINT "world_activity_log_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "the_plan"."areas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_record_tasks" ADD CONSTRAINT "area_record_tasks_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."area_record_tasks" ADD CONSTRAINT "area_record_tasks_record_id_area_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."area_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_resources" ADD CONSTRAINT "task_resources_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."task_resources" ADD CONSTRAINT "task_resources_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_exceptions" ADD CONSTRAINT "recurrence_exceptions_task_id_recurrence_rules_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."recurrence_rules"("task_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."recurrence_rules" ADD CONSTRAINT "recurrence_rules_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_history_idx" ON "the_plan"."activity_log" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE INDEX "attachments_task_idx" ON "the_plan"."attachments" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "task_area_members_idx" ON "the_plan"."task_areas" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "task_checklist_task_idx" ON "the_plan"."task_checklist_items" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "task_dependencies_reverse_idx" ON "the_plan"."task_dependencies" USING btree ("dependency_id");--> statement-breakpoint
CREATE INDEX "task_tags_tag_idx" ON "the_plan"."task_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "task_parent_idx" ON "the_plan"."tasks" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "task_project_idx" ON "the_plan"."tasks" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "task_goal_idx" ON "the_plan"."tasks" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "task_topic_idx" ON "the_plan"."tasks" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "task_area_idx" ON "the_plan"."tasks" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "task_status_priority_idx" ON "the_plan"."tasks" USING btree ("status","priority") WHERE "the_plan"."tasks"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "task_due_on_idx" ON "the_plan"."tasks" USING btree ("due_on");--> statement-breakpoint
CREATE INDEX "task_due_at_idx" ON "the_plan"."tasks" USING btree ("due_at");--> statement-breakpoint
CREATE INDEX "area_records_area_kind_idx" ON "the_plan"."area_records" USING btree ("area_id","kind");--> statement-breakpoint
CREATE INDEX "area_records_topic_idx" ON "the_plan"."area_records" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "area_records_project_idx" ON "the_plan"."area_records" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "area_records_goal_idx" ON "the_plan"."area_records" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "goal_areas_area_idx" ON "the_plan"."goal_areas" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "milestones_goal_idx" ON "the_plan"."milestones" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "milestones_project_idx" ON "the_plan"."milestones" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_areas_area_idx" ON "the_plan"."project_areas" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "project_goals_goal_idx" ON "the_plan"."project_goals" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "resources_area_idx" ON "the_plan"."resources" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "resources_topic_idx" ON "the_plan"."resources" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "resources_project_idx" ON "the_plan"."resources" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "resources_goal_idx" ON "the_plan"."resources" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "resources_record_idx" ON "the_plan"."resources" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "topics_area_idx" ON "the_plan"."topics" USING btree ("area_id");--> statement-breakpoint
CREATE INDEX "topics_parent_idx" ON "the_plan"."topics" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "topics_project_idx" ON "the_plan"."topics" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "world_activity_area_date_idx" ON "the_plan"."world_activity_log" USING btree ("area_id","created_at");--> statement-breakpoint
CREATE INDEX "area_record_tasks_task_idx" ON "the_plan"."area_record_tasks" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "task_resources_task_idx" ON "the_plan"."task_resources" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "recurrence_exceptions_original" ON "the_plan"."recurrence_exceptions" USING btree ("task_id","original_date");--> statement-breakpoint
CREATE INDEX "recurrence_exceptions_window" ON "the_plan"."recurrence_exceptions" USING btree ("task_id","window_start","window_end");--> statement-breakpoint
CREATE INDEX "recurrence_exceptions_override" ON "the_plan"."recurrence_exceptions" USING btree ("task_id","scheduled_date");--> statement-breakpoint
INSERT INTO the_plan.areas (id,title,accent) VALUES
  ('universita','Università','#439eff'),
  ('lavoro','Lavoro','#f3b35d'),
  ('musica','Musica','#a47afe'),
  ('rap','Rap','#eb64c2'),
  ('allenamento-fisico','Allenamento Fisico','#61dcbc'),
  ('lavoro-mentale','Lavoro Mentale','#93e6fa')
ON CONFLICT (id) DO NOTHING;
