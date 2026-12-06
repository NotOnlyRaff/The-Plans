CREATE TABLE "the_plan"."strategic_decision_sources" (
	"dossier_id" uuid NOT NULL,
	"dossier_version" integer NOT NULL,
	"source_id" uuid NOT NULL,
	"source_version" integer NOT NULL,
	CONSTRAINT "strategic_decision_sources_dossier_id_dossier_version_source_id_source_version_pk" PRIMARY KEY("dossier_id","dossier_version","source_id","source_version")
);
--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" DROP CONSTRAINT "strategic_record_kind";--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_decision_sources" ADD CONSTRAINT "decision_dossier_revision_fk" FOREIGN KEY ("dossier_id","dossier_version") REFERENCES "the_plan"."strategic_revisions"("record_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_decision_sources" ADD CONSTRAINT "decision_source_revision_fk" FOREIGN KEY ("source_id","source_version") REFERENCES "the_plan"."strategic_revisions"("record_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_source_revision_idx" ON "the_plan"."strategic_decision_sources" USING btree ("source_id","source_version");--> statement-breakpoint
ALTER TABLE "the_plan"."strategic_records" ADD CONSTRAINT "strategic_record_kind" CHECK ("the_plan"."strategic_records"."kind" in ('vision','scenario','season','review','decision','indicator','dossier'));