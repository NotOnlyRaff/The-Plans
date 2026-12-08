CREATE TABLE "the_plan"."academy_assessment_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"items" jsonb NOT NULL,
	"answers" jsonb NOT NULL,
	"reflection" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "academy_run_status" CHECK ("the_plan"."academy_assessment_runs"."status" in ('running','submitted','reviewed'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"exam_id" uuid,
	"title" text NOT NULL,
	"items" jsonb NOT NULL,
	"duration_minutes" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_assessment_duration" CHECK ("the_plan"."academy_assessments"."duration_minutes" between 1 and 600),
	CONSTRAINT "academy_assessment_title" CHECK (length(btrim("the_plan"."academy_assessments"."title")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"label" text NOT NULL,
	"color" text NOT NULL,
	"material" text DEFAULT 'ribbon' NOT NULL,
	"group_label" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"visible" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_bookmark_material" CHECK ("the_plan"."academy_bookmarks"."material" in ('ribbon','card','leather')),
	CONSTRAINT "academy_bookmark_label" CHECK (length(btrim("the_plan"."academy_bookmarks"."label")) between 1 and 4),
	CONSTRAINT "academy_bookmark_color" CHECK ("the_plan"."academy_bookmarks"."color" ~ '^#[0-9a-fA-F]{6}$')
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_curricula" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"title" text NOT NULL,
	"academic_year" text DEFAULT '' NOT NULL,
	"source_label" text DEFAULT '' NOT NULL,
	"source_url" text,
	"version_label" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'current' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_curriculum_status" CHECK ("the_plan"."academy_curricula"."status" in ('current','superseded'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_curriculum_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"curriculum_id" uuid NOT NULL,
	"parent_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"title" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"topic_id" uuid,
	CONSTRAINT "academy_curriculum_item_title" CHECK (length(btrim("the_plan"."academy_curriculum_items"."title")) between 1 and 300)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid,
	"exercise_id" uuid,
	"attempt_id" uuid,
	"page_id" uuid,
	"resource_id" uuid,
	"session_id" uuid,
	"question_id" uuid,
	"description" text NOT NULL,
	"correction" text DEFAULT '' NOT NULL,
	"cause" text DEFAULT 'unknown' NOT NULL,
	"concept" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_error_cause" CHECK ("the_plan"."academy_errors"."cause" in ('unknown','concept','method','calculation','reading','memory','distraction','other')),
	CONSTRAINT "academy_error_status" CHECK ("the_plan"."academy_errors"."status" in ('open','reviewing','resolved')),
	CONSTRAINT "academy_error_description" CHECK (length(btrim("the_plan"."academy_errors"."description")) between 1 and 4000)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exam_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"sitting_id" uuid,
	"attempted_on" date NOT NULL,
	"outcome" text DEFAULT 'pending' NOT NULL,
	"grade" integer,
	"honors" boolean DEFAULT false NOT NULL,
	"source" text DEFAULT 'reported' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_attempt_outcome" CHECK ("the_plan"."academy_exam_attempts"."outcome" in ('pending','passed','failed','withdrawn','absent','declined')),
	CONSTRAINT "academy_attempt_grade" CHECK ("the_plan"."academy_exam_attempts"."grade" is null or ("the_plan"."academy_exam_attempts"."grade" between 18 and 30 and "the_plan"."academy_exam_attempts"."outcome" in ('passed','declined'))),
	CONSTRAINT "academy_attempt_honors" CHECK (not "the_plan"."academy_exam_attempts"."honors" or "the_plan"."academy_exam_attempts"."grade" = 30),
	CONSTRAINT "academy_attempt_source" CHECK ("the_plan"."academy_exam_attempts"."source" in ('official','reported'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exam_prerequisites" (
	"exam_id" uuid NOT NULL,
	"requires_exam_id" uuid NOT NULL,
	"source_note" text DEFAULT '' NOT NULL,
	CONSTRAINT "academy_exam_prerequisites_exam_id_requires_exam_id_pk" PRIMARY KEY("exam_id","requires_exam_id"),
	CONSTRAINT "academy_prerequisite_self" CHECK ("the_plan"."academy_exam_prerequisites"."exam_id" <> "the_plan"."academy_exam_prerequisites"."requires_exam_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exam_sittings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"on_date" date,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"certainty" text DEFAULT 'unknown' NOT NULL,
	"mode" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"booking_deadline" date,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"booking" text DEFAULT 'none' NOT NULL,
	"calendar_event_id" uuid,
	"prep_task_id" uuid,
	"notes" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_sitting_certainty" CHECK ("the_plan"."academy_exam_sittings"."certainty" in ('confirmed','provisional','estimated','unknown')),
	CONSTRAINT "academy_sitting_unknown" CHECK (("the_plan"."academy_exam_sittings"."certainty" = 'unknown') = ("the_plan"."academy_exam_sittings"."on_date" is null)),
	CONSTRAINT "academy_sitting_time" CHECK (("the_plan"."academy_exam_sittings"."starts_at" is null and "the_plan"."academy_exam_sittings"."ends_at" is null) or ("the_plan"."academy_exam_sittings"."starts_at" is not null and "the_plan"."academy_exam_sittings"."ends_at" is not null and "the_plan"."academy_exam_sittings"."ends_at" > "the_plan"."academy_exam_sittings"."starts_at")),
	CONSTRAINT "academy_sitting_status" CHECK ("the_plan"."academy_exam_sittings"."status" in ('scheduled','changed','cancelled','held')),
	CONSTRAINT "academy_sitting_booking" CHECK ("the_plan"."academy_exam_sittings"."booking" in ('none','planned','booked','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"title" text NOT NULL,
	"mode" text DEFAULT 'written_oral' NOT NULL,
	"grading" text DEFAULT 'grade30' NOT NULL,
	"credits" integer,
	"curriculum_id" uuid,
	"milestone_id" uuid,
	"info" text DEFAULT '' NOT NULL,
	"prep_goals" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_exam_mode" CHECK ("the_plan"."academy_exams"."mode" in ('written','oral','written_oral','project','practical','other')),
	CONSTRAINT "academy_exam_grading" CHECK ("the_plan"."academy_exams"."grading" in ('grade30','pass_fail')),
	CONSTRAINT "academy_exam_credits" CHECK ("the_plan"."academy_exams"."credits" between 0 and 60),
	CONSTRAINT "academy_exam_title" CHECK (length(btrim("the_plan"."academy_exams"."title")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exercise_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exercise_id" uuid NOT NULL,
	"exercise_version" integer NOT NULL,
	"solution_snapshot" jsonb NOT NULL,
	"session_id" uuid,
	"run_id" uuid,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"duration_seconds" integer,
	"outcome" text DEFAULT 'unassessed' NOT NULL,
	"evaluation_source" text DEFAULT 'none' NOT NULL,
	"correction" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"solution_viewed" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "academy_exercise_attempt_outcome" CHECK ("the_plan"."academy_exercise_attempts"."outcome" in ('unassessed','correct','partial','wrong')),
	CONSTRAINT "academy_exercise_attempt_source" CHECK ("the_plan"."academy_exercise_attempts"."evaluation_source" in ('none','self','manual','deterministic','jarvis')),
	CONSTRAINT "academy_exercise_attempt_duration" CHECK ("the_plan"."academy_exercise_attempts"."duration_seconds" between 0 and 86400)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid,
	"title" text NOT NULL,
	"kind" text DEFAULT 'text' NOT NULL,
	"difficulty" integer,
	"source_kind" text DEFAULT 'personal' NOT NULL,
	"source_label" text DEFAULT '' NOT NULL,
	"prompt" jsonb NOT NULL,
	"hints" jsonb NOT NULL,
	"solution" jsonb NOT NULL,
	"explanation" jsonb NOT NULL,
	"answer_key" jsonb,
	"plain_text" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_exercise_kind" CHECK ("the_plan"."academy_exercises"."kind" in ('math','theory','programming','text','other')),
	CONSTRAINT "academy_exercise_difficulty" CHECK ("the_plan"."academy_exercises"."difficulty" between 1 and 5),
	CONSTRAINT "academy_exercise_source" CHECK ("the_plan"."academy_exercises"."source_kind" in ('official','teacher','past_exam','book','personal','generated')),
	CONSTRAINT "academy_exercise_title" CHECK (length(btrim("the_plan"."academy_exercises"."title")) between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_external_refs" (
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"content_hash" text NOT NULL,
	"run_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_external_refs_source_external_id_pk" PRIMARY KEY("source","external_id"),
	CONSTRAINT "academy_external_entity" CHECK ("the_plan"."academy_external_refs"."entity" in ('subject','topic','page','flashcard','question','exercise','resource'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"storage_key" text NOT NULL,
	"width" integer,
	"height" integer,
	"origin" text DEFAULT 'upload' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "academy_file_mime" CHECK ("the_plan"."academy_files"."mime" in ('application/pdf','image/png','image/jpeg')),
	CONSTRAINT "academy_file_size" CHECK ("the_plan"."academy_files"."size" > 0),
	CONSTRAINT "academy_file_origin" CHECK ("the_plan"."academy_files"."origin" in ('upload','import','demo'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_flashcards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid,
	"page_id" uuid,
	"front" text NOT NULL,
	"back" text NOT NULL,
	"source" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"spaced" boolean DEFAULT true NOT NULL,
	"box" integer DEFAULT 0 NOT NULL,
	"due_on" date,
	"suspended" boolean DEFAULT false NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_flashcard_box" CHECK ("the_plan"."academy_flashcards"."box" between 0 and 8),
	CONSTRAINT "academy_flashcard_front" CHECK (length(btrim("the_plan"."academy_flashcards"."front")) between 1 and 2000),
	CONSTRAINT "academy_flashcard_back" CHECK (length("the_plan"."academy_flashcards"."back") <= 4000),
	CONSTRAINT "academy_flashcard_origin" CHECK ("the_plan"."academy_flashcards"."origin" in ('user','import','demo','agent'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"actor" text DEFAULT 'owner' NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_history_actor" CHECK ("the_plan"."academy_history"."actor" in ('owner','agent','import','demo'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_import_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"format" text NOT NULL,
	"status" text DEFAULT 'previewed' NOT NULL,
	"subject_id" uuid,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"applied_at" timestamp with time zone,
	CONSTRAINT "academy_import_format" CHECK ("the_plan"."academy_import_runs"."format" in ('markdown','csv','notion')),
	CONSTRAINT "academy_import_status" CHECK ("the_plan"."academy_import_runs"."status" in ('previewed','applied','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_lesson_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid NOT NULL,
	"on_date" date NOT NULL,
	"calendar_event_id" uuid,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"attendance" text,
	"note" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "academy_lesson_occurrence_status" CHECK ("the_plan"."academy_lesson_occurrences"."status" in ('scheduled','moved','cancelled','retired')),
	CONSTRAINT "academy_lesson_attendance" CHECK ("the_plan"."academy_lesson_occurrences"."attendance" is null or "the_plan"."academy_lesson_occurrences"."attendance" in ('attended','missed','partial'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_lesson_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"kind" text DEFAULT 'lesson' NOT NULL,
	"teacher" text DEFAULT '' NOT NULL,
	"room" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"online_url" text,
	"weekday" integer NOT NULL,
	"starts_time" text NOT NULL,
	"ends_time" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	"period_id" uuid,
	"previous_id" uuid,
	"notes" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_lesson_kind" CHECK ("the_plan"."academy_lesson_series"."kind" in ('lesson','lab','exercise_class','office_hours','seminar')),
	CONSTRAINT "academy_lesson_weekday" CHECK ("the_plan"."academy_lesson_series"."weekday" between 1 and 7),
	CONSTRAINT "academy_lesson_time" CHECK ("the_plan"."academy_lesson_series"."starts_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "the_plan"."academy_lesson_series"."ends_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and "the_plan"."academy_lesson_series"."ends_time" > "the_plan"."academy_lesson_series"."starts_time"),
	CONSTRAINT "academy_lesson_validity" CHECK ("the_plan"."academy_lesson_series"."valid_to" >= "the_plan"."academy_lesson_series"."valid_from" and "the_plan"."academy_lesson_series"."valid_to" - "the_plan"."academy_lesson_series"."valid_from" <= 366),
	CONSTRAINT "academy_lesson_status" CHECK ("the_plan"."academy_lesson_series"."status" in ('active','closed','suspended'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_kind" text NOT NULL,
	"from_id" uuid NOT NULL,
	"to_kind" text NOT NULL,
	"to_id" uuid NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_link_kinds" CHECK ("the_plan"."academy_links"."from_kind" in ('topic','page') and "the_plan"."academy_links"."to_kind" in ('topic','page','resource','exercise','flashcard','question','session','goal','task'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_page_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page_id" uuid NOT NULL,
	"page_version" integer NOT NULL,
	"title" text NOT NULL,
	"blocks" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_page_topics" (
	"page_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	CONSTRAINT "academy_page_topics_page_id_topic_id_pk" PRIMARY KEY("page_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'notes' NOT NULL,
	"provenance" text DEFAULT 'personal' NOT NULL,
	"source_label" text DEFAULT '' NOT NULL,
	"blocks" jsonb NOT NULL,
	"plain_text" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_page_kind" CHECK ("the_plan"."academy_pages"."kind" in ('notes','summary','lesson','outline','definitions','other')),
	CONSTRAINT "academy_page_provenance" CHECK ("the_plan"."academy_pages"."provenance" in ('personal','official','teacher','import')),
	CONSTRAINT "academy_page_title" CHECK (length(btrim("the_plan"."academy_pages"."title")) between 1 and 200),
	CONSTRAINT "academy_page_origin" CHECK ("the_plan"."academy_pages"."origin" in ('user','import','demo','agent'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"kind" text DEFAULT 'semester' NOT NULL,
	"academic_year" text DEFAULT '' NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_period_kind" CHECK ("the_plan"."academy_periods"."kind" in ('academic_year','semester','term','custom')),
	CONSTRAINT "academy_period_label" CHECK (length(btrim("the_plan"."academy_periods"."label")) between 1 and 80),
	CONSTRAINT "academy_period_order" CHECK ("the_plan"."academy_periods"."ends_on" is null or "the_plan"."academy_periods"."starts_on" is null or "the_plan"."academy_periods"."ends_on" >= "the_plan"."academy_periods"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_profile" (
	"id" integer PRIMARY KEY NOT NULL,
	"display_name" text DEFAULT '' NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"motto" text DEFAULT '' NOT NULL,
	"university" text DEFAULT '' NOT NULL,
	"degree_course" text DEFAULT '' NOT NULL,
	"degree_class" text DEFAULT '' NOT NULL,
	"academic_year" text DEFAULT '' NOT NULL,
	"course_year" integer,
	"enrollment_status" text DEFAULT 'unspecified' NOT NULL,
	"planned_credits" integer,
	"admin_notes" text DEFAULT '' NOT NULL,
	"contacts" text DEFAULT '' NOT NULL,
	"goal_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_profile_singleton" CHECK ("the_plan"."academy_profile"."id" = 1),
	CONSTRAINT "academy_profile_status" CHECK ("the_plan"."academy_profile"."enrollment_status" in ('unspecified','enrolled','part_time','suspended','graduated','withdrawn')),
	CONSTRAINT "academy_profile_course_year" CHECK ("the_plan"."academy_profile"."course_year" between 1 and 10),
	CONSTRAINT "academy_profile_credits" CHECK ("the_plan"."academy_profile"."planned_credits" between 1 and 1000)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid,
	"exam_id" uuid,
	"kind" text DEFAULT 'theory' NOT NULL,
	"format" text DEFAULT 'open' NOT NULL,
	"prompt" text NOT NULL,
	"choices" jsonb,
	"answer" text DEFAULT '' NOT NULL,
	"provenance" text DEFAULT 'user' NOT NULL,
	"provenance_note" text DEFAULT '' NOT NULL,
	"collected_on" date,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_question_kind" CHECK ("the_plan"."academy_questions"."kind" in ('theory','practice')),
	CONSTRAINT "academy_question_format" CHECK ("the_plan"."academy_questions"."format" in ('open','oral','written','multiple_choice')),
	CONSTRAINT "academy_question_provenance" CHECK ("the_plan"."academy_questions"."provenance" in ('real_exam','teacher','user','generated')),
	CONSTRAINT "academy_question_choices" CHECK (("the_plan"."academy_questions"."format" = 'multiple_choice') = ("the_plan"."academy_questions"."choices" is not null)),
	CONSTRAINT "academy_question_prompt" CHECK (length(btrim("the_plan"."academy_questions"."prompt")) between 1 and 4000)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_resource_topics" (
	"resource_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"pages" text DEFAULT '' NOT NULL,
	CONSTRAINT "academy_resource_topics_resource_id_topic_id_pk" PRIMARY KEY("resource_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_resources" (
	"resource_id" uuid PRIMARY KEY NOT NULL,
	"subject_id" uuid,
	"kind" text DEFAULT 'document' NOT NULL,
	"author" text DEFAULT '' NOT NULL,
	"publisher" text DEFAULT '' NOT NULL,
	"year" integer,
	"identifier" text DEFAULT '' NOT NULL,
	"provenance" text DEFAULT 'personal' NOT NULL,
	"consult_state" text DEFAULT 'to_read' NOT NULL,
	"file_id" uuid,
	"exam_id" uuid,
	"held_on" date,
	"held_certainty" text DEFAULT 'unknown' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "academy_resource_kind" CHECK ("the_plan"."academy_resources"."kind" in ('pdf','handout','slides','document','image','chart','photo','book','article','video','recording','website','teacher_material','past_exam','other')),
	CONSTRAINT "academy_resource_provenance" CHECK ("the_plan"."academy_resources"."provenance" in ('official','teacher','personal','import','other')),
	CONSTRAINT "academy_resource_state" CHECK ("the_plan"."academy_resources"."consult_state" in ('to_read','reading','read','reference')),
	CONSTRAINT "academy_resource_certainty" CHECK ("the_plan"."academy_resources"."held_certainty" in ('confirmed','provisional','estimated','unknown')),
	CONSTRAINT "academy_resource_year" CHECK ("the_plan"."academy_resources"."year" between 1000 and 2200)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"flashcard_id" uuid NOT NULL,
	"kind" text DEFAULT 'review' NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_on" date NOT NULL,
	"grade" text,
	"answer" text DEFAULT '' NOT NULL,
	"box_before" integer NOT NULL,
	"box_after" integer NOT NULL,
	"due_before" date,
	"due_after" date,
	"session_id" uuid,
	CONSTRAINT "academy_review_kind" CHECK ("the_plan"."academy_reviews"."kind" in ('review','reschedule','suspend','resume','reset')),
	CONSTRAINT "academy_review_grade" CHECK ("the_plan"."academy_reviews"."grade" is null or "the_plan"."academy_reviews"."grade" in ('again','hard','good','easy'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid,
	"topic_id" uuid,
	"page_id" uuid,
	"sitting_id" uuid,
	"task_id" uuid,
	"kind" text DEFAULT 'study' NOT NULL,
	"goal" text DEFAULT '' NOT NULL,
	"planned_start" timestamp with time zone,
	"planned_date" date,
	"planned_minutes" integer,
	"calendar_event_id" uuid,
	"status" text DEFAULT 'planned' NOT NULL,
	"started_at" timestamp with time zone,
	"running_since" timestamp with time zone,
	"paused_since" timestamp with time zone,
	"active_seconds" integer DEFAULT 0 NOT NULL,
	"paused_seconds" integer DEFAULT 0 NOT NULL,
	"timer" boolean DEFAULT true NOT NULL,
	"ended_at" timestamp with time zone,
	"outcome" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"doubts" text DEFAULT '' NOT NULL,
	"next_steps" text DEFAULT '' NOT NULL,
	"materials" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"origin" text DEFAULT 'spontaneous' NOT NULL,
	"actor" text DEFAULT 'owner' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_session_kind" CHECK ("the_plan"."academy_study_sessions"."kind" in ('study','review','exercises','reading','exam_prep','other')),
	CONSTRAINT "academy_session_status" CHECK ("the_plan"."academy_study_sessions"."status" in ('planned','running','paused','completed','abandoned','cancelled')),
	CONSTRAINT "academy_session_origin" CHECK ("the_plan"."academy_study_sessions"."origin" in ('planner','subject','topic','page','spontaneous','exam','agent')),
	CONSTRAINT "academy_session_minutes" CHECK ("the_plan"."academy_study_sessions"."planned_minutes" between 1 and 1440),
	CONSTRAINT "academy_session_actor" CHECK ("the_plan"."academy_study_sessions"."actor" in ('owner','agent','import','demo')),
	CONSTRAINT "academy_session_seconds" CHECK ("the_plan"."academy_study_sessions"."active_seconds" >= 0 and "the_plan"."academy_study_sessions"."paused_seconds" >= 0)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"kind" text DEFAULT 'subject' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#702633' NOT NULL,
	"symbol" text DEFAULT '' NOT NULL,
	"teacher" text DEFAULT '' NOT NULL,
	"period_id" uuid,
	"credits" integer,
	"objective" text DEFAULT '' NOT NULL,
	"goal_id" uuid,
	"modules" jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"origin" text DEFAULT 'user' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academy_subject_kind" CHECK ("the_plan"."academy_subjects"."kind" in ('subject','topic','course','path','language','collection')),
	CONSTRAINT "academy_subject_title" CHECK (length(btrim("the_plan"."academy_subjects"."title")) between 1 and 120),
	CONSTRAINT "academy_subject_status" CHECK ("the_plan"."academy_subjects"."status" in ('active','paused','completed')),
	CONSTRAINT "academy_subject_color" CHECK ("the_plan"."academy_subjects"."color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "academy_subject_credits" CHECK ("the_plan"."academy_subjects"."credits" between 0 and 60),
	CONSTRAINT "academy_subject_origin" CHECK ("the_plan"."academy_subjects"."origin" in ('user','import','demo','agent'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."academy_topics" (
	"topic_id" uuid PRIMARY KEY NOT NULL,
	"subject_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"learning_state" text,
	"state_updated_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "academy_topic_state" CHECK ("the_plan"."academy_topics"."learning_state" is null or "the_plan"."academy_topics"."learning_state" in ('to_study','studying','read','understood','applied','to_review','verified'))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."academy_assessment_runs" ADD CONSTRAINT "academy_assessment_runs_assessment_id_academy_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "the_plan"."academy_assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_assessments" ADD CONSTRAINT "academy_assessments_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_assessments" ADD CONSTRAINT "academy_assessments_exam_id_academy_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_bookmarks" ADD CONSTRAINT "academy_bookmarks_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_curricula" ADD CONSTRAINT "academy_curricula_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_curriculum_items" ADD CONSTRAINT "academy_curriculum_items_curriculum_id_academy_curricula_id_fk" FOREIGN KEY ("curriculum_id") REFERENCES "the_plan"."academy_curricula"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_curriculum_items" ADD CONSTRAINT "academy_curriculum_items_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_curriculum_items" ADD CONSTRAINT "academy_curriculum_item_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "the_plan"."academy_curriculum_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_exercise_id_academy_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."academy_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_attempt_id_academy_exercise_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "the_plan"."academy_exercise_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_page_id_academy_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "the_plan"."academy_pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_errors" ADD CONSTRAINT "academy_errors_session_id_academy_study_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."academy_study_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_attempts" ADD CONSTRAINT "academy_exam_attempts_exam_id_academy_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_attempts" ADD CONSTRAINT "academy_exam_attempts_sitting_id_academy_exam_sittings_id_fk" FOREIGN KEY ("sitting_id") REFERENCES "the_plan"."academy_exam_sittings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_prerequisites" ADD CONSTRAINT "academy_exam_prerequisites_exam_id_academy_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_prerequisites" ADD CONSTRAINT "academy_exam_prerequisites_requires_exam_id_academy_exams_id_fk" FOREIGN KEY ("requires_exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_sittings" ADD CONSTRAINT "academy_exam_sittings_exam_id_academy_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_sittings" ADD CONSTRAINT "academy_exam_sittings_calendar_event_id_calendar_events_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "the_plan"."calendar_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exam_sittings" ADD CONSTRAINT "academy_exam_sittings_prep_task_id_tasks_id_fk" FOREIGN KEY ("prep_task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exams" ADD CONSTRAINT "academy_exams_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exams" ADD CONSTRAINT "academy_exams_curriculum_id_academy_curricula_id_fk" FOREIGN KEY ("curriculum_id") REFERENCES "the_plan"."academy_curricula"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exams" ADD CONSTRAINT "academy_exams_milestone_id_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "the_plan"."milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exercise_attempts" ADD CONSTRAINT "academy_exercise_attempts_exercise_id_academy_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "the_plan"."academy_exercises"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exercise_attempts" ADD CONSTRAINT "academy_exercise_attempts_session_id_academy_study_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."academy_study_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exercises" ADD CONSTRAINT "academy_exercises_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_exercises" ADD CONSTRAINT "academy_exercises_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_external_refs" ADD CONSTRAINT "academy_external_refs_run_id_academy_import_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "the_plan"."academy_import_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_flashcards" ADD CONSTRAINT "academy_flashcards_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_flashcards" ADD CONSTRAINT "academy_flashcards_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_flashcards" ADD CONSTRAINT "academy_flashcards_page_id_academy_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "the_plan"."academy_pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_import_runs" ADD CONSTRAINT "academy_import_runs_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_lesson_occurrences" ADD CONSTRAINT "academy_lesson_occurrences_series_id_academy_lesson_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "the_plan"."academy_lesson_series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_lesson_occurrences" ADD CONSTRAINT "academy_lesson_occurrences_calendar_event_id_calendar_events_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "the_plan"."calendar_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_lesson_series" ADD CONSTRAINT "academy_lesson_series_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_lesson_series" ADD CONSTRAINT "academy_lesson_series_period_id_academy_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "the_plan"."academy_periods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_lesson_series" ADD CONSTRAINT "academy_lesson_series_previous_fk" FOREIGN KEY ("previous_id") REFERENCES "the_plan"."academy_lesson_series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_page_revisions" ADD CONSTRAINT "academy_page_revisions_page_id_academy_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "the_plan"."academy_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_page_topics" ADD CONSTRAINT "academy_page_topics_page_id_academy_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "the_plan"."academy_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_page_topics" ADD CONSTRAINT "academy_page_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_pages" ADD CONSTRAINT "academy_pages_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_profile" ADD CONSTRAINT "academy_profile_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_questions" ADD CONSTRAINT "academy_questions_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_questions" ADD CONSTRAINT "academy_questions_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_questions" ADD CONSTRAINT "academy_questions_exam_id_academy_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "the_plan"."academy_exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_resource_topics" ADD CONSTRAINT "academy_resource_topics_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_resource_topics" ADD CONSTRAINT "academy_resource_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_resources" ADD CONSTRAINT "academy_resources_resource_id_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "the_plan"."resources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_resources" ADD CONSTRAINT "academy_resources_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_resources" ADD CONSTRAINT "academy_resources_file_id_academy_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "the_plan"."academy_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_reviews" ADD CONSTRAINT "academy_reviews_flashcard_id_academy_flashcards_id_fk" FOREIGN KEY ("flashcard_id") REFERENCES "the_plan"."academy_flashcards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_reviews" ADD CONSTRAINT "academy_reviews_session_id_academy_study_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "the_plan"."academy_study_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_page_id_academy_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "the_plan"."academy_pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_sitting_id_academy_exam_sittings_id_fk" FOREIGN KEY ("sitting_id") REFERENCES "the_plan"."academy_exam_sittings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_study_sessions" ADD CONSTRAINT "academy_study_sessions_calendar_event_id_calendar_events_id_fk" FOREIGN KEY ("calendar_event_id") REFERENCES "the_plan"."calendar_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_subjects" ADD CONSTRAINT "academy_subjects_period_id_academy_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "the_plan"."academy_periods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_subjects" ADD CONSTRAINT "academy_subjects_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_topics" ADD CONSTRAINT "academy_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "the_plan"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."academy_topics" ADD CONSTRAINT "academy_topics_subject_id_academy_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "the_plan"."academy_subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "academy_run_assessment_idx" ON "the_plan"."academy_assessment_runs" USING btree ("assessment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_bookmark_subject_idx" ON "the_plan"."academy_bookmarks" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "academy_curriculum_subject_idx" ON "the_plan"."academy_curricula" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "academy_curriculum_item_idx" ON "the_plan"."academy_curriculum_items" USING btree ("curriculum_id","parent_id","position");--> statement-breakpoint
CREATE INDEX "academy_error_subject_idx" ON "the_plan"."academy_errors" USING btree ("subject_id","status");--> statement-breakpoint
CREATE INDEX "academy_attempt_exam_idx" ON "the_plan"."academy_exam_attempts" USING btree ("exam_id","attempted_on");--> statement-breakpoint
CREATE INDEX "academy_sitting_exam_idx" ON "the_plan"."academy_exam_sittings" USING btree ("exam_id","on_date");--> statement-breakpoint
CREATE INDEX "academy_exam_subject_idx" ON "the_plan"."academy_exams" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "academy_exercise_attempt_idx" ON "the_plan"."academy_exercise_attempts" USING btree ("exercise_id","attempted_at");--> statement-breakpoint
CREATE INDEX "academy_exercise_subject_idx" ON "the_plan"."academy_exercises" USING btree ("subject_id","topic_id");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_file_hash_idx" ON "the_plan"."academy_files" USING btree ("sha256") WHERE "the_plan"."academy_files"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "academy_flashcard_due_idx" ON "the_plan"."academy_flashcards" USING btree ("due_on") WHERE "the_plan"."academy_flashcards"."archived_at" is null and not "the_plan"."academy_flashcards"."suspended";--> statement-breakpoint
CREATE INDEX "academy_flashcard_subject_idx" ON "the_plan"."academy_flashcards" USING btree ("subject_id","topic_id");--> statement-breakpoint
CREATE INDEX "academy_history_entity_idx" ON "the_plan"."academy_history" USING btree ("entity","entity_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_lesson_occurrence_idx" ON "the_plan"."academy_lesson_occurrences" USING btree ("series_id","on_date");--> statement-breakpoint
CREATE INDEX "academy_lesson_series_subject_idx" ON "the_plan"."academy_lesson_series" USING btree ("subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_link_unique_idx" ON "the_plan"."academy_links" USING btree ("from_kind","from_id","to_kind","to_id");--> statement-breakpoint
CREATE INDEX "academy_link_to_idx" ON "the_plan"."academy_links" USING btree ("to_kind","to_id");--> statement-breakpoint
CREATE INDEX "academy_page_revision_idx" ON "the_plan"."academy_page_revisions" USING btree ("page_id","created_at");--> statement-breakpoint
CREATE INDEX "academy_page_topic_idx" ON "the_plan"."academy_page_topics" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "academy_page_subject_idx" ON "the_plan"."academy_pages" USING btree ("subject_id","position");--> statement-breakpoint
CREATE INDEX "academy_page_search_idx" ON "the_plan"."academy_pages" USING gin (to_tsvector('simple', "title" || ' ' || "plain_text"));--> statement-breakpoint
CREATE INDEX "academy_question_subject_idx" ON "the_plan"."academy_questions" USING btree ("subject_id","exam_id");--> statement-breakpoint
CREATE INDEX "academy_resource_topic_idx" ON "the_plan"."academy_resource_topics" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "academy_resource_subject_idx" ON "the_plan"."academy_resources" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "academy_resource_file_idx" ON "the_plan"."academy_resources" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "academy_review_card_idx" ON "the_plan"."academy_reviews" USING btree ("flashcard_id","reviewed_at");--> statement-breakpoint
CREATE INDEX "academy_review_day_idx" ON "the_plan"."academy_reviews" USING btree ("reviewed_on");--> statement-breakpoint
CREATE UNIQUE INDEX "academy_session_live_idx" ON "the_plan"."academy_study_sessions" USING btree ("status") WHERE "the_plan"."academy_study_sessions"."status" in ('running','paused');--> statement-breakpoint
CREATE INDEX "academy_session_planned_idx" ON "the_plan"."academy_study_sessions" USING btree ("planned_start","planned_date");--> statement-breakpoint
CREATE INDEX "academy_session_started_idx" ON "the_plan"."academy_study_sessions" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "academy_subject_position_idx" ON "the_plan"."academy_subjects" USING btree ("position");--> statement-breakpoint
CREATE INDEX "academy_topic_subject_idx" ON "the_plan"."academy_topics" USING btree ("subject_id","position");