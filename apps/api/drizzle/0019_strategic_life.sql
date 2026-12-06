CREATE TABLE "the_plan"."strategic_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_kind" text NOT NULL,
	"subject_id" text NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategic_event_subject" CHECK ("the_plan"."strategic_events"."subject_kind" in ('goal','relation'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."strategic_links" (
	"owner_id" uuid NOT NULL,
	"owner_version" integer NOT NULL,
	"target_id" uuid NOT NULL,
	"target_version" integer NOT NULL,
	"role" text NOT NULL,
	CONSTRAINT "strategic_links_owner_id_owner_version_target_id_target_version_role_pk" PRIMARY KEY("owner_id","owner_version","target_id","target_version","role")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."strategic_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"origin" text NOT NULL,
	"subject_kind" text NOT NULL,
	"subject_id" text,
	"title" text NOT NULL,
	"reason" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"evidence_hash" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"seen_count" integer DEFAULT 1 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"snoozed_until" date,
	"handled_at" timestamp with time zone,
	"review_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "strategic_signal_status" CHECK ("the_plan"."strategic_signals"."status" in ('open','snoozed','dismissed','cleared','reviewed')),
	CONSTRAINT "strategic_signal_origin" CHECK ("the_plan"."strategic_signals"."origin" in ('periodic','adaptive','checkpoint'))
);
--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" DROP CONSTRAINT "strategic_relation_kind";--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" DROP CONSTRAINT "strategic_record_kind";--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD COLUMN "note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_links" ADD CONSTRAINT "strategic_link_owner_fk" FOREIGN KEY ("owner_id","owner_version") REFERENCES "the_plan"."strategic_revisions"("record_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_links" ADD CONSTRAINT "strategic_link_target_fk" FOREIGN KEY ("target_id","target_version") REFERENCES "the_plan"."strategic_revisions"("record_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_signals" ADD CONSTRAINT "strategic_signals_review_id_strategic_records_id_fk" FOREIGN KEY ("review_id") REFERENCES "the_plan"."strategic_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategic_event_subject_idx" ON "the_plan"."strategic_events" USING btree ("subject_kind","subject_id","created_at");--> statement-breakpoint
CREATE INDEX "strategic_link_target_idx" ON "the_plan"."strategic_links" USING btree ("target_id","target_version");--> statement-breakpoint
CREATE UNIQUE INDEX "strategic_signal_key" ON "the_plan"."strategic_signals" USING btree ("key");--> statement-breakpoint
CREATE INDEX "strategic_signal_status_idx" ON "the_plan"."strategic_signals" USING btree ("status","last_seen_at");--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD CONSTRAINT "strategic_relation_kind" CHECK ("the_plan"."strategic_goal_relations"."kind" in ('dependency','synergy','conflict','shared-resource','consequence'));--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD CONSTRAINT "strategic_record_kind" CHECK ("the_plan"."strategic_records"."kind" in ('vision','scenario','season','review','decision','indicator','dossier','review-plan'));