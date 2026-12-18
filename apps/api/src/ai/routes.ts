import type { AiAbortRequest, AiLimits, AiMode, AiModeBinding, AiPriceList, AiRunTimings, AiSendRequest, AiStatusResponse, AiStreamEvent } from "@the-plan/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { classifyDatabaseError } from "../db/errors.js";
import type { AgentStreamEvent } from "@the-plan/contracts/agent";
import { registerAgencyRoutes } from "./agency/routes.js";
import { registerBridgeRoutes } from "./bridge/store.js";
import { registerProactiveRoutes } from "./proactive/routes.js";
import { createContextComposer } from "../context/index.js";
import { registerMemoryRoutes } from "../memory/routes.js";
import { AiError, redact } from "./errors.js";
import { abortConversation, modelsFor, prepareSend } from "./gateway.js";
import { effortsFor, reasoningValues } from "./models.js";
import type { ApiSecret } from "./providers/openaiApi.js";
import { createAiRuntime, providerInfo, type AiRuntime, type AiRuntimeOptions } from "./runtime.js";
import {
  activateConnection, aiModes, closeInterrupted, createConversation, deleteConversation, emptyLimits, getConnection, getConversation,
  insertConnection, listConnections, listConversations, normalizeModes, readPersona, readSettings, removeConnection, renameConversation,
  updateConnection, writePersona, writeSetting,
} from "./store.js";
import { monthStartDate, usageReport } from "./usage.js";
import { VaultUnavailable } from "./vault.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
type IdParams = { Params: { id: string } };

function parseId(id: string) {
  if (!uuid.test(id)) throw new AiError("invalid_id", "Identificatore non valido.", { httpStatus: 400 });
  return id.toLowerCase();
}

function parseLabel(value: unknown, fallback: string) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" || value.trim().length < 1 || value.trim().length > 80) throw new AiError("invalid_label", "Etichetta non valida (1–80 caratteri).", { httpStatus: 400 });
  return value.trim();
}

function parseApiKey(value: unknown, admin = false) {
  if (typeof value !== "string") throw new AiError("invalid_key", "Chiave non valida.", { httpStatus: 400 });
  const key = value.trim();
  const ok = admin ? /^sk-admin-[A-Za-z0-9_-]{16,}$/u.test(key) : /^sk-[A-Za-z0-9_-]{20,}$/u.test(key) && !key.startsWith("sk-admin-");
  if (!ok) throw new AiError("invalid_key", admin ? "Admin key non valida (deve iniziare con sk-admin-)." : "Chiave di progetto non valida (deve iniziare con sk-).", { httpStatus: 400 });
  return key;
}

const nullableNumber = (value: unknown) => value === null || value === undefined || value === "" ? null : typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : NaN;

function parseLimits(raw: unknown): AiLimits {
  if (!raw || typeof raw !== "object") throw new AiError("invalid_limits", "Soglie non valide.", { httpStatus: 400 });
  const limits = { ...emptyLimits };
  for (const key of Object.keys(emptyLimits) as (keyof AiLimits)[]) {
    const value = nullableNumber((raw as Record<string, unknown>)[key]);
    if (Number.isNaN(value)) throw new AiError("invalid_limits", "Le soglie devono essere numeri positivi o vuote.", { httpStatus: 400 });
    limits[key] = value;
  }
  return limits;
}

function parsePriceList(raw: unknown): AiPriceList {
  const value = raw as Partial<AiPriceList> | null;
  if (!value || typeof value !== "object" || typeof value.models !== "object" || value.models === null) throw new AiError("invalid_prices", "Listino non valido.", { httpStatus: 400 });
  if (value.updatedOn !== null && (typeof value.updatedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value.updatedOn))) throw new AiError("invalid_prices", "Data del listino non valida (AAAA-MM-GG).", { httpStatus: 400 });
  const models: AiPriceList["models"] = {};
  for (const [model, price] of Object.entries(value.models)) {
    if (!/^[A-Za-z0-9._:-]{1,100}$/u.test(model)) throw new AiError("invalid_prices", "Nome modello non valido nel listino.", { httpStatus: 400 });
    const input = nullableNumber(price?.input); const output = nullableNumber(price?.output); const cached = nullableNumber(price?.cachedInput);
    if (input === null || output === null || Number.isNaN(input) || Number.isNaN(output) || Number.isNaN(cached)) throw new AiError("invalid_prices", `Prezzi non validi per ${model}.`, { httpStatus: 400 });
    models[model] = cached === null ? { input, output } : { input, output, cachedInput: cached };
  }
  return { updatedOn: value.updatedOn ?? null, currency: "USD", models };
}

