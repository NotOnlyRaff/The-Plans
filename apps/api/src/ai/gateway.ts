import type { AiAbortRequest, AiAbortResult, AiConnection, AiMessage, AiMode, AiModel, AiReasoningEffort, AiSelection, AiSendRequest } from "@the-plan/contracts";
import type { Pool } from "pg";
import { safeRelease, safeRollback } from "../db/errors.js";
import { AiError } from "./errors.js";
import { describeModel, effortsFor, reasoningValues } from "./models.js";
import { runAgent, type AgentEvent } from "./agency/agent.js";
import { readStrategicOptions } from "./agency/strategic.js";
import { decideChatConfirmation, parseShownDrafts, runChatConfirmation } from "./agency/chatConfirm.js";
import type { AiRuntime } from "./runtime.js";
import {
  aiModes, defaultTitle, getConnection, listConnections, messageColumns, readMessage, readSettings, setStatus, toMessage, toRecord,
} from "./store.js";
import { assertWithinLimits, recordUsage } from "./usage.js";

const keyPattern = /^[A-Za-z0-9_-]{8,100}$/u;
const maxContent = 20_000;

/** Sprint 08 · `in_progress`: ripresa di un invio la cui generazione prosegue (stato persistito, nessun secondo stream). */
export type GatewayEvent = AgentEvent | { type: "in_progress"; message: AiMessage };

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
    // Sprint 08 · capacità per modello (livelli di ragionamento, fascia, profilo suggerito) decise qui per ogni provider.
    const models: AiModel[] = (await provider.listModels(toRecord(connection))).map((model) => describeModel(connection.provider, model));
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
  /** Sprint 08 · ripresa di un invio già accettato con la stessa chiave: nessuno stream nuovo, solo lo stato persistito. */
  replayed: boolean;
  run: () => AsyncGenerator<GatewayEvent>;
}

/** Sprint 08 · stati terminali di una risposta. */
export const terminalStatuses = new Set<AiMessage["status"]>(["completed", "partial", "failed", "cancelled"]);

function selectionOf(connection: AiConnection, mode: AiMode): AiSelection {
  const binding = connection.modes[mode];
  return { connectionId: connection.id, label: connection.label, provider: connection.provider, mode, model: binding.model ?? null, reasoningEffort: binding.reasoningEffort ?? null };
}

/**
 * Sprint 08 · identità dell'invio: la stessa chiave nella stessa conversazione è la stessa intenzione. Con lo stesso contenuto
 * restituisce la coppia già registrata (anche se nel frattempo connessione o modello sono cambiati: l'invio era già fissato);
 * con un contenuto diverso è un conflitto. Null se la chiave non è mai stata accettata.
 */
async function existingSend(pool: Pool, conversationId: string, body: AiSendRequest) {
  const { rows } = await pool.query<Parameters<typeof toMessage>[0]>(
    `select ${messageColumns} from the_plan.ai_messages where conversation_id = $1 and idempotency_key = $2`, [conversationId, body.idempotencyKey]);
  const user = rows[0];
  if (!user) return null;
  if (user.content !== body.content) {
    throw new AiError("idempotency_conflict", "Questa chiave di invio appartiene a un altro messaggio: nessuna scrittura. Invia di nuovo come nuovo messaggio.", { httpStatus: 409 });
  }
  const reply = await pool.query<Parameters<typeof toMessage>[0]>(`select ${messageColumns} from the_plan.ai_messages where reply_to = $1 order by seq limit 1`, [user.id]);
  if (!reply.rows[0]) return null;
  return { userMessage: toMessage(user), assistantMessage: toMessage(reply.rows[0]) };
}

function replay(found: { userMessage: AiMessage; assistantMessage: AiMessage }, pool: Pool): PreparedSend {
  async function* run(): AsyncGenerator<GatewayEvent> {
    const message = (await readMessage(pool, found.assistantMessage.id)) ?? found.assistantMessage;
    if (message.status === "completed") yield { type: "done", message };
    else if (terminalStatuses.has(message.status)) yield { type: "error", message, code: message.errorCode ?? "failed", text: message.errorMessage ?? "Risposta non completata." };
    else yield { type: "in_progress", message };
  }
  return { ...found, replayed: true, run };
}

