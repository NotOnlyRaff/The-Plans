import type {
  AiConnection, AiConnectionStatus, AiConversation, AiConversationSummary, AiLimits, AiMessage, AiMode, AiModeBinding,
  AiPersona, AiPriceList, AiProviderId, AiReasoningEffort, AiSettings,
} from "@the-plan/contracts";
import type { Pool, PoolClient } from "pg";
import { dbTransaction } from "../db/database.js";
import { AiError } from "./errors.js";
import { defaultPersona } from "./persona.js";
import type { ConnectionRecord } from "./providers/types.js";

type Db = Pick<Pool | PoolClient, "query">;

export const aiModes: AiMode[] = ["rapida", "bilanciata", "approfondita"];

/* ---------- connessioni ---------- */

interface ConnectionRow {
  id: string; provider: AiProviderId; label: string; account_email: string | null; account_subject: string | null;
  status: AiConnectionStatus; status_detail: string | null; scopes: string[]; plan_usage_authorized: boolean; is_active: boolean;
  key_hint: string | null; has_admin_key: boolean; modes: Partial<Record<AiMode, AiModeBinding>>; created_at: Date; updated_at: Date;
  last_used_at: Date | null;
}

const connectionColumns = "id,provider,label,account_email,account_subject,status,status_detail,scopes,plan_usage_authorized,is_active,key_hint,has_admin_key,modes,created_at,updated_at,last_used_at";

export function normalizeModes(raw: Partial<Record<AiMode, AiModeBinding>> | null | undefined): Record<AiMode, AiModeBinding> {
  return Object.fromEntries(aiModes.map((mode) => [mode, { model: raw?.[mode]?.model ?? null, reasoningEffort: raw?.[mode]?.reasoningEffort ?? null }])) as Record<AiMode, AiModeBinding>;
}

function toConnection(row: ConnectionRow): AiConnection {
  return {
    id: row.id, provider: row.provider, label: row.label, accountEmail: row.account_email, status: row.status,
    statusDetail: row.status_detail, scopes: row.scopes, planUsageAuthorized: row.plan_usage_authorized, active: row.is_active,
    keyHint: row.key_hint, hasAdminKey: row.has_admin_key, modes: normalizeModes(row.modes),
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), lastUsedAt: row.last_used_at?.toISOString() ?? null,
  };
}

export function toRecord(row: AiConnection & { accountSubject?: string | null }): ConnectionRecord {
  return { id: row.id, provider: row.provider, label: row.label, status: row.status, planUsageAuthorized: row.planUsageAuthorized, accountSubject: row.accountSubject ?? null };
}

export async function listConnections(db: Db, providers?: AiProviderId[]) {
  const { rows } = await db.query<ConnectionRow>(
    `select ${connectionColumns} from the_plan.ai_connections where removed_at is null ${providers ? "and provider = any($1)" : ""} order by created_at`,
    providers ? [providers] : [],
  );
  return rows.map(toConnection);
}

export async function getConnection(db: Db, id: string) {
  const { rows } = await db.query<ConnectionRow>(`select ${connectionColumns} from the_plan.ai_connections where id = $1 and removed_at is null`, [id]);
  if (!rows[0]) throw new AiError("connection_not_found", "Connessione AI non trovata.", { httpStatus: 404 });
  return { ...toConnection(rows[0]), accountSubject: rows[0].account_subject };
}

export async function insertConnection(db: Db, values: { provider: AiProviderId; label: string; status: AiConnectionStatus; keyHint?: string | null }) {
  const { rows } = await db.query<ConnectionRow>(
    `insert into the_plan.ai_connections(provider,label,status,key_hint) values ($1,$2,$3,$4) returning ${connectionColumns}`,
    [values.provider, values.label, values.status, values.keyHint ?? null],
  );
  return toConnection(rows[0]!);
}

