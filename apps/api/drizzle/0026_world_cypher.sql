CREATE TYPE "the_plan"."cypher_record_kind" AS ENUM('idea', 'lexeme', 'collection', 'journal', 'artist', 'work', 'analysis', 'identity', 'project-profile', 'exercise-attempt', 'path-step', 'technique-note');--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_annotations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text_id" uuid NOT NULL,
	"line_id" text NOT NULL,
	"quote" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'accepted' NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_annotation_kind" CHECK ("the_plan"."cypher_annotations"."kind" in ('nota','figura','rima','accento','flow','revisione')),
	CONSTRAINT "cypher_annotation_status" CHECK ("the_plan"."cypher_annotations"."status" in ('accepted','hypothesis','rejected')),
	CONSTRAINT "cypher_annotation_origin" CHECK ("the_plan"."cypher_annotations"."origin" in ('user','analysis','agent')),
	CONSTRAINT "cypher_annotation_body" CHECK (length("the_plan"."cypher_annotations"."body") <= 4000 and length("the_plan"."cypher_annotations"."label") <= 120)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_flows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text_id" uuid NOT NULL,
	"text_version" integer,
	"name" text NOT NULL,
	"bpm" integer DEFAULT 90 NOT NULL,
	"beats_per_bar" integer DEFAULT 4 NOT NULL,
	"steps_per_beat" integer DEFAULT 4 NOT NULL,
	"bars" integer DEFAULT 4 NOT NULL,
	"cells" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"line_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"beat_ref" text DEFAULT '' NOT NULL,
	"take_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_flow_name" CHECK (length(btrim("the_plan"."cypher_flows"."name")) between 1 and 120),
	CONSTRAINT "cypher_flow_grid" CHECK ("the_plan"."cypher_flows"."bpm" between 20 and 300 and "the_plan"."cypher_flows"."beats_per_bar" between 1 and 12 and "the_plan"."cypher_flows"."steps_per_beat" in (1,2,3,4,6,8) and "the_plan"."cypher_flows"."bars" between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_id" uuid NOT NULL,
	"text_id" uuid NOT NULL,
	"line_id" text DEFAULT '' NOT NULL,
	"relation" text DEFAULT 'inserita' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_link_relation" CHECK ("the_plan"."cypher_links"."relation" in ('inserita','ispirazione','riferimento'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_record_revisions" (
	"record_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "the_plan"."cypher_record_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"state" text DEFAULT '' NOT NULL,
	"text_id" uuid,
	"project_id" uuid,
	"take_id" uuid,
	"session_id" uuid,
	"record_id" uuid,
	"flashcard_id" uuid,
	"resource_id" uuid,
	"technique" text,
	"portfolio" boolean DEFAULT false NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"source" text,
	"external_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_record_title" CHECK (length(btrim("the_plan"."cypher_records"."title")) between 1 and 200),
	CONSTRAINT "cypher_record_body" CHECK (length("the_plan"."cypher_records"."body") <= 20000),
	CONSTRAINT "cypher_record_origin" CHECK ("the_plan"."cypher_records"."origin" in ('user','import','demo','agent')),
	CONSTRAINT "cypher_record_no_self" CHECK ("the_plan"."cypher_records"."record_id" is null or "the_plan"."cypher_records"."record_id" <> "the_plan"."cypher_records"."id"),
	CONSTRAINT "cypher_record_version" CHECK ("the_plan"."cypher_records"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"mode" text DEFAULT '' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seed" integer,
	"words" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"reflection" text DEFAULT '' NOT NULL,
	"text_id" uuid,
	"calendar_event_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_session_kind" CHECK ("the_plan"."cypher_sessions"."kind" in ('freestyle','scrittura','voce','esercizio')),
	CONSTRAINT "cypher_session_status" CHECK ("the_plan"."cypher_sessions"."status" in ('active','completed','abandoned')),
	CONSTRAINT "cypher_session_end" CHECK ("the_plan"."cypher_sessions"."ended_at" is null or "the_plan"."cypher_sessions"."ended_at" >= "the_plan"."cypher_sessions"."started_at")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_takes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"text_id" uuid,
	"text_version" integer,
	"flow_id" uuid,
	"session_id" uuid,
	"storage_key" text NOT NULL,
	"mime" text NOT NULL,
	"bytes" integer NOT NULL,
	"duration_ms" integer NOT NULL,
	"peak" real,
	"rms_db" real,
	"silence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"silence_threshold_db" real,
	"beat_ref" text DEFAULT '' NOT NULL,
	"offset_ms" integer DEFAULT 0 NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"origin" text DEFAULT 'recording' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_take_mime" CHECK ("the_plan"."cypher_takes"."mime" in ('audio/webm','audio/ogg','audio/mp4','audio/wav')),
	CONSTRAINT "cypher_take_size" CHECK ("the_plan"."cypher_takes"."bytes" between 1 and 104857600 and "the_plan"."cypher_takes"."duration_ms" between 0 and 3600000),
	CONSTRAINT "cypher_take_peak" CHECK ("the_plan"."cypher_takes"."peak" is null or "the_plan"."cypher_takes"."peak" between 0 and 1),
	CONSTRAINT "cypher_take_origin" CHECK ("the_plan"."cypher_takes"."origin" in ('recording','import','demo'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_text_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"text_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"reason" text DEFAULT 'checkpoint' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_revision_reason" CHECK ("the_plan"."cypher_text_revisions"."reason" in ('checkpoint','snapshot','restore','import'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."cypher_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"form" text DEFAULT 'libero' NOT NULL,
	"concept" text DEFAULT '' NOT NULL,
	"theme" text DEFAULT '' NOT NULL,
	"genre" text DEFAULT '' NOT NULL,
	"mood" text DEFAULT '' NOT NULL,
	"point_of_view" text DEFAULT '' NOT NULL,
	"bpm" integer,
	"beat_ref" text DEFAULT '' NOT NULL,
	"project_id" uuid,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"overrides" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"source" text,
	"external_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cypher_text_title" CHECK (length(btrim("the_plan"."cypher_texts"."title")) between 1 and 160),
	CONSTRAINT "cypher_text_form" CHECK ("the_plan"."cypher_texts"."form" in ('rap','poesia','spoken-word','monologo','canzone','libero')),
	CONSTRAINT "cypher_text_bpm" CHECK ("the_plan"."cypher_texts"."bpm" is null or "the_plan"."cypher_texts"."bpm" between 20 and 300),
	CONSTRAINT "cypher_text_origin" CHECK ("the_plan"."cypher_texts"."origin" in ('user','import','demo','agent')),
	CONSTRAINT "cypher_text_sections" CHECK (jsonb_typeof("the_plan"."cypher_texts"."sections") = 'array'),
	CONSTRAINT "cypher_text_version" CHECK ("the_plan"."cypher_texts"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_annotations" ADD CONSTRAINT "cypher_annotations_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_flows" ADD CONSTRAINT "cypher_flows_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_flows" ADD CONSTRAINT "cypher_flows_take_id_cypher_takes_id_fk" FOREIGN KEY ("take_id") REFERENCES "the_plan"."cypher_takes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_links" ADD CONSTRAINT "cypher_links_record_id_cypher_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."cypher_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_links" ADD CONSTRAINT "cypher_links_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_record_revisions" ADD CONSTRAINT "cypher_record_revisions_record_id_cypher_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."cypher_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_take_id_cypher_takes_id_fk" FOREIGN KEY ("take_id") REFERENCES "the_plan"."cypher_takes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_session_id_cypher_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."cypher_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_flashcard_id_academy_flashcards_id_fk" FOREIGN KEY ("flashcard_id") REFERENCES "the_plan"."academy_flashcards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_records_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_records" ADD CONSTRAINT "cypher_record_link_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."cypher_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_sessions" ADD CONSTRAINT "cypher_sessions_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_sessions" ADD CONSTRAINT "cypher_sessions_calendar_event_id_calendar_events_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "the_plan"."calendar_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_takes" ADD CONSTRAINT "cypher_takes_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_takes" ADD CONSTRAINT "cypher_takes_session_id_cypher_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."cypher_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_text_revisions" ADD CONSTRAINT "cypher_text_revisions_text_id_cypher_texts_id_fk" FOREIGN KEY ("text_id") REFERENCES "the_plan"."cypher_texts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."cypher_texts" ADD CONSTRAINT "cypher_texts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cypher_annotation_text_idx" ON "the_plan"."cypher_annotations" USING btree ("text_id","line_id");--> statement-breakpoint
CREATE INDEX "cypher_flow_text_idx" ON "the_plan"."cypher_flows" USING btree ("text_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_link_unique" ON "the_plan"."cypher_links" USING btree ("record_id","text_id","relation");--> statement-breakpoint
CREATE INDEX "cypher_link_text_idx" ON "the_plan"."cypher_links" USING btree ("text_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_record_revision_unique" ON "the_plan"."cypher_record_revisions" USING btree ("record_id","version");--> statement-breakpoint
CREATE INDEX "cypher_records_kind_idx" ON "the_plan"."cypher_records" USING btree ("kind","archived_at","updated_at");--> statement-breakpoint
CREATE INDEX "cypher_records_text_idx" ON "the_plan"."cypher_records" USING btree ("text_id");--> statement-breakpoint
CREATE INDEX "cypher_records_project_idx" ON "the_plan"."cypher_records" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "cypher_records_record_idx" ON "the_plan"."cypher_records" USING btree ("record_id");--> statement-breakpoint
CREATE INDEX "cypher_records_search_idx" ON "the_plan"."cypher_records" USING gin (to_tsvector('simple', "title" || ' ' || "body" || ' ' || "details"::text));--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_records_external_idx" ON "the_plan"."cypher_records" USING btree ("source","external_id") WHERE "the_plan"."cypher_records"."external_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_project_profile_unique" ON "the_plan"."cypher_records" USING btree ("project_id") WHERE "the_plan"."cypher_records"."kind" = 'project-profile';--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_identity_unique" ON "the_plan"."cypher_records" USING btree ("kind") WHERE "the_plan"."cypher_records"."kind" = 'identity';--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_path_step_unique" ON "the_plan"."cypher_records" USING btree ("technique") WHERE "the_plan"."cypher_records"."kind" = 'path-step';--> statement-breakpoint
CREATE INDEX "cypher_session_kind_idx" ON "the_plan"."cypher_sessions" USING btree ("kind","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_take_storage_idx" ON "the_plan"."cypher_takes" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "cypher_take_text_idx" ON "the_plan"."cypher_takes" USING btree ("text_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_revision_unique" ON "the_plan"."cypher_text_revisions" USING btree ("text_id","version","reason");--> statement-breakpoint
CREATE INDEX "cypher_revision_text_idx" ON "the_plan"."cypher_text_revisions" USING btree ("text_id","saved_at");--> statement-breakpoint
CREATE INDEX "cypher_texts_updated_idx" ON "the_plan"."cypher_texts" USING btree ("archived_at","updated_at");--> statement-breakpoint
CREATE INDEX "cypher_texts_project_idx" ON "the_plan"."cypher_texts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "cypher_texts_search_idx" ON "the_plan"."cypher_texts" USING gin (to_tsvector('simple', "title" || ' ' || "concept" || ' ' || "theme" || ' ' || "sections"::text));--> statement-breakpoint
CREATE UNIQUE INDEX "cypher_texts_external_idx" ON "the_plan"."cypher_texts" USING btree ("source","external_id") WHERE "the_plan"."cypher_texts"."external_id" is not null;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase','read.cypher','share.cypher','propose.cypher'));