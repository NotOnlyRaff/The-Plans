CREATE TABLE "the_plan"."ai_agent_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"permission" text NOT NULL,
	"connection_scope" text DEFAULT '*' NOT NULL,
	"granted" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_agent_permission_env" CHECK ("the_plan"."ai_agent_permissions"."environment" in ('personal','demo','test')),
	CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','propose.missions','propose.planning'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"conversation_id" uuid,
	"message_id" uuid,
	"connection_id" uuid,
	"provider" text,
	"model" text,
	"status" text DEFAULT 'running' NOT NULL,
	"stop_reason" text,
	"generative_calls" integer DEFAULT 0 NOT NULL,
	"tool_calls" integer DEFAULT 0 NOT NULL,
	"steps" integer DEFAULT 0 NOT NULL,
	"limits" jsonb NOT NULL,
	"context_mode" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "ai_agent_run_env" CHECK ("the_plan"."ai_agent_runs"."environment" in ('personal','demo','test')),
	CONSTRAINT "ai_agent_run_status" CHECK ("the_plan"."ai_agent_runs"."status" in ('running','completed','limit_reached','failed','cancelled','timeout'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_briefings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"kind" text NOT NULL,
	"period_start" text NOT NULL,
	"facts_hash" text NOT NULL,
	"text" text NOT NULL,
	"connection_id" uuid,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_briefing_kind" CHECK ("the_plan"."ai_briefings"."kind" in ('daily','weekly'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_import_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"environment" text NOT NULL,
	"external_id" text,
	"title" text NOT NULL,
	"source_created_at" timestamp with time zone,
	"source_updated_at" timestamp with time zone,
	"messages" jsonb NOT NULL,
	"message_count" integer NOT NULL,
	"chars" integer NOT NULL,
	"content_hash" text NOT NULL,
	"status" text DEFAULT 'preview' NOT NULL,
	"duplicate_of" uuid,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"imported_at" timestamp with time zone,
	CONSTRAINT "ai_import_item_status" CHECK ("the_plan"."ai_import_items"."status" in ('preview','imported','skipped','duplicate'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"origin" text NOT NULL,
	"filename" text,
	"size_bytes" integer NOT NULL,
	"content_hash" text NOT NULL,
	"status" text DEFAULT 'preview' NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"imported_at" timestamp with time zone,
	CONSTRAINT "ai_import_env" CHECK ("the_plan"."ai_imports"."environment" in ('personal','demo','test')),
	CONSTRAINT "ai_import_kind" CHECK ("the_plan"."ai_imports"."kind" in ('text','markdown','chatgpt-export-json','chatgpt-export-zip')),
	CONSTRAINT "ai_import_status" CHECK ("the_plan"."ai_imports"."status" in ('preview','imported','discarded')),
	CONSTRAINT "ai_import_title" CHECK (length("the_plan"."ai_imports"."title") between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proposal_id" uuid NOT NULL,
	"proposal_revision" integer NOT NULL,
	"proposal_hash" text NOT NULL,
	"environment" text NOT NULL,
	"confirmation_key" text NOT NULL,
	"status" text NOT NULL,
	"result" jsonb,
	"error" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_operation_status" CHECK ("the_plan"."ai_operations"."status" in ('applied','failed'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"owner" text NOT NULL,
	"origin" text NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"title" text NOT NULL,
	"rationale" text DEFAULT '' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"hash" text NOT NULL,
	"operations" jsonb,
	"planning" jsonb,
	"preview" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conflicts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"conversation_id" uuid,
	"run_id" uuid,
	"connection_id" uuid,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"result" jsonb,
	"error" jsonb,
	CONSTRAINT "ai_proposal_env" CHECK ("the_plan"."ai_proposals"."environment" in ('personal','demo','test')),
	CONSTRAINT "ai_proposal_origin" CHECK ("the_plan"."ai_proposals"."origin" in ('agent','suggestion','owner')),
	CONSTRAINT "ai_proposal_kind" CHECK ("the_plan"."ai_proposals"."kind" in ('missions','planning')),
	CONSTRAINT "ai_proposal_status" CHECK ("the_plan"."ai_proposals"."status" in ('draft','awaiting_confirmation','applied','rejected','expired','failed')),
	CONSTRAINT "ai_proposal_title" CHECK (length("the_plan"."ai_proposals"."title") between 1 and 200),
	CONSTRAINT "ai_proposal_payload" CHECK (("the_plan"."ai_proposals"."kind" = 'missions' and "the_plan"."ai_proposals"."operations" is not null) or ("the_plan"."ai_proposals"."kind" = 'planning' and "the_plan"."ai_proposals"."planning" is not null))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_suggestion_states" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text NOT NULL,
	"key" text NOT NULL,
	"status" text NOT NULL,
	"until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_suggestion_status" CHECK ("the_plan"."ai_suggestion_states"."status" in ('dismissed','snoozed'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_tool_invocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"tool" text NOT NULL,
	"category" text NOT NULL,
	"status" text NOT NULL,
	"args" jsonb,
	"error_code" text,
	"result_chars" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_tool_invocation_status" CHECK ("the_plan"."ai_tool_invocations"."status" in ('completed','denied','invalid','failed','limit_reached')),
	CONSTRAINT "ai_tool_invocation_tool" CHECK (length("the_plan"."ai_tool_invocations"."tool") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_usage_events" ADD COLUMN "call_kind" text DEFAULT 'inference' NOT NULL;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_usage_events" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_runs" ADD CONSTRAINT "ai_agent_runs_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "the_plan"."ai_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_runs" ADD CONSTRAINT "ai_agent_runs_connection_id_ai_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "the_plan"."ai_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_briefings" ADD CONSTRAINT "ai_briefings_connection_id_ai_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "the_plan"."ai_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_import_items" ADD CONSTRAINT "ai_import_items_import_id_ai_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "the_plan"."ai_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_operations" ADD CONSTRAINT "ai_operations_proposal_id_ai_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "the_plan"."ai_proposals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_proposals" ADD CONSTRAINT "ai_proposals_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "the_plan"."ai_conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_proposals" ADD CONSTRAINT "ai_proposals_run_id_ai_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "the_plan"."ai_agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_proposals" ADD CONSTRAINT "ai_proposals_connection_id_ai_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "the_plan"."ai_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_tool_invocations" ADD CONSTRAINT "ai_tool_invocations_run_id_ai_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "the_plan"."ai_agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_agent_permission_unique" ON "the_plan"."ai_agent_permissions" USING btree ("environment","permission","connection_scope");--> statement-breakpoint
CREATE INDEX "ai_agent_run_conversation_idx" ON "the_plan"."ai_agent_runs" USING btree ("conversation_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_briefing_unique" ON "the_plan"."ai_briefings" USING btree ("environment","kind","period_start","facts_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_import_item_unique_content" ON "the_plan"."ai_import_items" USING btree ("environment","content_hash") WHERE "the_plan"."ai_import_items"."status" = 'imported';--> statement-breakpoint
CREATE INDEX "ai_import_item_import_idx" ON "the_plan"."ai_import_items" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "ai_import_env_idx" ON "the_plan"."ai_imports" USING btree ("environment","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_operation_confirmation" ON "the_plan"."ai_operations" USING btree ("proposal_id","confirmation_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_operation_single_apply" ON "the_plan"."ai_operations" USING btree ("proposal_id") WHERE "the_plan"."ai_operations"."status" = 'applied';--> statement-breakpoint
CREATE INDEX "ai_proposal_status_idx" ON "the_plan"."ai_proposals" USING btree ("environment","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_suggestion_unique" ON "the_plan"."ai_suggestion_states" USING btree ("environment","key");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_tool_invocation_seq" ON "the_plan"."ai_tool_invocations" USING btree ("run_id","seq");--> statement-breakpoint
ALTER TABLE "the_plan"."ai_usage_events" ADD CONSTRAINT "ai_usage_call_kind" CHECK ("the_plan"."ai_usage_events"."call_kind" in ('inference','metadata'));