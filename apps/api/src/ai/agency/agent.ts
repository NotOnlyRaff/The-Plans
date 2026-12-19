import type { AgentLimits, AgentRun, AgentRunStatus, AgentSettings, AgentStreamEvent } from "@the-plan/contracts/agent";
import type { ProposalSourceRef } from "@the-plan/contracts/proposals";
import type { AiConnection, AiMessage, AiReasoningEffort, AiSettings } from "@the-plan/contracts";
import type { Pool, PoolClient } from "pg";
import { AiError } from "../errors.js";
import type { AiProvider, ChatTurn } from "../providers/types.js";
import { isAbort, type TokenUsage } from "../responses.js";
import type { AiRuntime } from "../runtime.js";
import { getConnection, readMessage, readPersona, readSetting, setStatus, toRecord, updateConnection, updateMessage } from "../store.js";
import { assertWithinLimits, estimateCost, recordUsage } from "../usage.js";
import { readSettings } from "../store.js";
import { fallbackContext } from "./context.js";
import { canShare, effectivePermissions, localOwner } from "./permissions.js";
import type { AgentDataCategory, AgentPermissionKey, StrategicRunOptions } from "@the-plan/contracts/agent";
import { strategicInstructions, toolsForMode } from "./strategic.js";
import { ActionStreamFilter, agentInstructions, toolResultsTurn } from "./protocol.js";
import { availableTools, invokeTool, missingPermissions, toolByName, toolCapability, unavailableTools, type ToolResult } from "./tools.js";
import { conversationMissionDrafts, conversationWorldDrafts } from "./proposals.js";

type Db = Pick<Pool | PoolClient, "query">;

export const defaultAgentLimits: AgentLimits = {
  maxGenerativeCalls: 3, maxToolCalls: 8, maxSteps: 3, maxDurationMs: 120_000, maxResultChars: 16_000, maxRunEstimatedCostUsd: null,
};

export async function readAgentSettings(db: Db): Promise<AgentSettings> {
  const stored = await readSetting<Partial<AgentSettings>>(db, "agent_settings", {});
  return { limits: { ...defaultAgentLimits, ...stored.limits }, proactiveOnOpen: stored.proactiveOnOpen === true };
}

const bounds: Record<keyof Omit<AgentLimits, "maxRunEstimatedCostUsd">, [number, number]> = {
  maxGenerativeCalls: [1, 6], maxToolCalls: [0, 20], maxSteps: [1, 4], maxDurationMs: [10_000, 600_000], maxResultChars: [1_000, 40_000],
};

export function parseAgentSettings(body: unknown, current: AgentSettings): AgentSettings {
  const value = body as { limits?: Record<string, unknown>; proactiveOnOpen?: unknown } | null;
  if (!value || typeof value !== "object") throw new AiError("invalid_settings", "Impostazioni non valide.", { httpStatus: 400 });
  const limits = { ...current.limits };
  for (const [key, raw] of Object.entries(value.limits ?? {})) {
    if (key === "maxRunEstimatedCostUsd") {
      if (raw !== null && (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 100)) throw new AiError("invalid_settings", "Budget per esecuzione: numero fra 0 e 100 USD o vuoto.", { httpStatus: 400 });
      limits.maxRunEstimatedCostUsd = raw as number | null;
      continue;
    }
    const range = bounds[key as keyof typeof bounds];
    if (!range) throw new AiError("invalid_settings", `Limite sconosciuto: ${key.slice(0, 40)}.`, { httpStatus: 400 });
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < range[0] || raw > range[1]) throw new AiError("invalid_settings", `${key}: intero fra ${range[0]} e ${range[1]}.`, { httpStatus: 400 });
    limits[key as keyof typeof bounds] = raw;
  }
  if (value.proactiveOnOpen !== undefined && typeof value.proactiveOnOpen !== "boolean") throw new AiError("invalid_settings", "proactiveOnOpen deve essere true o false.", { httpStatus: 400 });
  return { limits, proactiveOnOpen: value.proactiveOnOpen === undefined ? current.proactiveOnOpen : value.proactiveOnOpen };
}