function failure(reply: FastifyReply, error: unknown) {
  if (error instanceof AiError) return reply.code(error.httpStatus === 499 ? 409 : error.httpStatus).send({ ...error.options.details, code: error.code, message: error.message });
  if (error instanceof VaultUnavailable) return reply.code(503).send({ code: "vault_unavailable", message: error.message });
  const classified = classifyDatabaseError(error);
  if (classified.pgCode === "42P01") return reply.code(503).send({ code: "migration_missing", message: "Tabelle AI assenti: applica la migrazione 0009." });
  if (classified.kind === "validation") return reply.code(400).send({ code: "invalid", message: "Verifica i valori inseriti." });
  if (classified.httpStatus === 503) {
    reply.log.warn({ pgCode: classified.pgCode, kind: classified.kind }, "Servizio AI: PostgreSQL non pronto");
    return reply.code(503).send({ code: classified.apiCode, message: classified.userMessage });
  }
  reply.log.error({ pgCode: classified.pgCode, detail: redact(error instanceof Error ? error.message : "") }, "Operazione AI non riuscita");
  return reply.code(503).send({ code: "ai_unavailable", message: "Servizio AI locale non disponibile. Verifica PostgreSQL e le migrazioni." });
}

async function respond(reply: FastifyReply, action: () => Promise<unknown>, status = 200) {
  try {
    const result = await action();
    return result === undefined ? reply.code(204).send() : reply.code(status).send(result);
  } catch (error) { return failure(reply, error); }
}

