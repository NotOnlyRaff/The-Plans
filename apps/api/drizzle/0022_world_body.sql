CREATE TABLE "the_plan"."body_catalog_state" (
	"key" text PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_exercise_muscles" (
	"exercise_id" text NOT NULL,
	"structure_id" text NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "body_exercise_muscles_exercise_id_structure_id_role_pk" PRIMARY KEY("exercise_id","structure_id","role"),
	CONSTRAINT "body_exercise_muscle_role" CHECK ("the_plan"."body_exercise_muscles"."role" in ('primary','secondary','stabilizer'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_exercise_notes" (
	"exercise_id" text PRIMARY KEY NOT NULL,
	"notes" text NOT NULL,
	"origin" text DEFAULT 'owner' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_exercise_note_origin" CHECK ("the_plan"."body_exercise_notes"."origin" in ('owner','import'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_exercises" (
	"id" text PRIMARY KEY NOT NULL,
	"origin" text NOT NULL,
	"name_it" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"pattern" text NOT NULL,
	"level" text NOT NULL,
	"laterality" text NOT NULL,
	"data" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_exercise_origin" CHECK ("the_plan"."body_exercises"."origin" in ('catalog','personal','import')),
	CONSTRAINT "body_exercise_name" CHECK (length(btrim("the_plan"."body_exercises"."name_it")) between 1 and 160),
	CONSTRAINT "body_exercise_level" CHECK ("the_plan"."body_exercises"."level" in ('base','intermedio','avanzato')),
	CONSTRAINT "body_exercise_laterality" CHECK ("the_plan"."body_exercises"."laterality" in ('bilateral','unilateral','alternating'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_external_refs" (
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"entity_kind" text NOT NULL,
	"entity_id" text NOT NULL,
	"content_hash" text NOT NULL,
	"run_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_external_refs_source_external_id_pk" PRIMARY KEY("source","external_id"),
	CONSTRAINT "body_external_kind" CHECK ("the_plan"."body_external_refs"."entity_kind" in ('exercise','muscle_group','program','session','file'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"owner_kind" text NOT NULL,
	"owner_id" text NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"author" text DEFAULT '' NOT NULL,
	"license" text DEFAULT 'personale' NOT NULL,
	"source_url" text,
	"origin" text DEFAULT 'upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "body_file_category" CHECK ("the_plan"."body_files"."category" in ('body','health')),
	CONSTRAINT "body_file_owner" CHECK ("the_plan"."body_files"."owner_kind" in ('exercise','injury','injury_event','journey','measurement','journal')),
	CONSTRAINT "body_file_origin" CHECK ("the_plan"."body_files"."origin" in ('upload','import')),
	CONSTRAINT "body_file_size" CHECK ("the_plan"."body_files"."size" > 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"actor" text DEFAULT 'owner' NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_history_actor" CHECK ("the_plan"."body_history"."actor" in ('owner','agent','import','catalog'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_import_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'preview' NOT NULL,
	"preview" jsonb NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_at" timestamp with time zone,
	CONSTRAINT "body_import_source" CHECK ("the_plan"."body_import_runs"."source" in ('notion-export')),
	CONSTRAINT "body_import_status" CHECK ("the_plan"."body_import_runs"."status" in ('preview','applied','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_injuries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"side" text DEFAULT 'unknown' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"onset_on" date,
	"onset_precision" text DEFAULT 'unknown' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_injury_side" CHECK ("the_plan"."body_injuries"."side" in ('left','right','bilateral','none','unknown')),
	CONSTRAINT "body_injury_status" CHECK ("the_plan"."body_injuries"."status" in ('active','recovering','resolved','chronic','unknown')),
	CONSTRAINT "body_injury_precision" CHECK ("the_plan"."body_injuries"."onset_precision" in ('day','month','year','unknown') and (("the_plan"."body_injuries"."onset_precision" = 'unknown') = ("the_plan"."body_injuries"."onset_on" is null))),
	CONSTRAINT "body_injury_title" CHECK (length(btrim("the_plan"."body_injuries"."title")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_injury_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"injury_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"occurred_on" date,
	"precision" text DEFAULT 'unknown' NOT NULL,
	"side" text DEFAULT 'unknown' NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"professional" text DEFAULT '' NOT NULL,
	"supersedes" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_injury_event_kind" CHECK ("the_plan"."body_injury_events"."kind" in ('onset','diagnosis','procedure','revision','visit','imaging','therapy','milestone','setback','note')),
	CONSTRAINT "body_injury_event_side" CHECK ("the_plan"."body_injury_events"."side" in ('left','right','bilateral','none','unknown')),
	CONSTRAINT "body_injury_event_precision" CHECK ("the_plan"."body_injury_events"."precision" in ('day','month','year','unknown') and (("the_plan"."body_injury_events"."precision" = 'unknown') = ("the_plan"."body_injury_events"."occurred_on" is null)))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_injury_structures" (
	"injury_id" uuid NOT NULL,
	"structure_id" text NOT NULL,
	CONSTRAINT "body_injury_structures_injury_id_structure_id_pk" PRIMARY KEY("injury_id","structure_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_journal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"injury_id" uuid,
	"entry_on" date NOT NULL,
	"pain" integer,
	"swelling" text,
	"sleep" text,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_journal_pain" CHECK ("the_plan"."body_journal"."pain" is null or "the_plan"."body_journal"."pain" between 0 and 10),
	CONSTRAINT "body_journal_swelling" CHECK ("the_plan"."body_journal"."swelling" is null or "the_plan"."body_journal"."swelling" in ('none','mild','moderate','marked'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"injury_id" uuid,
	"measured_on" date NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"side" text DEFAULT 'none' NOT NULL,
	"value" numeric(10, 2) NOT NULL,
	"unit" text NOT NULL,
	"method" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'self' NOT NULL,
	"context" text DEFAULT '' NOT NULL,
	"supersedes" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_measurement_side" CHECK ("the_plan"."body_measurements"."side" in ('left','right','bilateral','none','unknown')),
	CONSTRAINT "body_measurement_kind" CHECK ("the_plan"."body_measurements"."kind" in ('rom','circumference','strength','pain','hop','balance','bodyweight','other')),
	CONSTRAINT "body_measurement_source" CHECK ("the_plan"."body_measurements"."source" in ('self','professional','device','import')),
	CONSTRAINT "body_measurement_unit" CHECK (length(btrim("the_plan"."body_measurements"."unit")) between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_movements" (
	"id" text PRIMARY KEY NOT NULL,
	"name_it" text NOT NULL,
	"joint_id" text NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_program_version_exercises" (
	"program_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"exercise_id" text NOT NULL,
	CONSTRAINT "body_program_version_exercises_program_id_number_exercise_id_pk" PRIMARY KEY("program_id","number","exercise_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_program_versions" (
	"program_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"structure" jsonb NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_program_versions_program_id_number_pk" PRIMARY KEY("program_id","number")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"goal_id" uuid,
	"task_id" uuid,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_program_kind" CHECK ("the_plan"."body_programs"."kind" in ('single','weekly','progressive')),
	CONSTRAINT "body_program_status" CHECK ("the_plan"."body_programs"."status" in ('draft','active','completed','archived')),
	CONSTRAINT "body_program_title" CHECK (length(btrim("the_plan"."body_programs"."title")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_recovery_journeys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"injury_id" uuid NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"indicated_by" text DEFAULT '' NOT NULL,
	"started_on" date,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_journey_status" CHECK ("the_plan"."body_recovery_journeys"."status" in ('active','paused','completed','archived'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_recovery_phases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journey_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"goals" text DEFAULT '' NOT NULL,
	"criteria" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"started_on" date,
	"ended_on" date,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "body_phase_status" CHECK ("the_plan"."body_recovery_phases"."status" in ('planned','active','completed'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_restrictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journey_id" uuid NOT NULL,
	"phase_id" uuid,
	"description" text NOT NULL,
	"structure_id" text,
	"movement_id" text,
	"exercise_id" text,
	"limit_text" text DEFAULT '' NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"source" text DEFAULT '' NOT NULL,
	"lifted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_restriction_range" CHECK ("the_plan"."body_restrictions"."valid_to" is null or "the_plan"."body_restrictions"."valid_from" is null or "the_plan"."body_restrictions"."valid_to" >= "the_plan"."body_restrictions"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_session_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"block_label" text DEFAULT '' NOT NULL,
	"exercise_id" text NOT NULL,
	"planned" jsonb NOT NULL,
	"substituted_from" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	CONSTRAINT "body_session_exercise_status" CHECK ("the_plan"."body_session_exercises"."status" in ('pending','done','skipped'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid,
	"program_version" integer,
	"session_key" text,
	"title" text NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"planned_for" date,
	"calendar_event_id" uuid,
	"plan_snapshot" jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"running_since" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"active_seconds" integer DEFAULT 0 NOT NULL,
	"perceived_effort" integer,
	"notes" text DEFAULT '' NOT NULL,
	"origin" text DEFAULT 'app' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_session_status" CHECK ("the_plan"."body_sessions"."status" in ('planned','in_progress','paused','completed','abandoned','skipped')),
	CONSTRAINT "body_session_effort" CHECK ("the_plan"."body_sessions"."perceived_effort" is null or "the_plan"."body_sessions"."perceived_effort" between 1 and 10),
	CONSTRAINT "body_session_program" CHECK (("the_plan"."body_sessions"."program_id" is null) = ("the_plan"."body_sessions"."program_version" is null)),
	CONSTRAINT "body_session_origin" CHECK ("the_plan"."body_sessions"."origin" in ('app','import','agent'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_set_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_exercise_id" uuid NOT NULL,
	"set_number" integer NOT NULL,
	"side" text DEFAULT 'none' NOT NULL,
	"reps" integer,
	"load_kg" numeric(7, 2),
	"duration_seconds" integer,
	"distance_meters" numeric(9, 1),
	"rpe" numeric(3, 1),
	"rir" integer,
	"kind" text DEFAULT 'work' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "body_set_side" CHECK ("the_plan"."body_set_logs"."side" in ('left','right','bilateral','none','unknown')),
	CONSTRAINT "body_set_kind" CHECK ("the_plan"."body_set_logs"."kind" in ('work','warmup','drop','failure')),
	CONSTRAINT "body_set_values" CHECK (("the_plan"."body_set_logs"."reps" is null or "the_plan"."body_set_logs"."reps" between 0 and 1000) and ("the_plan"."body_set_logs"."load_kg" is null or "the_plan"."body_set_logs"."load_kg" between 0 and 2000) and ("the_plan"."body_set_logs"."duration_seconds" is null or "the_plan"."body_set_logs"."duration_seconds" between 0 and 86400) and ("the_plan"."body_set_logs"."rpe" is null or "the_plan"."body_set_logs"."rpe" between 1 and 10) and ("the_plan"."body_set_logs"."rir" is null or "the_plan"."body_set_logs"."rir" between 0 and 20) and ("the_plan"."body_set_logs"."distance_meters" is null or "the_plan"."body_set_logs"."distance_meters" >= 0)),
	CONSTRAINT "body_set_something" CHECK ("the_plan"."body_set_logs"."reps" is not null or "the_plan"."body_set_logs"."duration_seconds" is not null or "the_plan"."body_set_logs"."distance_meters" is not null)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."body_structures" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"parent_id" text,
	"name_it" text NOT NULL,
	"name_en" text NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "body_structure_kind" CHECK ("the_plan"."body_structures"."kind" in ('region','group','muscle','head','portion','joint','ligament','tendon','meniscus','cartilage','bone','fascia'))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."body_exercise_muscles" ADD CONSTRAINT "body_exercise_muscles_exercise_id_body_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."body_exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_exercise_muscles" ADD CONSTRAINT "body_exercise_muscles_structure_id_body_structures_id_fk" FOREIGN KEY ("structure_id") REFERENCES "the_plan"."body_structures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_exercise_notes" ADD CONSTRAINT "body_exercise_notes_exercise_id_body_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."body_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_external_refs" ADD CONSTRAINT "body_external_refs_run_id_body_import_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "the_plan"."body_import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_injury_events" ADD CONSTRAINT "body_injury_events_injury_id_body_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "the_plan"."body_injuries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_injury_events" ADD CONSTRAINT "body_injury_event_supersedes_fk" FOREIGN KEY ("supersedes") REFERENCES "the_plan"."body_injury_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_injury_structures" ADD CONSTRAINT "body_injury_structures_injury_id_body_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "the_plan"."body_injuries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_injury_structures" ADD CONSTRAINT "body_injury_structures_structure_id_body_structures_id_fk" FOREIGN KEY ("structure_id") REFERENCES "the_plan"."body_structures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_journal" ADD CONSTRAINT "body_journal_injury_id_body_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "the_plan"."body_injuries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_measurements" ADD CONSTRAINT "body_measurements_injury_id_body_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "the_plan"."body_injuries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_measurements" ADD CONSTRAINT "body_measurement_supersedes_fk" FOREIGN KEY ("supersedes") REFERENCES "the_plan"."body_measurements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_movements" ADD CONSTRAINT "body_movements_joint_id_body_structures_id_fk" FOREIGN KEY ("joint_id") REFERENCES "the_plan"."body_structures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_program_version_exercises" ADD CONSTRAINT "body_program_version_exercises_exercise_id_body_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."body_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_program_version_exercises" ADD CONSTRAINT "body_pve_version_fk" FOREIGN KEY ("program_id","number") REFERENCES "the_plan"."body_program_versions"("program_id","number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_program_versions" ADD CONSTRAINT "body_program_versions_program_id_body_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "the_plan"."body_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_programs" ADD CONSTRAINT "body_programs_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_programs" ADD CONSTRAINT "body_programs_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_recovery_journeys" ADD CONSTRAINT "body_recovery_journeys_injury_id_body_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "the_plan"."body_injuries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_recovery_phases" ADD CONSTRAINT "body_recovery_phases_journey_id_body_recovery_journeys_id_fk" FOREIGN KEY ("journey_id") REFERENCES "the_plan"."body_recovery_journeys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_restrictions" ADD CONSTRAINT "body_restrictions_journey_id_body_recovery_journeys_id_fk" FOREIGN KEY ("journey_id") REFERENCES "the_plan"."body_recovery_journeys"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_restrictions" ADD CONSTRAINT "body_restrictions_phase_id_body_recovery_phases_id_fk" FOREIGN KEY ("phase_id") REFERENCES "the_plan"."body_recovery_phases"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_restrictions" ADD CONSTRAINT "body_restrictions_structure_id_body_structures_id_fk" FOREIGN KEY ("structure_id") REFERENCES "the_plan"."body_structures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_restrictions" ADD CONSTRAINT "body_restrictions_movement_id_body_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "the_plan"."body_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_restrictions" ADD CONSTRAINT "body_restrictions_exercise_id_body_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."body_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_session_exercises" ADD CONSTRAINT "body_session_exercises_session_id_body_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."body_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_session_exercises" ADD CONSTRAINT "body_session_exercises_exercise_id_body_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."body_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_session_exercises" ADD CONSTRAINT "body_session_exercises_substituted_from_body_exercises_id_fk" FOREIGN KEY ("substituted_from") REFERENCES "the_plan"."body_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_sessions" ADD CONSTRAINT "body_sessions_program_id_body_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "the_plan"."body_programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_sessions" ADD CONSTRAINT "body_sessions_calendar_event_id_calendar_events_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "the_plan"."calendar_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_sessions" ADD CONSTRAINT "body_session_version_fk" FOREIGN KEY ("program_id","program_version") REFERENCES "the_plan"."body_program_versions"("program_id","number") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_set_logs" ADD CONSTRAINT "body_set_logs_session_exercise_id_body_session_exercises_id_fk" FOREIGN KEY ("session_exercise_id") REFERENCES "the_plan"."body_session_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."body_structures" ADD CONSTRAINT "body_structure_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "the_plan"."body_structures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "body_exercise_muscle_structure_idx" ON "the_plan"."body_exercise_muscles" USING btree ("structure_id");--> statement-breakpoint
CREATE INDEX "body_exercise_pattern_idx" ON "the_plan"."body_exercises" USING btree ("pattern");--> statement-breakpoint
CREATE INDEX "body_file_owner_idx" ON "the_plan"."body_files" USING btree ("owner_kind","owner_id");--> statement-breakpoint
CREATE INDEX "body_history_entity_idx" ON "the_plan"."body_history" USING btree ("entity","entity_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "body_injury_event_superseded_once" ON "the_plan"."body_injury_events" USING btree ("supersedes") WHERE "the_plan"."body_injury_events"."supersedes" is not null;--> statement-breakpoint
CREATE INDEX "body_injury_event_injury_idx" ON "the_plan"."body_injury_events" USING btree ("injury_id","occurred_on");--> statement-breakpoint
CREATE UNIQUE INDEX "body_measurement_superseded_once" ON "the_plan"."body_measurements" USING btree ("supersedes") WHERE "the_plan"."body_measurements"."supersedes" is not null;--> statement-breakpoint
CREATE INDEX "body_measurement_kind_idx" ON "the_plan"."body_measurements" USING btree ("kind","label","measured_on");--> statement-breakpoint
CREATE INDEX "body_pve_exercise_idx" ON "the_plan"."body_program_version_exercises" USING btree ("exercise_id");--> statement-breakpoint
CREATE UNIQUE INDEX "body_phase_position" ON "the_plan"."body_recovery_phases" USING btree ("journey_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "body_session_exercise_position" ON "the_plan"."body_session_exercises" USING btree ("session_id","position");--> statement-breakpoint
CREATE INDEX "body_session_exercise_exercise_idx" ON "the_plan"."body_session_exercises" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "body_session_planned_idx" ON "the_plan"."body_sessions" USING btree ("planned_for");--> statement-breakpoint
CREATE UNIQUE INDEX "body_session_single_live" ON "the_plan"."body_sessions" USING btree ("status") WHERE "the_plan"."body_sessions"."status" in ('in_progress','paused');--> statement-breakpoint
CREATE INDEX "body_set_exercise_idx" ON "the_plan"."body_set_logs" USING btree ("session_exercise_id","set_number");--> statement-breakpoint
CREATE INDEX "body_structure_parent_idx" ON "the_plan"."body_structures" USING btree ("parent_id");