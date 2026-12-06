CREATE TABLE "the_plan"."ai_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"label" text NOT NULL,
	"account_email" text,
	"account_subject" text,
	"status" text DEFAULT 'not_connected' NOT NULL,
	"status_detail" text,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"plan_usage_authorized" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"key_hint" text,
	"has_admin_key" boolean DEFAULT false NOT NULL,
	"modes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	CONSTRAINT "ai_connection_provider" CHECK ("the_plan"."ai_connections"."provider" in ('openai-chatgpt-plan','openai-api','mock')),
	CONSTRAINT "ai_connection_status" CHECK ("the_plan"."ai_connections"."status" in ('not_connected','authenticating','connected','plan_not_authorized','credentials_expired','limit_reached','unavailable','error')),
	CONSTRAINT "ai_connection_label" CHECK (length("the_plan"."ai_connections"."label") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "ai_conversation_title" CHECK (length("the_plan"."ai_conversations"."title") between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "the_plan"."ai_messages_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"connection_id" uuid,
	"connection_label" text,
	"provider" text,
	"model" text,
	"mode" text,
	"idempotency_key" text,
	"reply_to" uuid,
	"error_code" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "ai_message_role" CHECK ("the_plan"."ai_messages"."role" in ('user','assistant')),
	CONSTRAINT "ai_message_status" CHECK ("the_plan"."ai_messages"."status" in ('pending','streaming','completed','partial','failed','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_personas" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"instructions" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_persona_instructions" CHECK (length("the_plan"."ai_personas"."instructions") between 1 and 20000)
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "the_plan"."ai_usage_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid,
	"connection_label" text,
	"provider" text NOT NULL,
	"model" text,
	"conversation_id" uuid,
	"message_id" uuid,
	"outcome" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"cached_tokens" integer,
	"reasoning_tokens" integer,
	"estimated_cost_usd" numeric(14, 6),
	"price_list_date" text,
	"rate_limit" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "the_plan"."ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_ai_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "the_plan"."ai_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_messages" ADD CONSTRAINT "ai_messages_connection_id_ai_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "the_plan"."ai_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."ai_usage_events" ADD CONSTRAINT "ai_usage_events_connection_id_ai_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "the_plan"."ai_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_connection_single_active" ON "the_plan"."ai_connections" USING btree ("is_active") WHERE "the_plan"."ai_connections"."is_active" and "the_plan"."ai_connections"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "ai_conversation_recent_idx" ON "the_plan"."ai_conversations" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_message_idempotency" ON "the_plan"."ai_messages" USING btree ("conversation_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_message_single_stream" ON "the_plan"."ai_messages" USING btree ("conversation_id") WHERE "the_plan"."ai_messages"."status" in ('pending','streaming');--> statement-breakpoint
CREATE INDEX "ai_message_conversation_idx" ON "the_plan"."ai_messages" USING btree ("conversation_id","seq");--> statement-breakpoint
CREATE INDEX "ai_usage_connection_idx" ON "the_plan"."ai_usage_events" USING btree ("connection_id","created_at");