CREATE TABLE "the_plan"."time_preferences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"weekday" integer,
	"date" date,
	"kind" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"start" time NOT NULL,
	"end" time NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "time_preference_day" CHECK (("the_plan"."time_preferences"."date" is not null and "the_plan"."time_preferences"."weekday" is null) or ("the_plan"."time_preferences"."date" is null and "the_plan"."time_preferences"."weekday" between 1 and 7)),
	CONSTRAINT "time_preference_kind" CHECK ("the_plan"."time_preferences"."kind" in ('AVAILABLE','UNAVAILABLE','REST','FIXED')),
	CONSTRAINT "time_preference_order" CHECK ("the_plan"."time_preferences"."end" > "the_plan"."time_preferences"."start")
);
--> statement-breakpoint
CREATE INDEX "time_preference_date_idx" ON "the_plan"."time_preferences" USING btree ("date","weekday");
