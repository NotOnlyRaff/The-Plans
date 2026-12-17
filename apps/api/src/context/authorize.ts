import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { ContextInput, ContextResult } from "../../../../packages/contracts/jarvis/context.js";

/** Fail closed when a selected source changes between retrieval and provider submission. */
export async function authorizeContextForEgress(pool: Pool, input: ContextInput, context: ContextResult, signal: AbortSignal) {
  if (signal.aborted) throw signal.reason;
  if (!input.allowConversation && context.sharedSources.some((source) => source.kind === "conversation_message")) throw new Error("Cronologia revocata.");
  if (!input.allowPersonalMemories && context.sharedSources.some((source) => source.kind === "personal_memory")) throw new Error("Memorie revocate.");
  for (const source of context.sharedSources) {
    if (source.environment !== input.environment) throw new Error("Fonte fuori ambiente.");
    if (source.kind === "personal_memory") {
      const { rows } = await pool.query<{ version: number; provenance?: string; source?: { kind: string; id: string; revision: string } | null }>(`select version,provenance,source from the_plan.personal_memories
        where id=$1 and environment=$2 and status='confirmed' and sensitivity='normal'
          and shared_connection_ids @> $3::jsonb
          and exists (select 1 from the_plan.ai_connections c where c.id=$4::uuid and c.removed_at is null)
          and (valid_from is null or valid_from<=now()) and (valid_until is null or valid_until>now())`,
      [source.id, input.environment, JSON.stringify([input.connectionId]), input.connectionId]);
      if (String(rows[0]?.version) !== source.revision) throw new Error("Autorizzazione o versione della memoria cambiata.");
      const memory = rows[0];
      if (memory?.provenance && memory.provenance !== "explicit") {
        const origin = memory.source;
        if (origin?.kind !== "conversation_message" || !origin.id || !origin.revision) throw new Error("Fonte della memoria non valida.");
        const { rows: messages } = await pool.query<{ seq: string; content: string }>(
          `select m.seq,m.content from the_plan.ai_messages m join the_plan.ai_conversations c on c.id=m.conversation_id
           where m.id=$1 and m.role='user' and m.status='completed' and c.deleted_at is null`, [origin.id]);
        const message = messages[0];
        const revision = message && createHash("sha256").update(String(message.seq)).update("\0").update(message.content).digest("hex");
        if (revision !== origin.revision) throw new Error("Fonte della memoria cambiata o rimossa.");
      }
    } else if (source.kind === "conversation_message") {
      const { rows } = await pool.query<{ seq: string; content: string }>(`select m.seq,m.content from the_plan.ai_messages m
        join the_plan.ai_conversations c on c.id=m.conversation_id
        where m.id=$1 and m.conversation_id=$2 and m.status='completed' and c.deleted_at is null`,
      [source.id, input.conversationId]);
      const current = rows[0] && createHash("sha256").update(String(rows[0].seq)).update("\0").update(rows[0].content).digest("hex");
      if (current !== source.revision) throw new Error("Messaggio cambiato o rimosso.");
    } else throw new Error("Tipo di fonte non autorizzato per il trasferimento.");
    if (signal.aborted) throw signal.reason;
  }
  return context;
}
