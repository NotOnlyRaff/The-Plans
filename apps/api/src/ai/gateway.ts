import type { AiConnection, AiMessage, AiMode, AiModel, AiSendRequest } from "@the-plan/contracts";
import type { Pool } from "pg";
import { AiError } from "./errors.js";
import { isAbort, type TokenUsage } from "./responses.js";
import type { AiRuntime } from "./runtime.js";
import {
  aiModes, defaultTitle, getConnection, getConversation, historyFor, listConnections, readMessage, readPersona, readSettings, setStatus,
  toMessage, toRecord, updateConnection, updateMessage,
} from "./store.js";
import { assertWithinLimits, recordUsage } from "./usage.js";

const keyPattern = /^[A-Za-z0-9_-]{8,100}$/u;
const maxContent = 20_000;

export type GatewayEvent =
  | { type: "delta"; text: string }
  | { type: "done"; message: AiMessage }
  | { type: "error"; message: AiMessage | null; code: string; text: string };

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

export async function modelsFor(pool: Pool, runtime: AiRuntime, connectionId: string, refresh = false) {
  const connection = await getConnection(pool, connectionId);
  const provider = runtime.providers.get(connection.provider);
  if (!provider) throw new AiError("provider_unavailable", "Provider non disponibile in questo ambiente.", { httpStatus: 409 });
  const cached = runtime.modelCache.get(connectionId);
  if (cached && !refresh) return { connectionId, ...cached };
  try {
    const models: AiModel[] = await provider.listModels(toRecord(connection));
    const entry = { models, fetchedAt: new Date().toISOString() };
    runtime.modelCache.set(connectionId, entry);
    if (["unavailable", "error"].includes(connection.status)) await setStatus(pool, connectionId, "connected");
    return { connectionId, ...entry };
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
  try {
    await client.query("begin");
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
    await client.query("rollback");
    const code = error && typeof error === "object" && "code" in error ? error.code : "";
    const constraint = error && typeof error === "object" && "constraint" in error ? error.constraint : "";
    if (code === "23505" && constraint === "ai_message_idempotency") throw new AiError("duplicate", "Messaggio già inviato.", { httpStatus: 409 });
    if (code === "23505") throw new AiError("busy", "Generazione già in corso in questa conversazione.", { httpStatus: 409 });
    throw error;
  } finally { client.release(); }

  const userMessage = toMessage(userRow);
  const assistantMessage = toMessage(assistantRow);
  const controller = new AbortController();
  runtime.streams.set(conversationId, { controller, messageId: assistantMessage.id });

  async function* run(): AsyncGenerator<GatewayEvent> {
    let content = "";
    let usage: TokenUsage | null = null;
    let rateLimit: Record<string, string> | null = null;
    let lastFlush = Date.now();
    try {
      const persona = await readPersona(pool);
      const input = await historyFor(pool, conversationId, userMessage.id);
      await updateMessage(pool, assistantMessage.id, { status: "streaming" });
      for await (const event of provider!.stream({ connection: toRecord(connection), model: binding.model!, instructions: persona.instructions, input, reasoningEffort: effort }, controller.signal)) {
        if (event.type === "delta") {
          content += event.text;
          yield { type: "delta", text: event.text };
          if (Date.now() - lastFlush > 750) { lastFlush = Date.now(); await updateMessage(pool, assistantMessage.id, { content }); }
        } else {
          usage = event.usage;
          rateLimit = event.rateLimit;
        }
      }
      await updateMessage(pool, assistantMessage.id, { content, status: "completed", completed: true });
      await updateConnection(pool, connection.id, { lastUsedAt: new Date(), ...(connection.status !== "connected" ? { status: "connected" as const, statusDetail: null } : {}) });
      await recordUsage(pool, { connectionId: connection.id, connectionLabel: connection.label, provider: connection.provider, model: binding.model, conversationId, messageId: assistantMessage.id, outcome: "completed", usage, rateLimit, priceList: settings.priceList });
      yield { type: "done", message: (await readMessage(pool, assistantMessage.id))! };
    } catch (error) {
      const cancelled = isAbort(error) || controller.signal.aborted;
      const aiError = error instanceof AiError ? error : null;
      const code = cancelled ? "cancelled" : aiError?.code ?? "internal_error";
      const text = cancelled ? "Generazione annullata." : aiError?.message ?? "Errore interno durante la generazione.";
      // Risposta parziale conservata: mai presentata come completa.
      const status = cancelled ? "cancelled" : content ? "partial" : "failed";
      await updateMessage(pool, assistantMessage.id, { content, status, errorCode: code, errorMessage: text, completed: true }).catch(() => undefined);
      if (!cancelled && aiError?.options.connectionStatus) await setStatus(pool, connection.id, aiError.options.connectionStatus, aiError.message).catch(() => undefined);
      await recordUsage(pool, { connectionId: connection.id, connectionLabel: connection.label, provider: connection.provider, model: binding.model, conversationId, messageId: assistantMessage.id, outcome: code, usage, rateLimit, priceList: settings.priceList }).catch(() => undefined);
      yield { type: "error", message: await readMessage(pool, assistantMessage.id).catch(() => null), code, text };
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
