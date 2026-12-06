CREATE TABLE "the_plan"."economic_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "economic_account_kind" CHECK ("the_plan"."economic_accounts"."kind" in ('account','cash'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."economic_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"cents" bigint NOT NULL,
	"day" date NOT NULL,
	"until" date,
	"cadence" text NOT NULL,
	"category" text NOT NULL,
	"account_id" uuid,
	"to_account_id" uuid,
	"source_id" uuid,
	"occurrence_day" date,
	"goal_id" uuid,
	"project_id" uuid,
	"task_id" uuid,
	"position_id" uuid,
	CONSTRAINT "economic_entry_kind" CHECK ("the_plan"."economic_entries"."kind" in ('observation','income','expense','transfer','aggregate-income','aggregate-expense')),
	CONSTRAINT "economic_entry_state" CHECK ("the_plan"."economic_entries"."state" in ('actual','planned','estimated','cancelled')),
	CONSTRAINT "economic_entry_amount" CHECK (abs("the_plan"."economic_entries"."cents") <= 100000000000 and ("the_plan"."economic_entries"."kind" = 'observation' or "the_plan"."economic_entries"."cents" > 0)),
	CONSTRAINT "economic_entry_cadence" CHECK ("the_plan"."economic_entries"."cadence" in ('once','weekly','monthly','yearly') and ("the_plan"."economic_entries"."state" <> 'actual' or "the_plan"."economic_entries"."cadence" = 'once')),
	CONSTRAINT "economic_entry_dates" CHECK ("the_plan"."economic_entries"."until" is null or "the_plan"."economic_entries"."until" >= "the_plan"."economic_entries"."day"),
	CONSTRAINT "economic_entry_accounts" CHECK (
    ("the_plan"."economic_entries"."account_id" is null) = ("the_plan"."economic_entries"."kind" in ('aggregate-income','aggregate-expense'))
    and ("the_plan"."economic_entries"."to_account_id" is not null) = ("the_plan"."economic_entries"."kind" = 'transfer')
    and ("the_plan"."economic_entries"."to_account_id" is null or "the_plan"."economic_entries"."to_account_id" <> "the_plan"."economic_entries"."account_id")),
	CONSTRAINT "economic_entry_source" CHECK (("the_plan"."economic_entries"."source_id" is null) = ("the_plan"."economic_entries"."occurrence_day" is null) and "the_plan"."economic_entries"."source_id" is distinct from "the_plan"."economic_entries"."id")
);
--> statement-breakpoint
CREATE TABLE "the_plan"."economic_positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" text NOT NULL,
	"goal_id" uuid,
	"cents" bigint,
	"target_cents" bigint,
	"due" date,
	"date_precision" text NOT NULL,
	"initial_cents" bigint,
	"monthly_cents" bigint,
	"first_due" date,
	"nominal_bps" integer,
	"apr_bps" integer,
	"fees_cents" bigint,
	CONSTRAINT "economic_position_kind" CHECK ("the_plan"."economic_positions"."kind" in ('debt','receivable','savings','reserve')),
	CONSTRAINT "economic_position_precision" CHECK ("the_plan"."economic_positions"."date_precision" in ('exact','indicative')),
	CONSTRAINT "economic_position_amounts" CHECK ("the_plan"."economic_positions"."cents" >= 0 and "the_plan"."economic_positions"."cents" <= 100000000000 and "the_plan"."economic_positions"."target_cents" >= 0 and "the_plan"."economic_positions"."target_cents" <= 100000000000),
	CONSTRAINT "economic_position_goal_scope" CHECK ("the_plan"."economic_positions"."goal_id" is null or "the_plan"."economic_positions"."kind" in ('savings','reserve'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."economic_revisions" (
	"entity" text NOT NULL,
	"record_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "economic_revisions_entity_record_id_version_pk" PRIMARY KEY("entity","record_id","version")
);
--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_account_id_economic_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "the_plan"."economic_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_to_account_id_economic_accounts_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "the_plan"."economic_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_source_id_economic_entries_id_fk" FOREIGN KEY ("source_id") REFERENCES "the_plan"."economic_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "the_plan"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_entries" ADD CONSTRAINT "economic_entries_position_id_economic_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "the_plan"."economic_positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_positions" ADD CONSTRAINT "economic_positions_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "economic_entry_date" ON "the_plan"."economic_entries" USING btree ("day");--> statement-breakpoint
CREATE INDEX "economic_entry_account" ON "the_plan"."economic_entries" USING btree ("account_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "economic_entry_override" ON "the_plan"."economic_entries" USING btree ("source_id","occurrence_day");--> statement-breakpoint
CREATE UNIQUE INDEX "economic_position_goal" ON "the_plan"."economic_positions" USING btree ("goal_id");