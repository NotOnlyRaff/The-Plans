CREATE TABLE "the_plan"."strategic_goal_relations" (
	"from_goal" uuid NOT NULL,
	"to_goal" uuid NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "strategic_goal_relations_from_goal_to_goal_kind_pk" PRIMARY KEY("from_goal","to_goal","kind"),
	CONSTRAINT "strategic_relation_distinct" CHECK ("the_plan"."strategic_goal_relations"."from_goal" <> "the_plan"."strategic_goal_relations"."to_goal"),
	CONSTRAINT "strategic_relation_kind" CHECK ("the_plan"."strategic_goal_relations"."kind" in ('dependency','synergy','conflict'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."strategic_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"data" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategic_record_kind" CHECK ("the_plan"."strategic_records"."kind" in ('vision','scenario','season','review','decision')),
	CONSTRAINT "strategic_record_status" CHECK ("the_plan"."strategic_records"."status" in ('active','paused','archived')),
	CONSTRAINT "strategic_record_title" CHECK (length(btrim("the_plan"."strategic_records"."title")) between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."strategic_revisions" (
	"record_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "strategic_revisions_record_id_version_pk" PRIMARY KEY("record_id","version")
);
--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD CONSTRAINT "strategic_goal_relations_from_goal_goals_id_fk" FOREIGN KEY ("from_goal") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_goal_relations" ADD CONSTRAINT "strategic_goal_relations_to_goal_goals_id_fk" FOREIGN KEY ("to_goal") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_revisions" ADD CONSTRAINT "strategic_revisions_record_id_strategic_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "the_plan"."strategic_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategic_record_kind_updated" ON "the_plan"."strategic_records" USING btree ("kind","updated_at","id");