export async function updateConnection(db: Db, id: string, patch: {
  label?: string; status?: AiConnectionStatus; statusDetail?: string | null; accountEmail?: string | null; accountSubject?: string | null;
  scopes?: string[]; planUsageAuthorized?: boolean; keyHint?: string | null; hasAdminKey?: boolean; modes?: Record<AiMode, AiModeBinding>; lastUsedAt?: Date;
}) {
  const map: [keyof typeof patch, string][] = [
    ["label", "label"], ["status", "status"], ["statusDetail", "status_detail"], ["accountEmail", "account_email"], ["accountSubject", "account_subject"],
    ["scopes", "scopes"], ["planUsageAuthorized", "plan_usage_authorized"], ["keyHint", "key_hint"], ["hasAdminKey", "has_admin_key"], ["modes", "modes"], ["lastUsedAt", "last_used_at"],
  ];
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of map) {
    if (patch[key] === undefined) continue;
    values.push(key === "modes" ? JSON.stringify(patch[key]) : patch[key]);
    sets.push(`${column} = $${values.length}`);
  }
  if (!sets.length) return;
  values.push(id);
  await db.query(`update the_plan.ai_connections set ${sets.join(", ")}, updated_at = now() where id = $${values.length} and removed_at is null`, values);
}

export async function setStatus(db: Db, id: string, status: AiConnectionStatus, detail: string | null = null) {
  await updateConnection(db, id, { status, statusDetail: detail });
}

/** Una sola connessione attiva: nessuna rotazione automatica fra account. */
export function activateConnection(pool: Pool, id: string) {
  return dbTransaction(pool, async (client) => {
    await getConnection(client, id);
    await client.query("update the_plan.ai_connections set is_active = false, updated_at = now() where is_active");
    await client.query("update the_plan.ai_connections set is_active = true, updated_at = now() where id = $1", [id]);
  });
}

export async function removeConnection(db: Db, id: string) {
  await db.query("update the_plan.ai_connections set removed_at = now(), is_active = false, status = 'not_connected', updated_at = now() where id = $1 and removed_at is null", [id]);
}

/* ---------- impostazioni e persona ---------- */

export const emptyLimits: AiLimits = {
  warnRequestsPerDay: null, maxRequestsPerDay: null, warnTokensPerMonth: null, maxTokensPerMonth: null, warnEstimatedCostPerMonth: null, maxEstimatedCostPerMonth: null,
};

const defaultPriceList: AiPriceList = { updatedOn: null, currency: "USD", models: {} };

export async function readSetting<T>(db: Db, key: string, fallback: T): Promise<T> {
  const { rows } = await db.query<{ value: T }>("select value from the_plan.ai_settings where key = $1", [key]);
  return rows[0]?.value ?? fallback;
}

export async function writeSetting(db: Db, key: string, value: unknown) {
  await db.query(
    "insert into the_plan.ai_settings(key,value,updated_at) values ($1,$2,now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
    [key, JSON.stringify(value)],
  );
}

export async function readSettings(db: Db): Promise<AiSettings> {
  return {
    openaiApiEnabled: await readSetting(db, "openai_api_enabled", false),
    priceList: await readSetting(db, "price_list", defaultPriceList),
    limits: await readSetting<Record<string, AiLimits>>(db, "limits", {}),
  };
}

export async function readPersona(db: Db): Promise<AiPersona> {
  const { rows } = await db.query<{ name: string; instructions: string; updated_at: Date }>("select name,instructions,updated_at from the_plan.ai_personas where id = $1", [defaultPersona.id]);
  if (!rows[0]) return { name: defaultPersona.name, instructions: defaultPersona.instructions, updatedAt: null, isDefault: true };
  return { name: rows[0].name, instructions: rows[0].instructions, updatedAt: rows[0].updated_at.toISOString(), isDefault: false };
}

export async function writePersona(db: Db, instructions: string | null) {
  if (instructions === null) {
    await db.query("delete from the_plan.ai_personas where id = $1", [defaultPersona.id]);
    return;
  }
  await db.query(
    `insert into the_plan.ai_personas(id,name,instructions) values ($1,$2,$3)
     on conflict (id) do update set instructions = excluded.instructions, version = the_plan.ai_personas.version + 1, updated_at = now()`,
    [defaultPersona.id, defaultPersona.name, instructions],
  );
}