interface RunRow {
  id: string; conversation_id: string | null; message_id: string | null; connection_id: string | null; provider: AgentRun["provider"]; model: string | null;
  status: AgentRunStatus; stop_reason: string | null; generative_calls: number; tool_calls: number; steps: number; limits: AgentLimits;
  context_mode: AgentRun["contextMode"]; started_at: Date; ended_at: Date | null;
}

export function toRun(row: RunRow): AgentRun {
  return {
    id: row.id, conversationId: row.conversation_id, messageId: row.message_id, connectionId: row.connection_id, provider: row.provider, model: row.model,
    status: row.status, stopReason: row.stop_reason, generativeCalls: row.generative_calls, toolCalls: row.tool_calls, steps: row.steps, limits: row.limits,
    contextMode: row.context_mode, startedAt: row.started_at.toISOString(), endedAt: row.ended_at?.toISOString() ?? null,
  };
}

export async function listRuns(db: Db, environment: string, conversationId: string | null, startedBefore: Date) {
  // Esecuzioni rimaste aperte da un processo precedente: chiuse come interrotte, mai come concluse.
  await db.query("update the_plan.ai_agent_runs set status='failed',stop_reason='interrupted',ended_at=now() where status='running' and started_at < $1", [startedBefore]);
  const { rows } = await db.query<RunRow>(`select * from the_plan.ai_agent_runs where environment=$1 and ($2::uuid is null or conversation_id=$2)
    order by started_at desc limit 50`, [environment, conversationId]);
  const runs = rows.map(toRun);
  const invocations = runs.length ? (await db.query<{ id: string; run_id: string; seq: number; tool: string; category: string; status: string; error_code: string | null; result_chars: number; duration_ms: number; created_at: Date }>(
    "select id,run_id,seq,tool,category,status,error_code,result_chars,duration_ms,created_at from the_plan.ai_tool_invocations where run_id=any($1::uuid[]) order by run_id,seq", [runs.map((run) => run.id)])).rows : [];
  return runs.map((run) => ({
    ...run,
    invocations: invocations.filter((row) => row.run_id === run.id).map((row) => ({ id: row.id, runId: row.run_id, seq: row.seq, tool: row.tool, category: row.category, status: row.status, errorCode: row.error_code, resultChars: row.result_chars, durationMs: row.duration_ms, createdAt: row.created_at.toISOString() })),
  }));
}

export type AgentEvent =
  | { type: "delta"; text: string }
  /** Sprint 08.4 · misure interne (non inoltrate al browser): tempo nel provider e nell'anteprima delle bozze. */
  | { type: "metrics"; providerMs: number | null; previewMs: number | null; applyMs: number | null }
  | { type: "done"; message: AiMessage }
  | { type: "error"; message: AiMessage | null; code: string; text: string }
  | AgentStreamEvent;

export interface AgentRunInput {
  pool: Pool;
  runtime: AiRuntime;
  connection: AiConnection;
  provider: AiProvider;
  model: string;
  effort: AiReasoningEffort | null;
  settings: AiSettings;
  conversationId: string;
  userMessage: AiMessage;
  assistantMessage: AiMessage;
  controller: AbortController;
  /** Sprint 06.5 · strategic mode/perspectives: filters propose tools and adds reasoning lenses. Never raises limits or permissions. */
  strategic?: StrategicRunOptions | null;
}