/** Sprint 05.1 · rotte dell'AI Gateway. API su 127.0.0.1: il browser non riceve mai token o chiavi. */
export function registerAiRoutes(app: FastifyInstance, pool: Pool, runtimeOrOptions?: AiRuntime | AiRuntimeOptions): AiRuntime {
  // Sprint 05.7 · composition root unico: il Context Engine (Mind) è montato qui una sola volta, salvo runtime già pronto (test).
  const runtime = runtimeOrOptions && "providers" in runtimeOrOptions ? runtimeOrOptions
    : createAiRuntime(pool, { ...runtimeOrOptions, context: runtimeOrOptions?.context ?? createContextComposer(pool) });
  app.addHook("onClose", async () => runtime.close());
  // Sprint 05.7 · la protezione delle rotte locali è centralizzata in createApp e copre tutte le rotte (non solo /ai/*).
  let swept = false;
  const sweep = async () => {
    if (swept) return;
    swept = true;
    const active = new Set([...runtime.streams.values()].map((stream) => stream.messageId));
    await closeInterrupted(pool, runtime.startedAt, active).catch(() => { swept = false; });
  };
  const visibleProviders = () => [...runtime.providers.keys()];
  const connectionsOf = async () => listConnections(pool, visibleProviders());
  const requireAuth = () => {
    if (!runtime.auth) throw new AiError("auth_disabled", "Sign in with ChatGPT non è disponibile nel Demo Universe.", { httpStatus: 409 });
    return runtime.auth;
  };
  const visibleConnection = async (id: string) => {
    const connection = await getConnection(pool, parseId(id));
    if (!runtime.providers.has(connection.provider)) throw new AiError("connection_not_found", "Connessione AI non trovata.", { httpStatus: 404 });
    return connection;
  };

  app.get("/ai/status", (_request, reply) => respond(reply, async (): Promise<AiStatusResponse> => {
    await runtime.ready;
    await sweep();
    const connections = await connectionsOf();
    return {
      environment: runtime.environment,
      providers: await providerInfo(pool, runtime),
      activeConnectionId: connections.find((connection) => connection.active)?.id ?? null,
      connections,
      generating: [...runtime.streams.keys()],
    };
  }));

  /* ---------- connessioni ---------- */

  app.post<{ Body: { label?: string } }>("/ai/connections/chatgpt/login", (request, reply) => respond(reply, async () =>
    requireAuth().startLogin({ label: parseLabel(request.body?.label, "Account ChatGPT") }), 201));

  app.post<IdParams>("/ai/connections/:id/reauth", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    runtime.modelCache.delete(connection.id);
    return requireAuth().startLogin({ connectionId: connection.id });
  }, 201));

  app.get<IdParams>("/ai/auth/attempts/:id", (request, reply) => respond(reply, async () => {
    const auth = requireAuth();
    return auth.describe(auth.getAttempt(parseId(request.params.id)));
  }));

  /** Redirect locale verso il consenso OpenAI: l'URL completo non compare mai in una risposta JSON. */
  app.get<IdParams>("/ai/auth/attempts/:id/start", async (request, reply) => {
    try {
      const url = requireAuth().authorizeUrl(parseId(request.params.id));
      return reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer").redirect(url, 302);
    } catch (error) { return failure(reply, error); }
  });

  app.post<IdParams>("/ai/auth/attempts/:id/cancel", (request, reply) => respond(reply, async () => requireAuth().cancel(parseId(request.params.id))));

  app.post<{ Body: { provider?: string; label?: string; apiKey?: string } }>("/ai/connections", (request, reply) => respond(reply, async () => {
    const provider = request.body?.provider;
    if (provider === "mock") {
      if (!runtime.providers.has("mock")) throw new AiError("provider_unavailable", "Il simulatore esiste solo nei test e nella demo.", { httpStatus: 409 });
      return insertConnection(pool, { provider: "mock", label: parseLabel(request.body?.label, "Simulatore di test"), status: "connected" });
    }
    if (provider === "openai-api") {
      if (!runtime.api) throw new AiError("provider_unavailable", "Modalità API non disponibile in questo ambiente.", { httpStatus: 409 });
      const settings = await readSettings(pool);
      if (!settings.openaiApiEnabled) throw new AiError("api_disabled", "Abilita prima esplicitamente la modalità OpenAI API (consumo a pagamento).", { httpStatus: 403 });
      const apiKey = parseApiKey(request.body?.apiKey);
      const connection = await insertConnection(pool, { provider: "openai-api", label: parseLabel(request.body?.label, "OpenAI API"), status: "connected", keyHint: apiKey.slice(-4) });
      try {
        await runtime.vault.write(connection.id, { kind: "openai-api", apiKey, adminKey: null } satisfies ApiSecret);
      } catch (error) {
        await removeConnection(pool, connection.id);
        throw error;
      }
      return connection;
    }
    throw new AiError("invalid_provider", "Per ChatGPT usa «Collega ChatGPT»; per l'API indica provider openai-api.", { httpStatus: 400 });
  }, 201));

  app.put<IdParams & { Body: { apiKey?: string } }>("/ai/connections/:id/api-key", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    if (connection.provider !== "openai-api") throw new AiError("wrong_provider", "Solo le connessioni OpenAI API usano una chiave.", { httpStatus: 400 });
    const apiKey = parseApiKey(request.body?.apiKey);
    const previous = await runtime.vault.read<ApiSecret>(connection.id);
    await runtime.vault.write(connection.id, { kind: "openai-api", apiKey, adminKey: previous?.adminKey ?? null } satisfies ApiSecret);
    await updateConnection(pool, connection.id, { keyHint: apiKey.slice(-4), status: "connected", statusDetail: null });
    runtime.modelCache.delete(connection.id);
    return getConnection(pool, connection.id).then(stripSubject);
  }));

  app.put<IdParams & { Body: { adminKey?: string | null } }>("/ai/connections/:id/admin-key", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    if (connection.provider !== "openai-api") throw new AiError("wrong_provider", "L'Admin key si associa solo a una connessione OpenAI API.", { httpStatus: 400 });
    const previous = await runtime.vault.read<ApiSecret>(connection.id);
    if (!previous) throw new AiError("credentials_missing", "Inserisci prima la chiave di progetto.", { httpStatus: 409 });
    const adminKey = request.body?.adminKey === null ? null : parseApiKey(request.body?.adminKey, true);
    await runtime.vault.write(connection.id, { ...previous, adminKey } satisfies ApiSecret);
    await updateConnection(pool, connection.id, { hasAdminKey: adminKey !== null });
    return getConnection(pool, connection.id).then(stripSubject);
  }));

  app.post<IdParams>("/ai/connections/:id/costs/refresh", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    if (connection.provider !== "openai-api" || !runtime.api) throw new AiError("wrong_provider", "Costi registrati disponibili solo per OpenAI API con Admin key.", { httpStatus: 400 });
    const amountUsd = await runtime.api.recordedCosts(connection.id, await monthStartDate(pool));
    const value = { amountUsd, checkedAt: new Date().toISOString() };
    await writeSetting(pool, `recorded_costs:${connection.id}`, value);
    return value;
  }));

  app.patch<IdParams & { Body: { label?: string; modes?: Partial<Record<AiMode, AiModeBinding>> } }>("/ai/connections/:id", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    const patch: Parameters<typeof updateConnection>[2] = {};
    if (request.body?.label !== undefined) patch.label = parseLabel(request.body.label, connection.label);
    if (request.body?.modes !== undefined) {
      const provider = runtime.providers.get(connection.provider)!;
      const merged = normalizeModes({ ...connection.modes, ...request.body.modes });
      // Sprint 08 · il livello si salva solo se la coppia connessione·modello lo supporta (catalogo in cache, se disponibile).
      const catalog = await modelsFor(pool, runtime, connection.id).then((list) => list.models, () => null);
      for (const mode of aiModes) {
        const binding = merged[mode];
        if (binding.model !== null && (typeof binding.model !== "string" || binding.model.length > 120)) throw new AiError("invalid_model", "Modello non valido.", { httpStatus: 400 });
        if (binding.reasoningEffort && !reasoningValues.includes(binding.reasoningEffort)) throw new AiError("invalid_reasoning", "Livello di ragionamento non valido.", { httpStatus: 400 });
        if (binding.reasoningEffort && !provider.capabilities.reasoningEfforts.includes(binding.reasoningEffort)) {
          throw new AiError("unsupported_parameter", "Livello di ragionamento non supportato da questa modalità.", { httpStatus: 400 });
        }
        const changed = request.body.modes[mode] !== undefined;
        if (changed && binding.reasoningEffort && catalog?.some((model) => model.id === binding.model) && !effortsFor(catalog, binding.model).includes(binding.reasoningEffort)) {
          throw new AiError("unsupported_parameter", `Il modello «${binding.model}» non supporta il livello di ragionamento «${binding.reasoningEffort}».`, { httpStatus: 400 });
        }
        // Cambiando modello, un livello non più supportato si azzera esplicitamente (la risposta mostra la nuova combinazione).
        if (changed && request.body.modes[mode]?.reasoningEffort === undefined && binding.reasoningEffort && catalog && !effortsFor(catalog, binding.model).includes(binding.reasoningEffort)) {
          merged[mode] = { ...binding, reasoningEffort: null };
        }
      }
      patch.modes = merged;
    }
    await updateConnection(pool, connection.id, patch);
    return getConnection(pool, connection.id).then(stripSubject);
  }));

  app.post<IdParams>("/ai/connections/:id/activate", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    await activateConnection(pool, connection.id);
    return getConnection(pool, connection.id).then(stripSubject);
  }));

  app.get<IdParams & { Querystring: { refresh?: string } }>("/ai/connections/:id/models", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    return modelsFor(pool, runtime, connection.id, request.query.refresh === "1");
  }));

  /** Scollega: revoca (ChatGPT), cancella i token; registrazione e host ID restano. */
  app.post<IdParams>("/ai/connections/:id/disconnect", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    runtime.modelCache.delete(connection.id);
    if (connection.provider === "openai-chatgpt-plan") return requireAuth().disconnect(connection.id);
    if (connection.provider === "openai-api") {
      await runtime.vault.remove(connection.id);
      await updateConnection(pool, connection.id, { status: "not_connected", keyHint: null, hasAdminKey: false });
    } else await updateConnection(pool, connection.id, { status: "not_connected" });
    return { revoked: true };
  }));

  /** Rimuove: scollega e cancella anche la registrazione; i messaggi conservano etichetta e modello usati. */
  app.delete<IdParams>("/ai/connections/:id", (request, reply) => respond(reply, async () => {
    const connection = await visibleConnection(request.params.id);
    let revoked = true;
    if (connection.provider === "openai-chatgpt-plan") revoked = (await requireAuth().disconnect(connection.id)).revoked;
    if (connection.provider !== "mock") await runtime.vault.remove(connection.id);
    runtime.modelCache.delete(connection.id);
    await removeConnection(pool, connection.id);
    return { revoked };
  }));

  /* ---------- impostazioni, persona, consumi ---------- */

  app.get("/ai/settings", (_request, reply) => respond(reply, () => readSettings(pool)));
  app.put<{ Body: { openaiApiEnabled?: boolean; priceList?: AiPriceList; limits?: Record<string, AiLimits> } }>("/ai/settings", (request, reply) => respond(reply, async () => {
    const body = request.body ?? {};
    if (body.openaiApiEnabled !== undefined) {
      if (typeof body.openaiApiEnabled !== "boolean") throw new AiError("invalid", "Valore non valido.", { httpStatus: 400 });
      await writeSetting(pool, "openai_api_enabled", body.openaiApiEnabled);
    }
    if (body.priceList !== undefined) await writeSetting(pool, "price_list", parsePriceList(body.priceList));
    if (body.limits !== undefined) {
      if (!body.limits || typeof body.limits !== "object") throw new AiError("invalid_limits", "Soglie non valide.", { httpStatus: 400 });
      const limits: Record<string, AiLimits> = {};
      for (const [id, value] of Object.entries(body.limits)) limits[parseId(id)] = parseLimits(value);
      await writeSetting(pool, "limits", limits);
    }
    return readSettings(pool);
  }));

  app.get("/ai/persona", (_request, reply) => respond(reply, () => readPersona(pool)));
  app.put<{ Body: { instructions?: string | null } }>("/ai/persona", (request, reply) => respond(reply, async () => {
    const instructions = request.body?.instructions;
    if (instructions !== null && (typeof instructions !== "string" || !instructions.trim() || instructions.length > 20_000)) {
      throw new AiError("invalid_persona", "Istruzioni della persona non valide (1–20.000 caratteri).", { httpStatus: 400 });
    }
    await writePersona(pool, instructions === null ? null : instructions.trim());
    return readPersona(pool);
  }));

  app.get("/ai/usage", (_request, reply) => respond(reply, () => usageReport(pool, visibleProviders())));

  /* ---------- conversazioni ---------- */

  app.get("/ai/conversations", (_request, reply) => respond(reply, async () => { await sweep(); return listConversations(pool); }));
  app.post<{ Body: { title?: string } }>("/ai/conversations", (request, reply) => respond(reply, () => createConversation(pool, parseTitle(request.body?.title)), 201));
  app.get<IdParams & { Querystring: { limit?: string; before?: string } }>("/ai/conversations/:id", (request, reply) => respond(reply, async () => {
    await sweep();
    const limit = request.query.limit === undefined ? undefined : Number(request.query.limit);
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 200)) throw new AiError("invalid_limit", "Limite non valido (1–200).", { httpStatus: 400 });
    return getConversation(pool, parseId(request.params.id), { limit, before: request.query.before ? parseId(request.query.before) : undefined });
  }));
  app.patch<IdParams & { Body: { title?: string } }>("/ai/conversations/:id", (request, reply) => respond(reply, async () => {
    const id = parseId(request.params.id);
    await renameConversation(pool, id, parseTitle(request.body?.title));
    return getConversation(pool, id);
  }));
  app.delete<IdParams>("/ai/conversations/:id", (request, reply) => respond(reply, async () => {
    const id = parseId(request.params.id);
    if (runtime.streams.has(id)) throw new AiError("conversation_busy", "Generazione in corso: annullala prima di eliminare.", { httpStatus: 409 });
    await deleteConversation(pool, id);
  }));
  app.post<IdParams & { Body: AiAbortRequest | undefined }>("/ai/conversations/:id/abort", (request, reply) => respond(reply, async () => {
    const body = request.body ?? {};
    const target: AiAbortRequest = {};
    if (body.messageId !== undefined) target.messageId = parseId(body.messageId);
    if (body.idempotencyKey !== undefined) {
      if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9_-]{8,100}$/u.test(body.idempotencyKey)) throw new AiError("invalid_key", "Chiave di idempotenza non valida.", { httpStatus: 400 });
      target.idempotencyKey = body.idempotencyKey;
    }
    return abortConversation(pool, runtime, parseId(request.params.id), target);
  }));

  /**
   * Invio con risposta SSE. Se il browser si chiude la generazione continua e viene salvata; «Interrompi» la ferma.
   * Sprint 08 · un client lento non accumula output illimitato: oltre `maxBufferedBytes` non scritti il canale verso quel client
   * si chiude e la generazione prosegue e viene salvata (il client riconcilia dalla cronologia). Un commento `: ping` ogni 15 s
   * tiene aperto il canale durante le attese lunghe del provider; i client lo ignorano.
   */
  app.post<IdParams & { Body: AiSendRequest }>("/ai/conversations/:id/messages", async (request, reply) => {
    const received = performance.now();
    const since = () => Math.round(performance.now() - received);
    let prepared;
    try {
      prepared = await prepareSend(pool, runtime, parseId(request.params.id), request.body);
    } catch (error) { return failure(reply, error); }
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    let open = true;
    raw.on("close", () => { open = false; });
    const detach = () => { if (open) { open = false; raw.destroy(); } };
    const write = (chunk: string) => {
      if (!open) return;
      if (raw.writableLength > maxBufferedBytes) { detach(); return; }
      raw.write(chunk);
    };
    const send = (event: AiStreamEvent | AgentStreamEvent) => write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    const ping = setInterval(() => write(": ping\n\n"), 15_000);
    ping.unref?.();
    try {
      send({ type: "accepted", userMessage: prepared.userMessage, assistantMessage: prepared.assistantMessage, ...(prepared.replayed ? { replayed: true } : {}) });
      const timings: AiRunTimings = { acceptedMs: since(), providerStartMs: null, firstDeltaMs: null, terminalMs: 0 };
      for await (const event of prepared.run()) {
        // Sprint 08.4 · misure interne: entrano nei tempi dell'esito, non sono un evento per il browser.
        if (event.type === "metrics") { timings.providerMs = event.providerMs; timings.previewMs = event.previewMs; timings.applyMs = event.applyMs; continue; }
        if (event.type === "activity" && event.kind === "generation" && event.status === "started" && timings.providerStartMs === null) timings.providerStartMs = since();
        if (event.type === "delta" && timings.firstDeltaMs === null) timings.firstDeltaMs = since();
        if ((event.type === "done" || event.type === "error") && !prepared.replayed) {
          send({ ...event, timings: { ...timings, terminalMs: since() } } as AiStreamEvent);
          continue;
        }
        send(event as AiStreamEvent | AgentStreamEvent);
      }
    } finally {
      clearInterval(ping);
      if (open) raw.end();
    }
  });

  registerAgencyRoutes(app, pool, runtime, respond);
  // Sprint 05.7 · Memory Center e ricerca conversazioni: stesso ambiente del runtime (personale, demo o test).
  app.addHook("onRequest", async (request) => { if (request.url === "/memory" || request.url.startsWith("/memory/") || request.url.startsWith("/memory?")) await runtime.ready; });
  registerMemoryRoutes(app, pool, () => runtime.environment);
  registerBridgeRoutes(app, pool, runtime, respond);
  registerProactiveRoutes(app, pool, runtime, respond);
  return runtime;
}

/** Sprint 08 · output non ancora consegnato a un client lento oltre il quale il canale si chiude (la generazione continua). */
const maxBufferedBytes = 1024 * 1024;

function parseTitle(value: unknown) {
  if (value === undefined || value === null || value === "") return "Nuova conversazione";
  if (typeof value !== "string" || !value.trim() || value.trim().length > 160) throw new AiError("invalid_title", "Titolo non valido (1–160 caratteri).", { httpStatus: 400 });
  return value.trim();
}

function stripSubject<T extends { accountSubject?: string | null }>(connection: T) {
  const { accountSubject: _subject, ...rest } = connection;
  void _subject;
  return rest;
}