/* ---------- conversazioni e messaggi ---------- */

interface MessageRow {
  id: string; conversation_id: string; role: "user" | "assistant"; content: string; status: AiMessage["status"]; connection_id: string | null;
  connection_label: string | null; provider: AiProviderId | null; model: string | null; mode: AiMode | null; error_code: string | null;
  error_message: string | null; created_at: Date; completed_at: Date | null; reasoning_effort?: AiReasoningEffort | null;
}

export const messageColumns = "id,conversation_id,role,content,status,connection_id,connection_label,provider,model,mode,reasoning_effort,error_code,error_message,created_at,completed_at";

export function toMessage(row: MessageRow): AiMessage {
  return {
    id: row.id, conversationId: row.conversation_id, role: row.role, content: row.content, status: row.status, connectionId: row.connection_id,
    connectionLabel: row.connection_label, provider: row.provider, model: row.model, mode: row.mode, reasoningEffort: row.reasoning_effort ?? null, errorCode: row.error_code,
    errorMessage: row.error_message, createdAt: row.created_at.toISOString(), completedAt: row.completed_at?.toISOString() ?? null,
  };
}

export const defaultTitle = "Nuova conversazione";

export async function listConversations(db: Db): Promise<AiConversationSummary[]> {
  const { rows } = await db.query<{ id: string; title: string; created_at: Date; updated_at: Date; message_count: number; connection_id: string | null; generating: boolean }>(
    `select c.id,c.title,c.created_at,c.updated_at,
            (select m.connection_id from the_plan.ai_messages m where m.conversation_id=c.id and m.role='assistant' order by seq limit 1) as connection_id,
            (select count(*)::int from the_plan.ai_messages m where m.conversation_id = c.id) as message_count,
            exists(select 1 from the_plan.ai_messages m where m.conversation_id = c.id and m.status in ('pending','streaming')) as generating
     from the_plan.ai_conversations c where c.deleted_at is null order by c.updated_at desc limit 200`,
  );
  return rows.map((row) => ({ id: row.id, title: row.title, createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(), connectionId: row.connection_id, messageCount: row.message_count, generating: row.generating }));
}

export async function createConversation(db: Db, title = defaultTitle) {
  const { rows } = await db.query<{ id: string }>("insert into the_plan.ai_conversations(title) values ($1) returning id", [title]);
  return getConversation(db, rows[0]!.id);
}

/**
 * Conversazione con i suoi messaggi. Sprint 08 · con `limit` restituisce solo gli ultimi messaggi (prima di `before`, se dato)
 * e `hasEarlier`: la vista carica la cronologia progressivamente. Il contesto inviato al modello non dipende da questa pagina.
 */
export async function getConversation(db: Db, id: string, page: { limit?: number; before?: string } = {}): Promise<AiConversation> {
  const { rows } = await db.query<{ id: string; title: string; created_at: Date; updated_at: Date; message_count: number; generating: boolean; connection_id: string | null }>(
    `select c.id,c.title,c.created_at,c.updated_at,
            (select count(*)::int from the_plan.ai_messages m where m.conversation_id = c.id) as message_count,
            exists(select 1 from the_plan.ai_messages m where m.conversation_id = c.id and m.status in ('pending','streaming')) as generating,
            (select m.connection_id from the_plan.ai_messages m where m.conversation_id = c.id and m.role = 'assistant' order by seq limit 1) as connection_id
     from the_plan.ai_conversations c where c.id = $1 and c.deleted_at is null`, [id],
  );
  if (!rows[0]) throw new AiError("conversation_not_found", "Conversazione non trovata.", { httpStatus: 404 });
  const head = { id: rows[0].id, title: rows[0].title, createdAt: rows[0].created_at.toISOString(), updatedAt: rows[0].updated_at.toISOString(), connectionId: rows[0].connection_id };
  if (page.limit === undefined) {
    const messages = await db.query<MessageRow>(`select ${messageColumns} from the_plan.ai_messages where conversation_id = $1 order by seq`, [id]);
    const list = messages.rows.map(toMessage);
    return { ...head, messageCount: list.length, generating: list.some((message) => message.status === "pending" || message.status === "streaming"), messages: list };
  }
  const limit = Math.max(1, Math.min(200, Math.trunc(page.limit)));
  const messages = await db.query<MessageRow & { seq: number }>(
    `select ${messageColumns},seq from the_plan.ai_messages where conversation_id = $1
       and ($2::uuid is null or seq < (select seq from the_plan.ai_messages where id = $2 and conversation_id = $1))
     order by seq desc limit $3`, [id, page.before ?? null, limit + 1],
  );
  const hasEarlier = messages.rows.length > limit;
  const list = messages.rows.slice(0, limit).reverse().map(toMessage);
  return { ...head, messageCount: rows[0].message_count, generating: rows[0].generating, hasEarlier, messages: list };
}

