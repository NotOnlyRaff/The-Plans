import type { AiConnection, AiMessage, AiMode, AiModel, AiSendRequest } from "@the-plan/contracts";
import type { Pool } from "pg";
import { safeRelease, safeRollback } from "../db/errors.js";
import { AiError } from "./errors.js";
import { runAgent, type AgentEvent } from "./agency/agent.js";
import { readStrategicOptions } from "./agency/strategic.js";
import type { AiRuntime } from "./runtime.js";
import {
  aiModes, defaultTitle, getConnection, getConversation, listConnections, readSettings, setStatus, toMessage, toRecord,
} from "./store.js";
import { assertWithinLimits, recordUsage } from "./usage.js";

const keyPattern = /^[A-Za-z0-9_-]{8,100}$/u;
const maxContent = 20_000;

export type GatewayEvent = AgentEvent;

/** Stati che impediscono l'invio: nessun tentativo verso OpenAI e nessun ripiego su un'altra modalità. */
function assertSendable(connection: AiConnection) {
  switch (connection.status) {
    case "not_connected": throw new AiError("not_connected", "Connessione non collegata.", { httpStatus: 409 });
    case "authenticating": throw new AiError("authenticating", "Autenticazione in corso: completa l'accesso nel browser.", { httpStatus: 409 });
    case "credentials_expired": throw new AiError("credentials_expired", "Credenziali scadute: riconnetti l'account.", { httpStatus: 409 });
    case "plan_not_authorized": throw new AiError("plan_not_authorized", "Utilizzo del piano non autorizzato: riconnetti concedendo l'uso del piano ChatGPT.", { httpStatus: 409 });
    default: return;
  }
}

/** Durata massima della cache dell'elenco modelli per connessione (6 ore). */
export const modelCacheTtlMs = 6 * 60 * 60 * 1000;

export async function modelsFor(pool: Pool, runtime: AiRuntime, connectionId: string, refresh = false) {
  const connection = await getConnection(pool, connectionId);
  const provider = runtime.providers.get(connection.provider);
  if (!provider) throw new AiError("provider_unavailable", "Provider non disponibile in questo ambiente.", { httpStatus: 409 });
  // Sprint 05.3 · cache limitata per connessione: scade dopo modelCacheTtlMs e non vale se account, chiave o stato sono cambiati.
  const identity = `${connection.accountEmail ?? ""}|${connection.keyHint ?? ""}|${connection.planUsageAuthorized}`;
  const cached = runtime.modelCache.get(connectionId);
  const fresh = cached && cached.identity === identity && Date.now() - Date.parse(cached.fetchedAt) < modelCacheTtlMs && ["connected", "limit_reached"].includes(connection.status);
  if (cached && fresh && !refresh) return { connectionId, models: cached.models, fetchedAt: cached.fetchedAt, cached: true };
  runtime.modelCache.delete(connectionId);
  try {
    const models: AiModel[] = await provider.listModels(toRecord(connection));
    const entry = { models, fetchedAt: new Date().toISOString(), identity };
    runtime.modelCache.set(connectionId, entry);
    // Chiamata di metadati: registrata separatamente dall'inferenza, non conta nelle soglie delle richieste.
    await recordUsage(pool, { connectionId, connectionLabel: connection.label, provider: connection.provider, model: null, conversationId: null, messageId: null, outcome: "models", usage: null, rateLimit: null, priceList: null, callKind: "metadata" }).catch(() => undefined);
    if (["unavailable", "error"].includes(connection.status)) await setStatus(pool, connectionId, "connected");
    return { connectionId, models, fetchedAt: entry.fetchedAt, cached: false };
  } catch (error) {
    if (error instanceof AiError && error.options.connectionStatus) await setStatus(pool, connectionId, error.options.connectionStatus, error.message);
    throw error;
  }
}

export interface PreparedSend {
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  run: () => AsyncGenerator<GatewayEvent>;
}

