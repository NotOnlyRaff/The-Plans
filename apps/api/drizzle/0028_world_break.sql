CREATE TABLE "the_plan"."break_audio_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"provenance" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "break_audio_size" CHECK ("the_plan"."break_audio_files"."size" between 1 and 25165824)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."break_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"entry_date" date,
	"state" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"project_id" uuid,
	"goal_id" uuid,
	"task_id" uuid,
	"resource_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "break_kind_values" CHECK ("the_plan"."break_items"."kind" in ('module','week','activity','practice','root','listening','release','analysis','library','technique','production','version','journal','glossary','settings','pattern','progression','sample','attempt','preset','legacy')),
	CONSTRAINT "break_title_length" CHECK (length(btrim("the_plan"."break_items"."title")) between 1 and 200),
	CONSTRAINT "break_data_object" CHECK (jsonb_typeof("the_plan"."break_items"."data") = 'object'),
	CONSTRAINT "break_project_required" CHECK ("the_plan"."break_items"."kind" NOT IN ('production','version') OR "the_plan"."break_items"."project_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."break_revisions" (
	"item_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "break_revisions_item_id_version_pk" PRIMARY KEY("item_id","version")
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" ADD CONSTRAINT "break_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" ADD CONSTRAINT "break_items_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" ADD CONSTRAINT "break_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" ADD CONSTRAINT "break_items_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."break_revisions" ADD CONSTRAINT "break_revisions_item_id_break_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "the_plan"."break_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "break_items_kind_date_idx" ON "the_plan"."break_items" USING btree ("kind","archived_at","updated_at");--> statement-breakpoint
CREATE INDEX "break_items_project_idx" ON "the_plan"."break_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "break_items_search_idx" ON "the_plan"."break_items" USING gin (to_tsvector('simple', "title" || ' ' || "body" || ' ' || "data"::text));--> statement-breakpoint
CREATE UNIQUE INDEX "break_production_unique" ON "the_plan"."break_items" USING btree ("project_id") WHERE "the_plan"."break_items"."kind" = 'production';--> statement-breakpoint
CREATE UNIQUE INDEX "break_settings_unique" ON "the_plan"."break_items" USING btree ("kind") WHERE "the_plan"."break_items"."kind" = 'settings';--> statement-breakpoint
CREATE UNIQUE INDEX "break_activity_catalog_unique" ON "the_plan"."break_items" USING btree (("data"->>'catalogId')) WHERE "the_plan"."break_items"."kind" = 'activity' AND "the_plan"."break_items"."data" ? 'catalogId';--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase','read.break','share.break','propose.break','read.cypher','share.cypher','propose.cypher','read.mind','share.mind','propose.mind'));