CREATE TABLE "the_plan"."mind_checkins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"emotions" text[] DEFAULT '{}'::text[] NOT NULL,
	"energy" integer,
	"stress" integer,
	"sleep_quality" integer,
	"focus" integer,
	"rest" integer,
	"mental_load" integer,
	"motivation" integer,
	"context_note" text DEFAULT '' NOT NULL,
	"entry_id" uuid,
	"share_with_jarvis" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_checkin_energy" CHECK ("the_plan"."mind_checkins"."energy" is null or "the_plan"."mind_checkins"."energy" between 1 and 5),
	CONSTRAINT "mind_checkin_stress" CHECK ("the_plan"."mind_checkins"."stress" is null or "the_plan"."mind_checkins"."stress" between 1 and 5),
	CONSTRAINT "mind_checkin_sleep" CHECK ("the_plan"."mind_checkins"."sleep_quality" is null or "the_plan"."mind_checkins"."sleep_quality" between 1 and 5),
	CONSTRAINT "mind_checkin_focus" CHECK ("the_plan"."mind_checkins"."focus" is null or "the_plan"."mind_checkins"."focus" between 1 and 5),
	CONSTRAINT "mind_checkin_rest" CHECK ("the_plan"."mind_checkins"."rest" is null or "the_plan"."mind_checkins"."rest" between 1 and 5),
	CONSTRAINT "mind_checkin_load" CHECK ("the_plan"."mind_checkins"."mental_load" is null or "the_plan"."mind_checkins"."mental_load" between 1 and 5),
	CONSTRAINT "mind_checkin_motivation" CHECK ("the_plan"."mind_checkins"."motivation" is null or "the_plan"."mind_checkins"."motivation" between 1 and 5),
	CONSTRAINT "mind_checkin_note" CHECK (length("the_plan"."mind_checkins"."context_note") <= 2000),
	CONSTRAINT "mind_checkin_version" CHECK ("the_plan"."mind_checkins"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"room" text NOT NULL,
	"kind" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"occurred_at" timestamp with time zone,
	"date_precision" text DEFAULT 'exact' NOT NULL,
	"date_label" text DEFAULT '' NOT NULL,
	"source_kind" text DEFAULT 'original' NOT NULL,
	"source_attribution" text DEFAULT '' NOT NULL,
	"person_label" text DEFAULT '' NOT NULL,
	"favorite" boolean DEFAULT false NOT NULL,
	"in_universe" boolean DEFAULT false NOT NULL,
	"universe_x" real,
	"universe_y" real,
	"private_only" boolean DEFAULT true NOT NULL,
	"share_with_jarvis" boolean DEFAULT false NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_entry_room" CHECK ("the_plan"."mind_entries"."room" in ('journal','mirror','thought','philosophy','memory','connection','quiet')),
	CONSTRAINT "mind_entry_kind" CHECK ("the_plan"."mind_entries"."kind" in ('page','reflection','draft','identity','desire','fear','aspiration','belief','doubt','conflict','viewpoint','change','star','value','principle','quote','question','contradiction','vision','dialogue','idea','memory','dream','relationship','experience','expectation','boundary','conversation','contemplation')),
	CONSTRAINT "mind_entry_title" CHECK (length("the_plan"."mind_entries"."title") <= 200),
	CONSTRAINT "mind_entry_body" CHECK (length("the_plan"."mind_entries"."body") <= 40000),
	CONSTRAINT "mind_entry_date_precision" CHECK ("the_plan"."mind_entries"."date_precision" in ('exact','approximate','unknown')),
	CONSTRAINT "mind_entry_date_label" CHECK (length("the_plan"."mind_entries"."date_label") <= 120),
	CONSTRAINT "mind_entry_source_kind" CHECK ("the_plan"."mind_entries"."source_kind" in ('original','quote','book','experience','dialogue')),
	CONSTRAINT "mind_entry_source_attr" CHECK (length("the_plan"."mind_entries"."source_attribution") <= 240),
	CONSTRAINT "mind_entry_person" CHECK (length("the_plan"."mind_entries"."person_label") <= 120),
	CONSTRAINT "mind_entry_origin" CHECK ("the_plan"."mind_entries"."origin" in ('user','demo','agent')),
	CONSTRAINT "mind_entry_version" CHECK ("the_plan"."mind_entries"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_file_size" CHECK ("the_plan"."mind_files"."size" > 0),
	CONSTRAINT "mind_file_filename" CHECK (length(btrim("the_plan"."mind_files"."filename")) between 1 and 180)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_group_items" (
	"group_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_group_items_pk" PRIMARY KEY("group_id","entry_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#9bb8ff' NOT NULL,
	"center_x" real,
	"center_y" real,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_group_kind" CHECK ("the_plan"."mind_groups"."kind" in ('constellation','nebula','orbit')),
	CONSTRAINT "mind_group_name" CHECK (length(btrim("the_plan"."mind_groups"."name")) between 1 and 120),
	CONSTRAINT "mind_group_desc" CHECK (length("the_plan"."mind_groups"."description") <= 1000),
	CONSTRAINT "mind_group_color" CHECK (length("the_plan"."mind_groups"."color") between 4 and 32),
	CONSTRAINT "mind_group_version" CHECK ("the_plan"."mind_groups"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_entry_id" uuid NOT NULL,
	"target_entry_id" uuid,
	"target_kind" text DEFAULT 'entry' NOT NULL,
	"target_external_id" uuid,
	"relation" text DEFAULT 'relates' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_link_target_kind" CHECK ("the_plan"."mind_links"."target_kind" in ('entry','task','decision','goal')),
	CONSTRAINT "mind_link_relation" CHECK ("the_plan"."mind_links"."relation" in ('relates','echoes','contrasts','inspires','grounds','questions','links')),
	CONSTRAINT "mind_link_note" CHECK (length("the_plan"."mind_links"."note") <= 300),
	CONSTRAINT "mind_link_target_consistent" CHECK (("the_plan"."mind_links"."target_kind" = 'entry' and "the_plan"."mind_links"."target_entry_id" is not null and "the_plan"."mind_links"."target_entry_id" <> "the_plan"."mind_links"."source_entry_id" and "the_plan"."mind_links"."target_external_id" is null) or ("the_plan"."mind_links"."target_kind" <> 'entry' and "the_plan"."mind_links"."target_entry_id" is null and "the_plan"."mind_links"."target_external_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."mind_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"discreet_mode_default" boolean DEFAULT false NOT NULL,
	"hide_previews" boolean DEFAULT true NOT NULL,
	"allow_cross_world_signals" boolean DEFAULT false NOT NULL,
	"ui_lock_enabled" boolean DEFAULT false NOT NULL,
	"ui_lock_hash" text,
	"quiet_defaults" jsonb DEFAULT '{"inhaleSec":4,"holdSec":2,"exhaleSec":6,"ambientSound":false}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mind_settings_singleton" CHECK ("the_plan"."mind_settings"."id" = 'default'),
	CONSTRAINT "mind_settings_version" CHECK ("the_plan"."mind_settings"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."mind_checkins" ADD CONSTRAINT "mind_checkins_entry_id_mind_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "the_plan"."mind_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."mind_files" ADD CONSTRAINT "mind_files_entry_id_mind_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "the_plan"."mind_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."mind_group_items" ADD CONSTRAINT "mind_group_items_group_id_mind_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "the_plan"."mind_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."mind_group_items" ADD CONSTRAINT "mind_group_items_entry_id_mind_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "the_plan"."mind_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."mind_links" ADD CONSTRAINT "mind_links_source_entry_id_mind_entries_id_fk" FOREIGN KEY ("source_entry_id") REFERENCES "the_plan"."mind_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."mind_links" ADD CONSTRAINT "mind_links_target_entry_id_mind_entries_id_fk" FOREIGN KEY ("target_entry_id") REFERENCES "the_plan"."mind_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mind_checkins_recorded_idx" ON "the_plan"."mind_checkins" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "mind_entries_room_idx" ON "the_plan"."mind_entries" USING btree ("room","archived_at","updated_at");--> statement-breakpoint
CREATE INDEX "mind_entries_universe_idx" ON "the_plan"."mind_entries" USING btree ("in_universe","archived_at");--> statement-breakpoint
CREATE INDEX "mind_entries_occurred_idx" ON "the_plan"."mind_entries" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "mind_entries_search_idx" ON "the_plan"."mind_entries" USING gin (to_tsvector('simple', "title" || ' ' || "body" || ' ' || "source_attribution" || ' ' || "person_label" || ' ' || "date_label"));--> statement-breakpoint
CREATE INDEX "mind_files_entry_idx" ON "the_plan"."mind_files" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "mind_group_items_entry_idx" ON "the_plan"."mind_group_items" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "mind_groups_kind_idx" ON "the_plan"."mind_groups" USING btree ("kind","archived_at");--> statement-breakpoint
CREATE INDEX "mind_links_source_idx" ON "the_plan"."mind_links" USING btree ("source_entry_id");--> statement-breakpoint
CREATE INDEX "mind_links_target_idx" ON "the_plan"."mind_links" USING btree ("target_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mind_links_unique_entry" ON "the_plan"."mind_links" USING btree ("source_entry_id","target_entry_id","relation") WHERE "the_plan"."mind_links"."target_kind" = 'entry';--> statement-breakpoint
CREATE UNIQUE INDEX "mind_links_unique_external" ON "the_plan"."mind_links" USING btree ("source_entry_id","target_kind","target_external_id","relation") WHERE "the_plan"."mind_links"."target_kind" <> 'entry';--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase','read.cypher','share.cypher','propose.cypher','read.mind','share.mind','propose.mind'));