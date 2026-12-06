ALTER TABLE "the_plan"."personal_memories" DROP CONSTRAINT "memory_environment";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_env";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_runs" DROP CONSTRAINT "ai_agent_run_env";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_imports" DROP CONSTRAINT "ai_import_env";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_proposals" DROP CONSTRAINT "ai_proposal_env";--> statement-breakpoint
ALTER TABLE "the_plan"."personal_memories" ADD CONSTRAINT "memory_environment" CHECK ("the_plan"."personal_memories"."environment" in ('personal','demo','test','live'));--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_env" CHECK ("the_plan"."ai_agent_permissions"."environment" in ('personal','demo','test','live'));--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_runs" ADD CONSTRAINT "ai_agent_run_env" CHECK ("the_plan"."ai_agent_runs"."environment" in ('personal','demo','test','live'));--> statement-breakpoint
ALTER TABLE "the_plan"."ai_imports" ADD CONSTRAINT "ai_import_env" CHECK ("the_plan"."ai_imports"."environment" in ('personal','demo','test','live'));--> statement-breakpoint
ALTER TABLE "the_plan"."ai_proposals" ADD CONSTRAINT "ai_proposal_env" CHECK ("the_plan"."ai_proposals"."environment" in ('personal','demo','test','live'));