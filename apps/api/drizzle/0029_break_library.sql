CREATE TABLE "the_plan"."break_cover_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "break_cover_size" CHECK ("the_plan"."break_cover_files"."size" between 1 and 8388608)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" DROP CONSTRAINT "break_kind_values";--> statement-breakpoint
ALTER TABLE "the_plan"."break_items" ADD CONSTRAINT "break_kind_values" CHECK ("the_plan"."break_items"."kind" in ('module','week','activity','practice','root','listening','release','analysis','library','collection','technique','production','version','journal','glossary','settings','pattern','progression','sample','attempt','preset','legacy'));