/** Valida, registra messaggio utente + risposta in attesa (idempotenza) e prepara lo stream. */
export async function prepareSend(pool: Pool, runtime: AiRuntime, conversationId: string, body: AiSendRequest): Promise<PreparedSend> {
  await runtime.ready;
  if (!body || typeof body.content !== "string" || !body.content.trim()) throw new AiError("invalid_content", "Scrivi un messaggio.", { httpStatus: 400 });
  if (body.content.length > maxContent) throw new AiError("invalid_content", "Messaggio troppo lungo (massimo 20.000 caratteri).", { httpStatus: 400 });
  if (typeof body.idempotencyKey !== "string" || !keyPattern.test(body.idempotencyKey)) throw new AiError("invalid_key", "Chiave di idempotenza non valida.", { httpStatus: 400 });
  // Sprint 06.5 · strategic mode and perspectives of the same JARVIS (validated before anything is stored).
  const strategic = readStrategicOptions(body.strategic);
  // Sprint 08.4 · bozze che la chat mostrava all'invio: validate prima di registrare qualsiasi cosa.
  const shownDrafts = parseShownDrafts(body.shownDrafts);
  const mode: AiMode = body.mode ?? "bilanciata";
  if (!aiModes.includes(mode)) throw new AiError("invalid_mode", "Modalità non valida.", { httpStatus: 400 });
  if (body.reasoningEffort !== undefined && body.reasoningEffort !== null && !reasoningValues.includes(body.reasoningEffort)) {
    throw new AiError("invalid_reasoning", "Livello di ragionamento non valido.", { httpStatus: 400 });
  }
  // Lettura leggera: il percorso di invio non carica la cronologia completa.
  const conversation = (await pool.query<{ title: string }>("select title from the_plan.ai_conversations where id = $1 and deleted_at is null", [conversationId])).rows[0];
  if (!conversation) throw new AiError("conversation_not_found", "Conversazione non trovata.", { httpStatus: 404 });

  // Ripetizione dello stesso invio (rete instabile, doppio clic, risposta `accepted` perduta): ripresa, nessun duplicato.
  const found = await existingSend(pool, conversationId, body);
  if (found) return replay(found, pool);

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
  if (!binding.model) throw new AiError("model_not_selected", `Scegli un modello per la modalità ${mode}.`, { httpStatus: 409, details: { current: selectionOf(connection, mode) } });
  // Sprint 08 · la selezione mostrata all'utente (modello e livello) deve coincidere con quella del server al momento dell'invio.
  const effort: AiReasoningEffort | null = binding.reasoningEffort ?? null;
  if ((body.model !== undefined && body.model !== binding.model) || (body.reasoningEffort !== undefined && (body.reasoningEffort ?? null) !== effort)) {
    throw new AiError("model_changed", `La selezione è cambiata: ora risponderebbe «${connection.label}» con ${binding.model}${effort ? ` (ragionamento ${effort})` : ""}. Conferma prima di inviare.`, { httpStatus: 409, details: { current: selectionOf(connection, mode) } });
  }
  if (effort && !provider.capabilities.reasoningEfforts.includes(effort)) throw new AiError("unsupported_parameter", "Livello di ragionamento non supportato da questa modalità.", { httpStatus: 400 });
  const { models } = await modelsFor(pool, runtime, connection.id);
  if (!models.some((model) => model.id === binding.model)) {
    throw new AiError("model_unavailable", `Il modello «${binding.model}» non è disponibile per questa connessione. Aggiorna l'elenco e scegline un altro.`, { httpStatus: 409, details: { current: selectionOf(connection, mode) } });
  }
  if (effort && !effortsFor(models, binding.model).includes(effort)) {
    throw new AiError("unsupported_parameter", `Il modello «${binding.model}» non supporta il livello di ragionamento «${effort}» con questa connessione. Scegli un altro livello.`, { httpStatus: 409, details: { current: selectionOf(connection, mode) } });
  }
  await assertWithinLimits(pool, connection);
  if (runtime.streams.has(conversationId)) {
    // Doppio invio concorrente con la stessa chiave: se il primo è già partito durante le verifiche, questo ne riprende lo
    // stato (stesso esito) invece di risultare «occupato».
    const raced = await existingSend(pool, conversationId, body);
    if (raced) return replay(raced, pool);
    throw new AiError("busy", "Generazione già in corso in questa conversazione.", { httpStatus: 409 });
  }
  // Sprint 08.4 · «crea le missioni» riferito a una bozza mostrata: lo applica THE PLAN, senza rigenerare il piano col modello.
  const confirmation = await decideChatConfirmation(pool, runtime.environment, conversationId, body.content, shownDrafts);

  const client = await pool.connect();
  let userRow, assistantRow;
  let failure: unknown;
  try {
    await client.query("begin");
    // Serialize the first two sends as well. Never hand a prior connection's conversation to a different account.
    await client.query("select id from the_plan.ai_conversations where id=$1 for update", [conversationId]);
    const foreign = await client.query("select 1 from the_plan.ai_messages where conversation_id=$1 and role='assistant' and connection_id is distinct from $2 limit 1", [conversationId, connection.id]);
    if (foreign.rowCount) throw new AiError("connection_mismatch", "Questa chat usa un’altra connessione. Apri una nuova conversazione.", { httpStatus: 409 });
    const columns = messageColumns;
    userRow = (await client.query(
      `insert into the_plan.ai_messages(conversation_id,role,content,status,idempotency_key,completed_at) values ($1,'user',$2,'completed',$3,now()) returning ${columns}`,
      [conversationId, body.content, body.idempotencyKey],
    )).rows[0];
    assistantRow = (await client.query(
      `insert into the_plan.ai_messages(conversation_id,role,status,connection_id,connection_label,provider,model,mode,reasoning_effort,reply_to) values ($1,'assistant','pending',$2,$3,$4,$5,$6,$7,$8) returning ${columns}`,
      // Una conferma applicata da THE PLAN non è una risposta del modello: nessun modello attribuito.
      [conversationId, connection.id, connection.label, connection.provider, confirmation ? null : binding.model, mode, confirmation ? null : effort, userRow.id],
    )).rows[0];
    const title = conversation.title === defaultTitle ? body.content.trim().replace(/\s+/gu, " ").slice(0, 60) : conversation.title;
    await client.query("update the_plan.ai_conversations set title = $2, updated_at = now() where id = $1", [conversationId, title]);
    await client.query("commit");
  } catch (error) {
    failure = error;
    await safeRollback(client);
    const code = error && typeof error === "object" && "code" in error ? error.code : "";
    const constraint = error && typeof error === "object" && "constraint" in error ? error.constraint : "";
    if (code === "23505" && constraint === "ai_message_idempotency") {
      // Doppio invio concorrente con la stessa chiave: il primo ha vinto, il secondo ne riprende lo stato.
      const raced = await existingSend(pool, conversationId, body);
      if (raced) return replay(raced, pool);
      throw new AiError("duplicate", "Messaggio già inviato.", { httpStatus: 409 });
    }
    if (code === "23505") throw new AiError("busy", "Generazione già in corso in questa conversazione.", { httpStatus: 409 });
    throw error;
  } finally { safeRelease(client, failure); }

  const userMessage = toMessage(userRow);
  const assistantMessage = toMessage(assistantRow);
  const controller = new AbortController();
  runtime.streams.set(conversationId, { controller, messageId: assistantMessage.id, idempotencyKey: body.idempotencyKey });

  // Sprint 05.3 · l'Agent Runtime sostituisce lo stream diretto: stessa persistenza del messaggio, contesto dal Context Engine
  // (o fallback del contratto), strumenti autorizzati e proposte. Lo stream resta registrato finché l'esecuzione non termina.
  async function* run(): AsyncGenerator<GatewayEvent> {
    try {
      if (confirmation) yield* runChatConfirmation({ pool, runtime, connection, conversationId, userMessage, assistantMessage, decision: confirmation });
      else yield* runAgent({ pool, runtime, connection, provider: provider!, model: binding.model!, effort, settings, conversationId, userMessage, assistantMessage, controller, strategic });
    } finally {
      runtime.streams.delete(conversationId);
    }
  }

  return { userMessage, assistantMessage, replayed: false, run };
}

