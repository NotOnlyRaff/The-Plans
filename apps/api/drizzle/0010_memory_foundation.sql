CREATE TABLE "the_plan"."personal_memories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"kind" text NOT NULL,
	"content" text NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"sensitivity" text DEFAULT 'normal' NOT NULL,
	"provenance" text NOT NULL,
	"source" jsonb,
	"shared_connection_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"valid_from" timestamp with time zone,
	"valid_until" timestamp with time zone,
	"supersedes_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memory_environment" CHECK ("the_plan"."personal_memories"."environment" in ('personal','demo','test')),
	CONSTRAINT "memory_kind" CHECK ("the_plan"."personal_memories"."kind" in ('fact','preference','interest','principle','decision','habit','goal','other')),
	CONSTRAINT "memory_status" CHECK ("the_plan"."personal_memories"."status" in ('proposed','confirmed','suspended','superseded','deleted')),
	CONSTRAINT "memory_sensitivity" CHECK ("the_plan"."personal_memories"."sensitivity" in ('normal','sensitive')),
	CONSTRAINT "memory_provenance" CHECK ("the_plan"."personal_memories"."provenance" in ('explicit','extracted','inferred')),
	CONSTRAINT "memory_content" CHECK (length("the_plan"."personal_memories"."content") between 1 and 4000)
);
--> statement-breakpoint
CREATE INDEX "memory_environment_status_idx" ON "the_plan"."personal_memories" USING btree ("environment","status");--> statement-breakpoint
CREATE INDEX "memory_content_fts_idx" ON "the_plan"."personal_memories" USING gin (to_tsvector('italian', "content"));