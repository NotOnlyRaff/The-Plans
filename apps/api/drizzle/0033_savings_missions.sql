ALTER TABLE "the_plan"."economic_positions" ADD COLUMN "task_id" uuid;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_positions" ADD COLUMN "opening_cents" bigint;--> statement-breakpoint
ALTER TABLE "the_plan"."economic_positions" ADD CONSTRAINT "economic_positions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "the_plan"."tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "economic_position_task" ON "the_plan"."economic_positions" USING btree ("task_id");--> statement-breakpoint
ALTER TABLE "the_plan"."economic_positions" ADD CONSTRAINT "economic_position_task_scope" CHECK ("the_plan"."economic_positions"."task_id" is null or "the_plan"."economic_positions"."kind" = 'savings');--> statement-breakpoint
ALTER TABLE "the_plan"."economic_positions" ADD CONSTRAINT "economic_position_ledger" CHECK ("the_plan"."economic_positions"."opening_cents" is null or ("the_plan"."economic_positions"."kind" = 'savings' and "the_plan"."economic_positions"."cents" is not null and "the_plan"."economic_positions"."opening_cents" between 0 and 100000000000));--> statement-breakpoint
CREATE TABLE "the_plan"."savings_contributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"cents" bigint NOT NULL,
	"day" date NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"source_entry_id" uuid,
	"state" text DEFAULT 'active' NOT NULL,
	"replaces_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	CONSTRAINT "savings_contribution_kind" CHECK ("the_plan"."savings_contributions"."kind" in ('deposit','withdrawal')),
	CONSTRAINT "savings_contribution_amount" CHECK ("the_plan"."savings_contributions"."cents" between 1 and 100000000000),
	CONSTRAINT "savings_contribution_state" CHECK ("the_plan"."savings_contributions"."state" in ('active','corrected','reversed') and ("the_plan"."savings_contributions"."state" = 'active') = ("the_plan"."savings_contributions"."voided_at" is null)),
	CONSTRAINT "savings_contribution_source" CHECK ("the_plan"."savings_contributions"."source_entry_id" is null or "the_plan"."savings_contributions"."kind" = 'deposit'),
	CONSTRAINT "savings_contribution_note" CHECK (length("the_plan"."savings_contributions"."note") <= 500),
	CONSTRAINT "savings_contribution_not_self" CHECK ("the_plan"."savings_contributions"."replaces_id" is distinct from "the_plan"."savings_contributions"."id")
);
--> statement-breakpoint
ALTER TABLE "the_plan"."savings_contributions" ADD CONSTRAINT "savings_contributions_position_id_economic_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "the_plan"."economic_positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."savings_contributions" ADD CONSTRAINT "savings_contributions_source_entry_id_economic_entries_id_fk" FOREIGN KEY ("source_entry_id") REFERENCES "the_plan"."economic_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "the_plan"."savings_contributions" ADD CONSTRAINT "savings_contributions_replaces_id_savings_contributions_id_fk" FOREIGN KEY ("replaces_id") REFERENCES "the_plan"."savings_contributions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "savings_contribution_position" ON "the_plan"."savings_contributions" USING btree ("position_id","day","created_at");--> statement-breakpoint
CREATE INDEX "savings_contribution_source_entry" ON "the_plan"."savings_contributions" USING btree ("source_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "savings_contribution_replaces" ON "the_plan"."savings_contributions" USING btree ("replaces_id");--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning','read.strategy','read.economy','share.strategy','share.economy','propose.strategy','propose.economy','read.body','share.body','read.health','share.health','propose.body','read.academy','share.academy','propose.academy','read.briefcase','share.briefcase','propose.briefcase','read.break','share.break','propose.break','read.cypher','share.cypher','propose.cypher','read.mind','share.mind','propose.mind'));--> statement-breakpoint
CREATE FUNCTION the_plan.check_savings_ledger() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target uuid;
  pos the_plan.economic_positions%ROWTYPE;
  net bigint;
BEGIN
  IF TG_TABLE_NAME = 'savings_contributions' THEN target := NEW.position_id; ELSE target := NEW.id; END IF;
  SELECT * INTO pos FROM the_plan.economic_positions WHERE id = target;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT coalesce(sum(CASE WHEN kind = 'deposit' THEN cents ELSE -cents END), 0) INTO net
    FROM the_plan.savings_contributions WHERE position_id = target AND state = 'active';
  IF pos.opening_cents IS NULL THEN
    IF EXISTS (SELECT 1 FROM the_plan.savings_contributions WHERE position_id = target) THEN
      RAISE EXCEPTION 'Savings contributions require a ledger position' USING ERRCODE = '23514';
    END IF;
  ELSIF pos.cents IS DISTINCT FROM pos.opening_cents + net THEN
    RAISE EXCEPTION 'Savings balance differs from its ledger' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER savings_ledger_contribution AFTER INSERT OR UPDATE ON the_plan.savings_contributions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION the_plan.check_savings_ledger();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER savings_ledger_position AFTER INSERT OR UPDATE ON the_plan.economic_positions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION the_plan.check_savings_ledger();--> statement-breakpoint
CREATE FUNCTION the_plan.check_savings_source() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  entry_id uuid;
  movement the_plan.economic_entries%ROWTYPE;
  bound bigint;
BEGIN
  IF TG_TABLE_NAME = 'savings_contributions' THEN entry_id := NEW.source_entry_id; ELSE entry_id := NEW.id; END IF;
  IF entry_id IS NULL THEN RETURN NULL; END IF;
  SELECT coalesce(sum(cents), 0) INTO bound FROM the_plan.savings_contributions WHERE source_entry_id = entry_id AND state = 'active';
  IF bound = 0 THEN RETURN NULL; END IF;
  SELECT * INTO movement FROM the_plan.economic_entries WHERE id = entry_id;
  IF NOT FOUND OR movement.kind <> 'income' OR movement.state <> 'actual' OR bound > movement.cents THEN
    RAISE EXCEPTION 'Savings allocation exceeds its income entry' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER savings_source_contribution AFTER INSERT OR UPDATE ON the_plan.savings_contributions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION the_plan.check_savings_source();--> statement-breakpoint
CREATE CONSTRAINT TRIGGER savings_source_entry AFTER UPDATE ON the_plan.economic_entries
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION the_plan.check_savings_source();--> statement-breakpoint
CREATE FUNCTION the_plan.release_savings_mission() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.status = 'CANCELLED' AND OLD.status IS DISTINCT FROM 'CANCELLED') OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL) THEN
    UPDATE the_plan.economic_positions SET task_id = NULL WHERE task_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER savings_mission_release AFTER UPDATE OF status, deleted_at ON the_plan.tasks
FOR EACH ROW EXECUTE FUNCTION the_plan.release_savings_mission();