/** Valida, registra messaggio utente + risposta in attesa (idempotenza) e prepara lo stream. */
export async function prepareSend(pool: Pool, runtime: AiRuntime, conversationId: string, body: AiSendRequest): Promise<PreparedSend> {
  await runtime.ready;
  if (!body || typeof body.content !== "string" || !body.content.trim()) throw new AiError("invalid_content", "Scrivi un messaggio.", { httpStatus: 400 });
  if (body.content.length > maxContent) throw new AiError("invalid_content", "Messaggio troppo lungo (massimo 20.000 caratteri).", { httpStatus: 400 });
  if (typeof body.idempotencyKey !== "string" || !keyPattern.test(body.idempotencyKey)) throw new AiError("invalid_key", "Chiave di idempotenza non valida.", { httpStatus: 400 });
  // Sprint 06.5 · strategic mode and perspectives of the same JARVIS (validated before anything is stored).
  const strategic = readStrategicOptions(body.strategic);
  const mode: AiMode = body.mode ?? "bilanciata";
  if (!aiModes.includes(mode)) throw new AiError("invalid_mode", "Modalità non valida.", { httpStatus: 400 });
  const conversation = await getConversation(pool, conversationId);

  // Ripetizione dello stesso invio (rete instabile, doppio clic): nessun duplicato.
  const existing = await pool.query<{ id: string }>("select id from the_plan.ai_messages where conversation_id = $1 and idempotency_key = $2", [conversationId, body.idempotencyKey]);
  if (existing.rows[0]) throw new AiError("duplicate", "Messaggio già inviato.", { httpStatus: 409 });

  let connectionId = body.connectionId;
  if (!connectionId) {
    const active = (await listConnections(pool, [...runtime.providers.keys()])).find((connection) => connection.active);
    if (!active) throw new AiError("no_connection", "Nessuna connessione AI attiva: collega un account o selezionane uno.", { httpStatus: 409 });
    connectionId = active.id;
  }
  const connection = await getConnection(pool, connectionId);
  const provider = runtime.providers.get(connection.provider);
  if (!provider) throw new AiError("provider_unavailable", "Questa connessione non è utilizzabile in questo ambiente.", { httpStatus: 409 });
  const settings = await readSettings(pool);
  if (connection.provider === "openai-api" && !settings.openaiApiEnabled) {
    throw new AiError("api_disabled", "Modalità OpenAI API disattivata: abilitala esplicitamente nelle impostazioni.", { httpStatus: 403 });
  }
  assertSendable(connection);
  const binding = connection.modes[mode];
  if (!binding.model) throw new AiError("model_not_selected", `Scegli un modello per la modalità ${mode}.`, { httpStatus: 409 });
  if (body.model !== undefined && body.model !== binding.model) {
    throw new AiError("model_changed", "Modello cambiato. Controlla la selezione prima di inviare.", { httpStatus: 409 });
  }
  const effort = binding.reasoningEffort ?? null;
  if (effort && !provider.capabilities.reasoningEfforts.includes(effort)) throw new AiError("unsupported_parameter", "Livello di ragionamento non supportato da questa modalità.", { httpStatus: 400 });
  const { models } = await modelsFor(pool, runtime, connection.id);
  if (!models.some((model) => model.id === binding.model)) {
    throw new AiError("model_unavailable", `Il modello «${binding.model}» non è disponibile per questa connessione. Aggiorna l'elenco e scegline un altro.`, { httpStatus: 409 });
  }
  await assertWithinLimits(pool, connection);
  if (runtime.streams.has(conversationId)) throw new AiError("busy", "Generazione già in corso in questa conversazione.", { httpStatus: 409 });

  const client = await pool.connect();
  let userRow, assistantRow;
  let failure: unknown;
  try {
    await client.query("begin");
    // Serialize the first two sends as well. Never hand a prior connection's conversation to a different account.
    await client.query("select id from the_plan.ai_conversations where id=$1 for update", [conversationId]);
    const foreign = await client.query("select 1 from the_plan.ai_messages where conversation_id=$1 and role='assistant' and connection_id is distinct from $2 limit 1", [conversationId, connection.id]);
    if (foreign.rowCount) throw new AiError("connection_mismatch", "Questa chat usa un’altra connessione. Apri una nuova conversazione.", { httpStatus: 409 });
    const columns = "id,conversation_id,role,content,status,connection_id,connection_label,provider,model,mode,error_code,error_message,created_at,completed_at";
    userRow = (await client.query(
      `insert into the_plan.ai_messages(conversation_id,role,content,status,idempotency_key,completed_at) values ($1,'user',$2,'completed',$3,now()) returning ${columns}`,
      [conversationId, body.content, body.idempotencyKey],
    )).rows[0];
    assistantRow = (await client.query(
      `insert into the_plan.ai_messages(conversation_id,role,status,connection_id,connection_label,provider,model,mode,reply_to) values ($1,'assistant','pending',$2,$3,$4,$5,$6,$7) returning ${columns}`,
      [conversationId, connection.id, connection.label, connection.provider, binding.model, mode, userRow.id],
    )).rows[0];
    const title = conversation.title === defaultTitle ? body.content.trim().replace(/\s+/gu, " ").slice(0, 60) : conversation.title;
    await client.query("update the_plan.ai_conversations set title = $2, updated_at = now() where id = $1", [conversationId, title]);
    await client.query("commit");
  } catch (error) {
    failure = error;
    await safeRollback(client);
    const code = error && typeof error === "object" && "code" in error ? error.code : "";
    const constraint = error && typeof error === "object" && "constraint" in error ? error.constraint : "";
    if (code === "23505" && constraint === "ai_message_idempotency") throw new AiError("duplicate", "Messaggio già inviato.", { httpStatus: 409 });
    if (code === "23505") throw new AiError("busy", "Generazione già in corso in questa conversazione.", { httpStatus: 409 });
    throw error;
  } finally { safeRelease(client, failure); }

  const userMessage = toMessage(userRow);
  const assistantMessage = toMessage(assistantRow);
  const controller = new AbortController();
  runtime.streams.set(conversationId, { controller, messageId: assistantMessage.id });

  // Sprint 05.3 · l'Agent Runtime sostituisce lo stream diretto: stessa persistenza del messaggio, contesto dal Context Engine
  // (o fallback del contratto), strumenti autorizzati e proposte. Lo stream resta registrato finché l'esecuzione non termina.
  async function* run(): AsyncGenerator<GatewayEvent> {
    try {
      yield* runAgent({ pool, runtime, connection, provider: provider!, model: binding.model!, effort, settings, conversationId, userMessage, assistantMessage, controller, strategic });
    } finally {
      runtime.streams.delete(conversationId);
    }
  }

  return { userMessage, assistantMessage, run };
}

export function abortConversation(runtime: AiRuntime, conversationId: string) {
  const stream = runtime.streams.get(conversationId);
  if (!stream) return false;
  stream.controller.abort();
  return true;
}
