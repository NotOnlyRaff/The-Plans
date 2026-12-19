import type { AgentConversationOutcomes, AgentPermissionKey, AgentPermissionNeed } from "@the-plan/contracts/agent";
import type { Pool } from "pg";
import type { AiEnvironment } from "../runtime.js";
import { effectivePermissions } from "./permissions.js";
import { missingPermissions, toolByName, toolCapability } from "./tools.js";

interface Row { run_id: string; message_id: string | null; connection_id: string | null; connection_label: string | null; tool: string; error_code: string | null; args: unknown }

/**
 * Sprint 09.4 · permessi mancanti incontrati dalle risposte di una conversazione, letti dall'audit esistente
 * (`ai_tool_invocations` rifiutate, collegate al messaggio da `ai_agent_runs.message_id`): nessuna migrazione.
 * I permessi mancanti di uno strumento si ricalcolano con quelli effettivi di adesso: se nel frattempo sono stati concessi,
 * il riquadro lo dice (`resolved`). Una revoca durante la risposta conserva i permessi revocati registrati in quel momento.
 */
export async function conversationOutcomes(pool: Pool, environment: AiEnvironment, conversationId: string): Promise<AgentConversationOutcomes> {
  const { rows } = await pool.query<Row>(`
    select i.run_id, r.message_id, r.connection_id, c.label as connection_label, i.tool, i.error_code, i.args
      from the_plan.ai_tool_invocations i
      join the_plan.ai_agent_runs r on r.id = i.run_id
      left join the_plan.ai_connections c on c.id = r.connection_id
     where r.conversation_id = $1 and r.environment = $2 and i.status = 'denied' and i.error_code in ('permission_denied', 'permission_revoked')
     order by r.started_at, i.seq
     limit 200`, [conversationId, environment]);
  const permissions = new Map<string, Set<AgentPermissionKey>>();
  const granted = async (connectionId: string | null) => {
    const key = connectionId ?? "*";
    if (!permissions.has(key)) permissions.set(key, await effectivePermissions(pool, environment, connectionId));
    return permissions.get(key)!;
  };
  const needs: AgentPermissionNeed[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const current = await granted(row.connection_id);
    const base = { runId: row.run_id, messageId: row.message_id, tool: row.tool, connectionId: row.connection_id, connectionLabel: row.connection_label };
    if (row.error_code === "permission_revoked") {
      const stored = (row.args as { missing?: unknown } | null)?.missing;
      const missing = Array.isArray(stored) ? stored.filter((key): key is AgentPermissionKey => typeof key === "string") : [];
      needs.push({ ...base, capability: "continuare la risposta con i dati revocati", missing, revoked: true, resolved: missing.every((key) => current.has(key)) });
      continue;
    }
    const definition = toolByName(row.tool);
    if (!definition) continue;
    // Uno stesso strumento rifiutato più volte nella stessa risposta è un solo riquadro.
    const id = `${row.run_id}:${row.tool}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const now = missingPermissions(definition, current);
    // Senza i permessi di allora non si sa cosa mancava: si mostra ciò che manca adesso; se ora c'è tutto, il permesso
    // caratteristico dello strumento (la proposta, o la lettura per uno strumento di consultazione).
    const own = definition.permissions.filter((permission) => !permission.startsWith("read."));
    needs.push({ ...base, capability: toolCapability(row.tool), missing: now.length ? now : own.length ? own : definition.permissions, resolved: now.length === 0 });
  }
  return { conversationId, needs };
}