export async function renameConversation(db: Db, id: string, title: string) {
  const { rowCount } = await db.query("update the_plan.ai_conversations set title = $2, updated_at = now() where id = $1 and deleted_at is null", [id, title]);
  if (!rowCount) throw new AiError("conversation_not_found", "Conversazione non trovata.", { httpStatus: 404 });
}

/** Eliminazione controllata: logica (deleted_at), rifiutata durante una generazione. I messaggi restano in PostgreSQL. */
export async function deleteConversation(db: Db, id: string) {
  const busy = await db.query("select 1 from the_plan.ai_messages where conversation_id = $1 and status in ('pending','streaming')", [id]);
  if (busy.rowCount) throw new AiError("conversation_busy", "Generazione in corso: annullala prima di eliminare la conversazione.", { httpStatus: 409 });
  const { rowCount } = await db.query("update the_plan.ai_conversations set deleted_at = now() where id = $1 and deleted_at is null", [id]);
  if (!rowCount) throw new AiError("conversation_not_found", "Conversazione non trovata.", { httpStatus: 404 });
}

export async function readMessage(db: Db, id: string) {
  const { rows } = await db.query<MessageRow>(`select ${messageColumns} from the_plan.ai_messages where id = $1`, [id]);
  return rows[0] ? toMessage(rows[0]) : null;
}

/** Cronologia inviata al modello: solo messaggi completati della conversazione (ordine stabile). */
export async function historyFor(db: Db, conversationId: string, upToUserMessage: string) {
  const { rows } = await db.query<{ role: "user" | "assistant"; content: string }>(
    `select role,content from the_plan.ai_messages
     where conversation_id = $1 and (status = 'completed' or id = $2) and content <> ''
       and seq <= (select seq from the_plan.ai_messages where id = $2)
     order by seq`,
    [conversationId, upToUserMessage],
  );
  return rows;
}

export async function updateMessage(db: Db, id: string, patch: { content?: string; status?: AiMessage["status"]; errorCode?: string | null; errorMessage?: string | null; completed?: boolean }) {
  await db.query(
    `update the_plan.ai_messages set content = coalesce($2, content), status = coalesce($3, status),
       error_code = case when $4::boolean then $5 else error_code end, error_message = case when $4::boolean then $6 else error_message end,
       completed_at = case when $7::boolean then now() else completed_at end
     where id = $1`,
    [id, patch.content ?? null, patch.status ?? null, patch.errorCode !== undefined || patch.errorMessage !== undefined, patch.errorCode ?? null, patch.errorMessage ?? null, patch.completed ?? false],
  );
}

/** Messaggi rimasti in corso da un processo precedente (riavvio dell'API): chiusi come interrotti. */
export async function closeInterrupted(db: Db, startedBefore: Date, active: Set<string>) {
  const { rows } = await db.query<{ id: string; content: string }>(
    "select id, content from the_plan.ai_messages where status in ('pending','streaming') and created_at < $1", [startedBefore],
  );
  for (const row of rows) {
    if (active.has(row.id)) continue;
    await updateMessage(db, row.id, { status: row.content ? "partial" : "failed", errorCode: "interrupted", errorMessage: "Generazione interrotta (riavvio dell'API).", completed: true });
  }
}
