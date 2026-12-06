ALTER TABLE "the_plan"."ai_agent_permissions" DROP CONSTRAINT "ai_agent_permission_key";--> statement-breakpoint
ALTER TABLE "the_plan"."ai_agent_permissions" ADD CONSTRAINT "ai_agent_permission_key" CHECK ("the_plan"."ai_agent_permissions"."permission" in ('read.missions','read.areas','read.calendar','read.history','read.imports','read.memory','read.conversations','share.missions','share.areas','share.calendar','share.history','share.imports','share.memory','share.conversations','propose.missions','propose.planning'));--> statement-breakpoint
-- Sprint 05.7 · prima del 05.7 una concessione read.* comportava anche l'invio al modello: si conserva lo stesso significato
-- aggiungendo la corrispondente share.* con lo stesso valore (nessuna concessione nuova, nessuna revoca implicita). Idempotente.
INSERT INTO "the_plan"."ai_agent_permissions" ("environment","permission","connection_scope","granted","updated_at")
SELECT "environment", 'share.' || substring("permission" from 6), "connection_scope", "granted", now()
FROM "the_plan"."ai_agent_permissions" WHERE "permission" like 'read.%' AND substring("permission" from 6) in ('missions','areas','calendar','history','imports')
ON CONFLICT ("environment","permission","connection_scope") DO NOTHING;