const today = () => new Intl.DateTimeFormat("it-IT", { weekday: "long", year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Europe/Rome" }).format(new Date());

/**
 * Agent Runtime: contesto (Context Engine o fallback del contratto) → generazione → validazione delle azioni → strumenti autorizzati
 * → eventuale passo successivo entro i limiti → proposte in attesa di conferma. Il modello non scrive mai direttamente.
 * Una sola generazione quando basta; raggiunto un limite lo stato è esplicito e non si prosegue.
 */
export async function* runAgent(input: AgentRunInput): AsyncGenerator<AgentEvent> {
  const { pool, runtime, provider, model, effort, settings, conversationId, userMessage, assistantMessage, controller } = input;
  let connection = input.connection;
  const environment = runtime.environment;
  const { limits } = await readAgentSettings(pool);
  const contextMode: AgentRun["contextMode"] = runtime.context ? "context-engine" : "fallback-current-message";
  const runRow = (await pool.query<RunRow>(`insert into the_plan.ai_agent_runs(environment,conversation_id,message_id,connection_id,provider,model,limits,context_mode)
    values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`, [environment, conversationId, assistantMessage.id, connection.id, connection.provider, model, JSON.stringify(limits), contextMode])).rows[0]!;
  const runId = runRow.id;
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, limits.maxDurationMs);
  timer.unref?.();
  const signal = controller.signal;

  let content = "";
  let generativeCalls = 0;
  let toolCalls = 0;
  let steps = 0;
  let runCost = 0;
  let status: AgentRunStatus = "running";
  let stopReason: string | null = null;
  let lastFlush = Date.now();
  let usage: TokenUsage | null;
  let rateLimit: Record<string, string> | null;
  let invocationSeq = 0;
  let providerMs = 0;
  let previewMs: number | null = null;
  const sharedSources: ProposalSourceRef[] = [];
  // Sprint 09.4 · permessi revocati durante la risposta: il riquadro della chat li mostra come tali.
  let revokedNeed: AgentPermissionKey[] | null = null;
  const need = (tool: string, missing: AgentPermissionKey[], revoked = false): AgentEvent => ({
    type: "permission_required", v: 1, runId,
    need: { runId, messageId: assistantMessage.id, tool, capability: revoked ? "continuare la risposta con i dati revocati" : toolCapability(tool), missing, connectionId: connection.id, connectionLabel: connection.label, ...(revoked ? { revoked: true } : {}) },
  });

  const finishRun = async () => {
    clearTimeout(timer);
    const { rows } = await pool.query<RunRow>(`update the_plan.ai_agent_runs set status=$2,stop_reason=$3,generative_calls=$4,tool_calls=$5,steps=$6,ended_at=now()
      where id=$1 returning *`, [runId, status, stopReason, generativeCalls, toolCalls, steps]);
    return toRun(rows[0]!);
  };

  async function recordInvocation(result: ToolResult | { tool: string; category: string; status: "limit_reached" | "invalid" | "denied"; errorCode: string; args: unknown; output: null }, started: number) {
    const chars = result.output ? JSON.stringify(result.output.data ?? null).length : 0;
    await pool.query(`insert into the_plan.ai_tool_invocations(run_id,seq,tool,category,status,args,error_code,result_chars,duration_ms) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [runId, ++invocationSeq, String(result.tool).slice(0, 80) || "?", result.category, result.status, storedArgs(result.args), result.errorCode, chars, Date.now() - started]);
  }

  try {
    const persona = await readPersona(pool);
    yield { type: "activity", v: 1, runId, kind: "context", status: "started", label: "Selezione del contesto" };
    const composer = runtime.context ?? fallbackContext;
    // Sprint 05.7 · cronologia e memoria entrano nel contesto solo con le autorizzazioni persistenti del proprietario
    // (lettura + condivisione per questa connessione), mai per impostazione fissa nel codice.
    const initial = await effectivePermissions(pool, environment, connection.id);
    const historyFlags = (await pool.query<{ sensitive: boolean }>(`
      select exists(select 1 from the_plan.ai_tool_invocations i
        join the_plan.ai_agent_runs r on r.id=i.run_id
        where r.conversation_id=$1 and r.environment=$2 and r.id<>$3 and i.status='completed'
          and (i.tool like 'strategy.%' or i.tool='proposals.strategy')) as sensitive`,
    [conversationId, environment, runId])).rows[0]!;
    const historyAllowed = (permissions: Set<AgentPermissionKey>) =>
      canShare(permissions, "conversations") && (!historyFlags.sensitive ||
        canShare(permissions, "strategy") && canShare(permissions, "economy"));
    const contextInput = {
      environment, localOwnerId: localOwner, conversationId, conversationRevision: userMessage.id, currentMessage: userMessage.content,
      currentMessageId: userMessage.id, connectionId: connection.id,
      allowConversation: historyAllowed(initial), allowPersonalMemories: canShare(initial, "memory"), maxInputTokens: 8_000,
    };
    const context = await composer(contextInput, signal);
    const turns: ChatTurn[] = context.turns.map((turn) => ({ role: turn.role, content: turn.content }));
    // Il Context Engine chiude con il messaggio corrente: il runtime lo aggiunge solo se manca come ultimo turno, mai due volte.
    const last = turns[turns.length - 1];
    if (!last || last.role !== "user" || last.content !== userMessage.content) turns.push({ role: "user", content: userMessage.content });
    // Categorie di dati già presenti nei turni da inviare: ogni invio successivo le ricontrolla.
    const sentCategories = new Set<AgentDataCategory>();
    for (const ref of context.sharedSources) {
      if (ref.kind === "conversation_message") {
        sentCategories.add("conversations");
        if (historyFlags.sensitive) { sentCategories.add("strategy"); sentCategories.add("economy"); }
      }
      else if (ref.kind === "personal_memory") sentCategories.add("memory");
    }
    /**
     * Sprint 05.7 · verifica immediatamente precedente a ogni trasferimento al provider (passi successivi e nuovi tentativi):
     * annullamento, connessione selezionata, modalità API, autorizzazioni correnti, fonti del contesto ancora valide.
     * Una revoca locale impedisce gli invii successivi; non può richiamare quanto già trasmesso.
     */
    const revalidateEgress = async () => {
      if (signal.aborted) throw new AiError("cancelled", "Generazione annullata.", { httpStatus: 499 });
      const current = await getConnection(pool, connection.id).catch(() => null);
      if (!current || current.provider !== connection.provider) throw new AiError("connection_changed", "La connessione selezionata non è più disponibile: nessun nuovo invio.", { httpStatus: 409 });
      if (["credentials_expired", "plan_not_authorized", "not_connected", "authenticating"].includes(current.status)) {
        throw new AiError(current.status, "La connessione non è più utilizzabile: nessuna nuova chiamata.", { httpStatus: 409 });
      }
      if (current.provider === "openai-api" && !(await readSettings(pool)).openaiApiEnabled) throw new AiError("api_disabled", "Modalità OpenAI API disattivata durante l'esecuzione: nessun nuovo invio.", { httpStatus: 403 });
      const granted = await effectivePermissions(pool, environment, connection.id);
      const revoked = [...sentCategories].filter((category) => !canShare(granted, category));
      if (revoked.length) {
        revokedNeed = [...new Set(revoked.map((category) => granted.has(`read.${category}`) ? `share.${category}` as const : `read.${category}` as const))];
        await recordInvocation({ tool: "permission.revoked", category: "unknown", status: "denied", errorCode: "permission_revoked", args: { missing: revokedNeed }, output: null }, Date.now()).catch(() => undefined);
      }
      if (revoked.length) throw new AiError("permission_revoked", `Autorizzazione revocata durante l'esecuzione (${revoked.join(", ")}): nessun ulteriore invio al modello.`, { httpStatus: 403 });
      await composer.authorizeForEgress?.({ ...contextInput, allowConversation: historyAllowed(granted), allowPersonalMemories: canShare(granted, "memory") }, context, signal)
        .catch((error: unknown) => { throw new AiError("source_revoked", `Una fonte del contesto è stata revocata o modificata: nessun ulteriore invio (${error instanceof Error ? error.message : "verifica non riuscita"}).`, { httpStatus: 409 }); });
      if (signal.aborted) throw new AiError("cancelled", "Generazione annullata.", { httpStatus: 499 });
      return granted;
    };
    yield { type: "sources", v: 1, runId, sources: [], contextSources: context.sharedSources.map((ref) => ({ kind: ref.kind, id: ref.id, revision: ref.revision })) };
    yield { type: "activity", v: 1, runId, kind: "context", status: "completed", label: context.truncated ? "Contesto selezionato (troncato)" : "Contesto selezionato" };
    await updateMessage(pool, assistantMessage.id, { status: "streaming" });

    for (;;) {
      steps++;
      if (generativeCalls >= limits.maxGenerativeCalls) { status = "limit_reached"; stopReason = "max_generative_calls"; break; }
      // Verifiche prima di ogni chiamata generativa: annullamento, connessione, soglie locali, budget dell'esecuzione.
      const permissions: Set<AgentPermissionKey> = await revalidateEgress();
      connection = await getConnection(pool, connection.id);
      await assertWithinLimits(pool, connection);
      if (limits.maxRunEstimatedCostUsd !== null && connection.provider === "openai-api" && runCost >= limits.maxRunEstimatedCostUsd) { status = "limit_reached"; stopReason = "run_budget"; break; }
      const tools = toolsForMode(availableTools(permissions), input.strategic ?? null);
      // Sprint 08.4 · bozze di missioni di questa conversazione: solo se il modello può prepararle (lettura e condivisione delle missioni).
      const drafts = tools.some((tool) => tool.name === "proposals.missions") ? await conversationMissionDrafts(pool, environment, conversationId) : [];
      if (drafts.length) sentCategories.add("missions");
      // Sprint 09.5.A · bozze THE BODY di questa conversazione, se il modello può prepararle.
      const bodyDrafts = tools.some((tool) => tool.name === "proposals.body") ? await conversationWorldDrafts(pool, environment, conversationId, "body") : [];
      if (bodyDrafts.length) sentCategories.add("body");
      // Sprint 09.4 · il modello sa cosa non gli è concesso: chiedendolo, il backend registra il rifiuto e la chat spiega il permesso.
      const unavailable = toolsForMode(unavailableTools(permissions), input.strategic ?? null);
      const instructions = agentInstructions(persona.instructions, tools, today(), drafts, unavailable, bodyDrafts) + strategicInstructions(input.strategic ?? null);

      yield { type: "activity", v: 1, runId, kind: "generation", status: "started", label: generativeCalls ? "Nuovo passaggio del modello" : "Generazione" };
      const filter = new ActionStreamFilter();
      const separator = content ? "\n\n" : "";
      let stepVisible = "";
      usage = null; rateLimit = null;
      generativeCalls++;
      const providerStarted = performance.now();
      try {
        for await (const event of provider.stream({ connection: toRecord(connection), model, instructions, input: [...turns], reasoningEffort: effort, preflight: async () => { await revalidateEgress(); } }, signal)) {
          if (event.type === "delta") {
            const visible = filter.push(event.text);
            if (visible) {
              const text = (stepVisible ? "" : separator) + visible;
              stepVisible += visible; content += text;
              yield { type: "delta", text };
              if (Date.now() - lastFlush > 750) { lastFlush = Date.now(); await updateMessage(pool, assistantMessage.id, { content }); }
            }
          } else { usage = event.usage; rateLimit = event.rateLimit; }
        }
        const tail = filter.end();
        if (tail) { const text = (stepVisible ? "" : separator) + tail; stepVisible += tail; content += text; yield { type: "delta", text }; }
      } finally {
        providerMs += performance.now() - providerStarted;
        const cost = settings.priceList && connection.provider === "openai-api" ? estimateCost(settings.priceList, model, usage) : null;
        runCost += cost ?? 0;
        await recordUsage(pool, { connectionId: connection.id, connectionLabel: connection.label, provider: connection.provider, model, conversationId, messageId: assistantMessage.id, outcome: "step", usage, rateLimit, priceList: settings.priceList, callKind: "inference", runId }).catch(() => undefined);
      }
      const stepCost = settings.priceList && connection.provider === "openai-api" ? estimateCost(settings.priceList, model, usage) : null;
      yield { type: "usage", v: 1, runId, connectionId: connection.id, callKind: "inference", inputTokens: usage?.inputTokens ?? null, outputTokens: usage?.outputTokens ?? null, estimatedCostUsd: stepCost, measured: usage !== null };

      const actions = filter.actions;
      if (!actions.length) { status = "completed"; break; }

      const results: { tool: string; status: string; message: string | null; data: unknown }[] = [];
      let needsFollowUp = false;
      let limitHit = false;
      for (const [index, action] of actions.entries()) {
        const started = Date.now();
        if (index >= 4 || toolCalls >= limits.maxToolCalls) {
          limitHit = true;
          await recordInvocation({ tool: typeof action.tool === "string" ? action.tool : "?", category: "unknown", status: "limit_reached", errorCode: "max_tool_calls", args: null, output: null }, started);
          yield { type: "activity", v: 1, runId, kind: "limit", status: "limit_reached", label: "Limite di invocazioni degli strumenti raggiunto" };
          continue;
        }
        toolCalls++;
        if (action.error) {
          await recordInvocation({ tool: typeof action.tool === "string" ? action.tool : "?", category: "unknown", status: "invalid", errorCode: "invalid_action", args: null, output: null }, started);
          results.push({ tool: "azione", status: "invalid", message: action.error, data: null });
          needsFollowUp = true;
          continue;
        }
        const label = typeof action.tool === "string" ? action.tool.slice(0, 80) : "?";
        yield { type: "activity", v: 1, runId, kind: "tool", status: "started", label: `Strumento ${label}`, tool: label };
        // Autorizzazioni rilette subito prima dell'esecuzione: una revoca durante la generazione ha effetto immediato.
        const current = await effectivePermissions(pool, environment, connection.id);
        // A mode without proposals cannot reach propose tools even if the model asks for them.
        const allowed = toolsForMode(availableTools(current), input.strategic ?? null).some((tool) => tool.name === action.tool) || !availableTools(current).some((tool) => tool.name === action.tool);
        const result = allowed
          ? await invokeTool({ pool, environment, permissions: current, conversationId, runId, connectionId: connection.id, signal }, action.tool, action.args)
          : { tool: String(action.tool), categories: [], category: "propose" as const, status: "denied" as const, errorCode: "mode_denied", message: "Questa modalità strategica non prepara proposte: passa ad Architect.", output: null, args: null };
        await recordInvocation(result, started);
        if (result.status === "denied" && result.errorCode === "permission_denied") {
          const definition = toolByName(result.tool);
          if (definition) yield need(result.tool, missingPermissions(definition, current));
        }
        yield { type: "activity", v: 1, runId, kind: "tool", status: result.status === "completed" ? "completed" : result.status === "denied" ? "denied" : "failed", label: result.status === "completed" ? `Strumento ${result.tool} completato` : `Strumento ${result.tool}: ${result.message ?? result.status}`, tool: result.tool };
        if (result.output?.sources.length) sharedSources.push(...result.output.sources);
        if (result.output?.proposal) {
          const proposal = result.output.proposal;
          if (result.output.previewMs !== undefined) previewMs = (previewMs ?? 0) + result.output.previewMs;
          yield { type: "proposal", v: 1, runId, proposal: { id: proposal.id, kind: proposal.kind, status: proposal.status, title: proposal.title, revision: proposal.revision, hash: proposal.hash, preview: proposal.preview, expiresAt: proposal.expiresAt, entities: proposal.preview.map((line) => line.targetId ?? line.ref ?? "").filter(Boolean) },
            ...(result.output.change !== undefined ? { change: result.output.change } : {}) };
        }
        // Il risultato torna al modello solo se ogni categoria che contiene è ancora condivisibile con questa connessione.
        const shareable = result.categories.every((category) => canShare(current, category));
        if (result.output && shareable) for (const category of result.categories) sentCategories.add(category);
        results.push({ tool: result.tool, status: result.status, message: result.message, data: shareable ? result.output?.data ?? null : "[non condivisibile: autorizzazione di condivisione assente]" });
        if (result.status !== "completed" || result.category === "read" || result.category === "deterministic" || result.output?.followUp) needsFollowUp = true;
      }
      if (sharedSources.length) yield { type: "sources", v: 1, runId, sources: dedupe(sharedSources), contextSources: [] };
      if (!needsFollowUp) { status = limitHit ? "limit_reached" : "completed"; stopReason = limitHit ? "max_tool_calls" : null; break; }
      if (limitHit || steps >= limits.maxSteps || generativeCalls >= limits.maxGenerativeCalls) {
        status = "limit_reached"; stopReason = limitHit ? "max_tool_calls" : steps >= limits.maxSteps ? "max_steps" : "max_generative_calls";
        break;
      }
      turns.push({ role: "assistant", content: `${stepVisible}\n[Azioni richieste: ${actions.map((action) => typeof action.tool === "string" ? action.tool : "?").join(", ")}]`.trim() });
      turns.push({ role: "user", content: toolResultsTurn(results, limits.maxResultChars) });
    }

    if (status === "limit_reached") {
      const note = `${content ? "\n\n" : ""}[Limite dell'esecuzione raggiunto (${stopReason}): mi fermo qui senza ulteriori passaggi. Puoi chiedermi di continuare.]`;
      content += note;
      yield { type: "activity", v: 1, runId, kind: "limit", status: "limit_reached", label: "Limite dell'esecuzione raggiunto" };
      yield { type: "delta", text: note };
    }
    await updateMessage(pool, assistantMessage.id, status === "limit_reached"
      ? { content, status: "partial", errorCode: "agent_limit_reached", errorMessage: `Limite dell'esecuzione raggiunto (${stopReason}).`, completed: true }
      : { content, status: "completed", completed: true });
    await updateConnection(pool, connection.id, { lastUsedAt: new Date(), ...(connection.status !== "connected" ? { status: "connected" as const, statusDetail: null } : {}) });
    const run = await finishRun();
    const message = (await readMessage(pool, assistantMessage.id))!;
    yield { type: "metrics", providerMs: generativeCalls ? Math.round(providerMs) : null, previewMs, applyMs: null };
    yield { type: "run", v: 1, run, message };
    yield { type: "done", message };
  } catch (error) {
    const cancelled = !timedOut && (isAbort(error) || signal.aborted || (error instanceof AiError && error.code === "cancelled"));
    const aiError = error instanceof AiError ? error : null;
    const code = timedOut ? "timeout" : cancelled ? "cancelled" : aiError?.code ?? "internal_error";
    const text = timedOut ? "Tempo massimo dell'esecuzione superato: nessun ulteriore passaggio." : cancelled ? "Generazione annullata." : aiError?.message ?? "Errore interno durante la generazione.";
    status = timedOut ? "timeout" : cancelled ? "cancelled" : "failed";
    stopReason = code;
    const messageStatus = cancelled ? "cancelled" : content ? "partial" : "failed";
    await updateMessage(pool, assistantMessage.id, { content, status: messageStatus, errorCode: code, errorMessage: text, completed: true }).catch(() => undefined);
    if (!cancelled && !timedOut && aiError?.options.connectionStatus) {
      await setStatus(pool, connection.id, aiError.options.connectionStatus, aiError.message).catch(() => undefined);
      runtime.modelCache.delete(connection.id);
    }
    if (aiError?.code === "model_not_found") runtime.modelCache.delete(connection.id);
    const run = await finishRun().catch(() => null);
    const message = await readMessage(pool, assistantMessage.id).catch(() => null);
    // Assegnata dentro revalidateEgress: il controllo dei tipi non la segue nella chiusura.
    const revokedKeys = revokedNeed as AgentPermissionKey[] | null;
    if (aiError?.code === "permission_revoked" && revokedKeys?.length) yield need("permission.revoked", revokedKeys, true);
    if (run) yield { type: "run", v: 1, run, message };
    yield { type: "error", message, code, text };
  } finally {
    clearTimeout(timer);
  }
}

/** Argomenti già validati registrati per l'audit, solo se brevi. */
function storedArgs(args: unknown) {
  if (args === null || args === undefined) return null;
  const json = JSON.stringify(args);
  return json.length <= 4000 ? json : null;
}

function dedupe(refs: ProposalSourceRef[]) {
  const seen = new Map<string, ProposalSourceRef>();
  for (const ref of refs) seen.set(`${ref.kind}:${ref.id}`, ref);
  return [...seen.values()].slice(0, 100);
}