/**
 * Sprint 08 · Interrompi mirato: con `messageId` o `idempotencyKey` si ferma solo quell'esecuzione; una richiesta tardiva
 * per una risposta già conclusa non tocca la generazione successiva della stessa conversazione.
 * Senza identificatori resta il comportamento storico (la generazione in corso nella conversazione).
 */
export async function abortConversation(pool: Pool, runtime: AiRuntime, conversationId: string, target: AiAbortRequest = {}): Promise<AiAbortResult> {
  const stream = runtime.streams.get(conversationId);
  const targeted = Boolean(target.messageId || target.idempotencyKey);
  const matches = stream && (!targeted || (target.messageId ? stream.messageId === target.messageId : stream.idempotencyKey === target.idempotencyKey));
  if (stream && matches) {
    stream.controller.abort();
    return { aborted: true, state: "stopping" };
  }
  if (!targeted) return { aborted: false, state: "not_running" };
  const { rows } = await pool.query<{ status: AiMessage["status"] }>(target.messageId
    ? "select status from the_plan.ai_messages where id = $1 and conversation_id = $2 and role = 'assistant'"
    : "select a.status from the_plan.ai_messages u join the_plan.ai_messages a on a.reply_to = u.id where u.conversation_id = $2 and u.idempotency_key = $1",
  [target.messageId ?? target.idempotencyKey, conversationId]);
  return { aborted: false, state: rows[0] && terminalStatuses.has(rows[0].status) ? "already_finished" : "not_running" };
}
