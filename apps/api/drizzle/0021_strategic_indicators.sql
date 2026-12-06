ALTER TABLE "the_plan"."strategic_records" DROP CONSTRAINT "strategic_record_kind";--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD COLUMN "goal_id" uuid;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD CONSTRAINT "strategic_records_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "the_plan"."goals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategic_record_goal" ON "the_plan"."strategic_records" USING btree ("goal_id");--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD CONSTRAINT "strategic_indicator_goal" CHECK (("the_plan"."strategic_records"."kind" = 'indicator') = ("the_plan"."strategic_records"."goal_id" is not null));--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD CONSTRAINT "strategic_record_kind" CHECK ("the_plan"."strategic_records"."kind" in ('vision','scenario','season','review','decision','indicator'));