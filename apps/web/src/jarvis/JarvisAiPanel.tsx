import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  AiAbortRequest, AiAbortResult, AiAuthAttempt, AiConnection, AiConversation, AiConversationSummary, AiLimits, AiMessage, AiMode, AiModeBinding,
  AiModelList, AiPersona, AiReasoningEffort, AiSelection, AiSettings, AiStatusResponse, AiUsageResponse,
} from "@the-plan/contracts";
import {
  aiRequest, announceAiChange, connectionName, createDeltaBuffer, effortLabels, findAcceptedSend, formatTokens, formatUsd, mergeConversation,
  newIdempotencyKey, openConversationMemory, panelStatus, pendingSends, providerNames, readiness, statusLabels, streamMessage, tierLabels,
  UncertainSend, upsertMessages, type PendingSend,
} from "./aiClient";
import { RequestError } from "../missions/missionClient";
import type { JarvisAgentEvent } from "@the-plan/contracts/jarvis-experience";
import { AgentExperience } from "./AgentExperience";
import { RichText } from "./RichText";
import type { StrategicMode, StrategicPerspective, StrategicRunOptions } from "@the-plan/contracts/agent";
import { jarvisRequestEvent, takeJarvisRequest } from "./jarvisBridge";
import { perspectiveLabels, strategicModeLabels } from "./strategicLabels";
import type { MemoryKind } from "@the-plan/contracts/memory";

const memoryKindLabels: Record<MemoryKind, string> = { fact: "Fatto", preference: "Preferenza", interest: "Interesse", principle: "Principio", decision: "Decisione", habit: "Abitudine", goal: "Obiettivo", other: "Altro" };
// Sprint 05.8 · sezioni secondarie caricate solo quando si aprono: la Chat (sezione iniziale) non le scarica.
const MemoryCenter = lazy(() => import("./MemoryCenter").then((module) => ({ default: module.MemoryCenter })));
const Permissions = lazy(() => import("./Permissions").then((module) => ({ default: module.Permissions })));
const Bridge = lazy(() => import("./Bridge").then((module) => ({ default: module.Bridge })));
const Briefing = lazy(() => import("./Briefing").then((module) => ({ default: module.Briefing })));
const StrategicAdvisor = lazy(() => import("./StrategicAdvisor").then((module) => ({ default: module.StrategicAdvisor })));
import "./jarvis-ai.css";
import "./console.css";

const modes: { id: AiMode; label: string }[] = [
  { id: "rapida", label: "Rapida" },
  { id: "bilanciata", label: "Bilanciata" },
  { id: "approfondita", label: "Approfondita" },
];

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const errorText = (error: unknown) => error instanceof Error ? error.message : "Operazione non riuscita.";

/** Sprint 08 · la cronologia si carica a pagine: gli ultimi messaggi subito, i precedenti su richiesta. */
const pageSize = 40;
const conversationPath = (id: string, before?: string) => `/ai/conversations/${id}?limit=${pageSize}${before ? `&before=${before}` : ""}`;
const mark = (name: string, detail?: unknown) => { try { performance.mark(name, detail === undefined ? undefined : { detail }); } catch { /* misure facoltative */ } };

/**
 * Sprint 08 · un invio dalla bozza all'esito. `sending` finché l'API non conferma (`accepted`), poi `waiting` fino al primo
 * testo e `streaming`. Identità stabile: la chiave resta la stessa per ogni nuovo tentativo dello stesso invio.
 */
interface Run {
  conversationId: string;
  key: string;
  content: string;
  messageId: string | null;
  text: string;
  phase: "sending" | "waiting" | "streaming";
  stopRequested: boolean;
}

interface RunUsage { messageId: string; inputTokens: number | null; outputTokens: number | null; measured: boolean; estimatedCostUsd: number | null }

/**
 * Sprint 05.1 · JARVIS nella proiezione «Console Jarvis»: collegamento account, scelta connessione e modello,
 * chat in streaming, cronologia, consumi e impostazioni essenziali. La console circolare resta per i comandi locali.
 * Sprint 08 · ciclo di invio esplicito (ricevuto → in attesa → risposta → esito), ripresa dopo ricarica, Interrompi mirato,
 * cambio di vista durante la generazione senza perdere né spostare la risposta.
 */
export function JarvisAiPanel({ onOpenMission, drafts }: { drafts: Map<string,string>; onOpenMission: (taskId: string) => void }) {
  const [status, setStatus] = useState<AiStatusResponse>();
  const [statusError, setStatusError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [mode, setMode] = useState<AiMode>("bilanciata");
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [conversationQuery, setConversationQuery] = useState("");
  const [conversationMatches, setConversationMatches] = useState<{ messageId: string; conversationId: string; title: string; excerpt: string }[]>([]);
  const [targetMessageId, setTargetMessageId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  const [draft, setDraft] = useState("");
  const [run, setRunState] = useState<Run | null>(null);
  const [conflict, setConflict] = useState<{ selection: AiSelection; content: string; key: string; conversationId: string } | null>(null);
  const [uncertain, setUncertain] = useState<PendingSend | null>(null);
  const [usage, setUsage] = useState<RunUsage | null>(null);
  const [agentEvents, setAgentEvents] = useState<{ conversationId: string; events: JarvisAgentEvent[] }>({ conversationId: "", events: [] });
  const [proposalRefreshKey, setProposalRefreshKey] = useState(0);
  const [modelState, setModelState] = useState<{ list: AiModelList | null; error?: string; connectionId: string } | null>(null);
  const [section, setSection] = useState<"chat" | "briefing" | "strategy" | "imports" | "memory" | "permissions" | "accounts" | "usage" | "settings">("chat");
  // Sprint 06.5 · strategic mode of the same JARVIS for the next messages (null = ordinary conversation).
  const [strategic, setStrategic] = useState<StrategicRunOptions | null>(null);
  const [sidebar,setSidebar] = useState(false);
  const [switching,setSwitching] = useState(false);
  const [away,setAway] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const follow = useRef(true);
  const runRef = useRef<Run | null>(null);
  const disposed = useRef(false);
  const navigation = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const threadRef = useRef<HTMLOListElement>(null);

  const setRun = useCallback((next: Run | null | ((current: Run) => Run)) => {
    const value = typeof next === "function" ? (runRef.current ? next(runRef.current) : null) : next;
    runRef.current = value;
    setRunState(value);
  }, []);

  const refreshStatus = useCallback(async () => {
    try { setStatus(await aiRequest<AiStatusResponse>("/ai/status")); setStatusError(undefined); announceAiChange(); }
    catch (error) { setStatusError(errorText(error)); }
  }, []);
  const refreshConversations = useCallback(async () => {
    try { setConversations(await aiRequest<AiConversationSummary[]>("/ai/conversations")); } catch { /* lo stato mostra già l'errore */ }
  }, []);

  useEffect(() => {
    let live = true;
    disposed.current = false;
    aiRequest<AiStatusResponse>("/ai/status").then((next) => {
      if (!live) return;
      // The draft map outlives the panel: restore the active connection's draft together with the first status.
      const id = next.connections.find((connection) => connection.active)?.id;
      if (id && drafts.has(id)) setDraft((value) => value || drafts.get(id) || "");
      setStatus(next);
    }, (error) => { if (live) setStatusError(errorText(error)); });
    aiRequest<AiConversationSummary[]>("/ai/conversations").then((next) => { if (live) setConversations(next); }, () => undefined);
    // Chiudere la vista chiude solo il canale verso il browser: la generazione prosegue nell'API e viene salvata.
    return () => { live = false; disposed.current = true; abortRef.current?.abort(); };
  }, [drafts]);

  // Sprint 08 · dopo una ricarica: riapre l'ultima conversazione e riconcilia un invio di cui non si conosce l'esito.
  useEffect(() => {
    const pending = pendingSends.read();
    const id = pending?.conversationId ?? openConversationMemory.read();
    if (!id) return;
    let live = true;
    aiRequest<AiConversation>(conversationPath(id)).then((loaded) => {
      if (!live) return;
      setConversation((current) => current ?? loaded);
      if (!pending || pending.conversationId !== loaded.id) return;
      if (findAcceptedSend(loaded, pending)) { pendingSends.clear(pending.idempotencyKey); return; }
      setUncertain(pending);
      setDraft((value) => value || pending.content);
    }, () => { if (live) openConversationMemory.write(null); });
    return () => { live = false; };
  }, []);

  useEffect(() => { openConversationMemory.write(conversation?.id ?? null); }, [conversation?.id]);

  const active = useMemo(() => status?.connections.find((connection) => connection.active) ?? null, [status]);
  const viewRun = run && run.conversationId === conversation?.id ? run : null;
  const viewGenerating = Boolean(viewRun) || Boolean(conversation?.generating);
  const generating = Boolean(run) || Boolean(conversation?.generating);
  const state = panelStatus(active, generating);

  // Elenco modelli della connessione attiva; si ricarica al cambio account.
  const activeId = active?.id;
  const activeStatus = active?.status;
  // Account management and revocation can change the active connection too.
  const owner = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!status || generating) return;
    const previous = owner.current;
    owner.current = activeId ?? null;
    if (previous === owner.current) {
      if (activeId) {
        if (draft) drafts.set(activeId, draft);
        else drafts.delete(activeId);
      }
      return;
    }
    if (previous === undefined) return;
    navigation.current++;
    setConversation(null); setTargetMessageId(null); setStrategic(null); setConflict(null); setUncertain(null);
    setConversationQuery(""); setNotice(undefined); setAgentEvents({ conversationId: "", events: [] });
    setDraft(activeId ? drafts.get(activeId) ?? "" : "");
    follow.current=true; setAway(false);
  }, [status, generating, activeId, draft, drafts]);
  useEffect(() => {
    if (!activeId || activeStatus !== "connected") return;
    let live = true;
    aiRequest<AiModelList>(`/ai/connections/${activeId}/models`).then(
      (list) => { if (live) setModelState({ list, connectionId: activeId }); },
      (error) => { if (live) { setModelState({ list: null, error: errorText(error), connectionId: activeId }); void refreshStatus(); } },
    );
    return () => { live = false; };
  }, [activeId, activeStatus, refreshStatus]);
  // Mai i modelli di un altro account: l'elenco vale solo per la connessione da cui è stato letto.
  const current = modelState && modelState.connectionId === activeId && activeStatus === "connected" ? modelState : null;
  const models = current?.list ?? null;
  const modelsError = current?.error;

  async function openConversation(id: string, messageId?: string) {
    const ticket = ++navigation.current;
    try {
      const loaded = await aiRequest<AiConversation>(conversationPath(id));
      if (ticket !== navigation.current) return;
      if (conversation?.id !== id) { follow.current=true; setAway(false); }
      setTargetMessageId(messageId ?? null);
      setConversation(loaded); setSection("chat"); setSidebar(false);
    }
    catch (error) { setNotice(errorText(error)); }
  }

  async function loadEarlier() {
    const shown = conversation;
    const first = shown?.messages[0];
    if (!shown?.hasEarlier || !first || loadingEarlier) return;
    setLoadingEarlier(true);
    const list = threadRef.current;
    const fromBottom = list ? list.scrollHeight - list.scrollTop : 0;
    try {
      const page = await aiRequest<AiConversation>(conversationPath(shown.id, first.id));
      setConversation((value) => value && value.id === page.id ? { ...value, messages: [...page.messages.filter((message) => !value.messages.some((item) => item.id === message.id)), ...value.messages], hasEarlier: page.hasEarlier } : value);
      requestAnimationFrame(() => { if (list) list.scrollTop = list.scrollHeight - fromBottom; });
    } catch (error) { setNotice(errorText(error)); }
    finally { setLoadingEarlier(false); }
  }

  // Sprint 06.5 · a Guided Analysis (or another surface) opens the console on its conversation with a strategic mode and a draft.
  useEffect(() => {
    const take = () => {
      const request = takeJarvisRequest();
      if (!request) return;
      setStrategic(request.strategic);
      setDraft(request.draft);
      setSection("chat");
      if (request.conversationId) void aiRequest<AiConversation>(conversationPath(request.conversationId)).then(setConversation, (error) => setNotice(errorText(error)));
    };
    take();
    const listener = () => requestAnimationFrame(take);
    window.addEventListener(jarvisRequestEvent, listener);
    return () => window.removeEventListener(jarvisRequestEvent, listener);
  }, []);

  useEffect(() => {
    if (!conversationQuery.trim()) return;
    let live = true;
    const timer = setTimeout(() => {
      void aiRequest<{ items: typeof conversationMatches }>(`/memory/conversations/search?q=${encodeURIComponent(conversationQuery.trim())}&limit=20`).then(
        (result) => { if (live) setConversationMatches(result.items); },
        () => { if (live) setConversationMatches([]); },
      );
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [conversationQuery]);

  // Una risposta in generazione senza stream in questa scheda (ricarica, altra scheda, canale chiuso): cronologia con polling
  // limitato e intervallo crescente, finché la risposta non raggiunge un esito.
  const pendingId = conversation?.generating && !viewRun ? conversation.id : null;
  useEffect(() => {
    if (!pendingId) return;
    let live = true;
    let delay = 800;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const poll = () => {
      timer = setTimeout(() => {
        void aiRequest<AiConversation>(conversationPath(pendingId)).then((next) => {
          if (!live) return;
          setConversation((old) => old?.id === pendingId ? mergeConversation(old, next) : old);
          if (!next.generating) { void refreshConversations(); setProposalRefreshKey((value) => value + 1); return; }
          delay = Math.min(5_000, Math.round(delay * 1.4));
          if (Date.now() - started < 15 * 60_000) poll();
          else setNotice("La risposta è ancora in corso da molto tempo: aggiorna la conversazione più tardi.");
        }, () => { if (live) { delay = Math.min(5_000, delay * 2); poll(); } });
      }, delay);
    };
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, [pendingId, refreshConversations]);

  // Lo streaming non sposta la vista: segue l'ultima risposta solo se l'utente è già in fondo.
  useEffect(() => {
    if (targetMessageId) {
      document.getElementById(`jarvis-message-${targetMessageId}`)?.scrollIntoView({ block: "center" });
      return;
    }
    if (threadRef.current && follow.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [conversation?.messages.length, viewRun?.text, viewRun?.phase, targetMessageId]);

  async function newConversation() {
    const created = await aiRequest<AiConversation>("/ai/conversations", json({}));
    setTargetMessageId(null);
    navigation.current++;
    setConversation(created); setSidebar(false); setAway(false); follow.current=true;
    void refreshConversations();
    return created;
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    await sendText(draft.trim(), conversation);
  }

  /** Chiede a JARVIS in una nuova conversazione con il titolo dato (usato dal Bridge per le proposte da import). */
  async function askInNewConversation(content: string, title: string) {
    try {
      const created = await aiRequest<AiConversation>("/ai/conversations", json({ title: title.slice(0, 160) }));
      setTargetMessageId(null); setConversation(created); setSection("chat");
      await sendText(content, created);
    } catch (error) { setNotice(errorText(error)); }
  }

  const showConversation = useCallback((conversationId: string, update: (value: AiConversation) => AiConversation) => {
    setConversation((value) => value && value.id === conversationId ? update(value) : value);
  }, []);

  /**
   * Un invio: la chiave identifica l'intenzione (un nuovo tentativo dopo un esito incerto o un conflitto riusa la stessa).
   * La selezione mostrata (connessione, modello, livello) viaggia con l'invio: se nel frattempo è cambiata l'API rifiuta
   * con la selezione corrente e la vista chiede conferma, senza inviare.
   */
  async function sendText(content: string, existing: AiConversation | null, retry?: { key: string; selection?: AiSelection }) {
    if (!content || runRef.current || switching || !active) return;
    const connectionId = retry?.selection?.connectionId ?? active.id;
    const model = retry?.selection ? retry.selection.model : active.modes[mode].model;
    const effort = retry?.selection ? retry.selection.reasoningEffort : active.modes[mode].reasoningEffort ?? null;
    if (!model || (existing && conversationConnection(existing) && conversationConnection(existing) !== connectionId)) return;
    setTargetMessageId(null);
    follow.current=true; setAway(false);
    setNotice(undefined); setConflict(null); setUncertain(null);
    let target = existing;
    try { if (!target) target = await newConversation(); } catch (error) { setNotice(errorText(error)); return; }
    const conversationId = target.id;
    const key = retry?.key ?? newIdempotencyKey();
    pendingSends.write({ conversationId, idempotencyKey: key, content, connectionId, startedAt: new Date().toISOString() });
    const controller = new AbortController();
    abortRef.current = controller;
    setRun({ conversationId, key, content, messageId: null, text: "", phase: "sending", stopRequested: false });
    setAgentEvents({ conversationId, events: [] });
    setUsage(null);
    drafts.delete(active.id);
    setDraft("");
    setAnnouncement("Invio del messaggio…");
    mark("jarvis:send");
    const simulated = active.provider === "mock";
    const buffer = createDeltaBuffer((text) => setRun((value) => ({ ...value, text: value.text + text, phase: "streaming" })));
    let firstDelta = false;
    try {
      await streamMessage(conversationId, { content, idempotencyKey: key, mode, connectionId, model, reasoningEffort: effort, ...(strategic ? { strategic } : {}) }, (streamEvent) => {
        if (streamEvent.type === "accepted") {
          mark("jarvis:accepted");
          pendingSends.clear(key);
          setRun((value) => ({ ...value, messageId: streamEvent.assistantMessage.id, phase: value.phase === "sending" ? "waiting" : value.phase }));
          showConversation(conversationId, (value) => upsertMessages(value, [streamEvent.userMessage, streamEvent.assistantMessage]));
          setAnnouncement(streamEvent.replayed ? "Invio già ricevuto: riprendo lo stato della risposta." : "Messaggio ricevuto. JARVIS sta preparando la risposta.");
          if (runRef.current?.stopRequested) void requestAbort(conversationId, { messageId: streamEvent.assistantMessage.id });
        } else if (streamEvent.type === "delta") {
          if (!firstDelta) { firstDelta = true; mark("jarvis:first-delta"); }
          buffer.push(streamEvent.text);
        } else if (streamEvent.type === "done" || streamEvent.type === "error" || streamEvent.type === "in_progress") {
          buffer.close();
          mark("jarvis:terminal", "timings" in streamEvent ? streamEvent.timings : undefined);
          if (streamEvent.message) showConversation(conversationId, (value) => upsertMessages(value, [streamEvent.message!]));
          if (streamEvent.type === "done") setAnnouncement("Risposta completata.");
          else if (streamEvent.type === "error" && streamEvent.code === "cancelled") setAnnouncement("Risposta interrotta.");
          else if (streamEvent.type === "error") {
            setAnnouncement("Risposta non completata.");
            setNotice((simulated ? "Simulazione · " : "") + streamEvent.text);
            if (!streamEvent.message?.content) setDraft((previous) => previous || content);
          }
        } else if (["activity", "sources", "proposal", "usage", "run"].includes(streamEvent.type) && "v" in streamEvent && streamEvent.v === 1) {
          const agentEvent = streamEvent as JarvisAgentEvent;
          if (agentEvent.type === "activity" && agentEvent.status === "denied") setNotice("Permesso mancante. Controlla lettura e condivisione in Strumenti → Autorizzazioni.");
          if (agentEvent.type === "usage" && runRef.current?.messageId) {
            const messageId = runRef.current.messageId;
            setUsage((value) => {
              const base = value?.messageId === messageId ? value : { messageId, inputTokens: null, outputTokens: null, measured: true, estimatedCostUsd: null };
              const add = (a: number | null, b: number | null) => b === null ? a : (a ?? 0) + b;
              return { messageId, inputTokens: add(base.inputTokens, agentEvent.inputTokens), outputTokens: add(base.outputTokens, agentEvent.outputTokens), measured: base.measured && agentEvent.measured, estimatedCostUsd: add(base.estimatedCostUsd, agentEvent.estimatedCostUsd) };
            });
          }
          setAgentEvents((value) => ({ conversationId, events: [...(value.conversationId === conversationId ? value.events : []).slice(-39), agentEvent] }));
        }
      }, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) {
        // Vista chiusa: l'esito resta nell'API; la riapertura lo riconcilia dalla cronologia.
      } else if (error instanceof RequestError && error.details.code === "model_changed" && error.details.current) {
        pendingSends.clear(key);
        setConflict({ selection: error.details.current as AiSelection, content, key, conversationId });
        setDraft((previous) => previous || content);
        setAnnouncement("Selezione cambiata: conferma prima di inviare.");
        void refreshStatus();
      } else if (error instanceof UncertainSend && !error.accepted) {
        // La richiesta potrebbe essere arrivata: si controlla la cronologia prima di proporre un nuovo tentativo.
        const pending = pendingSends.read();
        const loaded = await aiRequest<AiConversation>(conversationPath(conversationId)).catch(() => null);
        const found = loaded && pending ? findAcceptedSend(loaded, pending) : null;
        if (loaded) showConversation(conversationId, (value) => mergeConversation(value, loaded));
        if (found) pendingSends.clear(key);
        else {
          setUncertain({ conversationId, idempotencyKey: key, content, connectionId, startedAt: pending?.startedAt ?? new Date().toISOString() });
          setDraft((previous) => previous || content);
          setAnnouncement("Esito dell'invio non verificato.");
        }
      } else if (error instanceof UncertainSend) {
        setAnnouncement("Canale interrotto: controllo lo stato della risposta.");
      } else {
        pendingSends.clear(key);
        setNotice((simulated ? "Simulazione · " : "") + errorText(error));
        setDraft((previous) => previous || content);
        setAnnouncement("Invio non riuscito.");
      }
    } finally {
      buffer.close();
      if (!disposed.current) {
        abortRef.current = null;
        setRun(null);
        // L'esito aggiorna la conversazione solo se è ancora quella aperta: mai uno spostamento della vista.
        try {
          const loaded = await aiRequest<AiConversation>(conversationPath(conversationId));
          showConversation(conversationId, (value) => mergeConversation(value, loaded));
        } catch { setNotice((value) => value ?? "Risposta non verificata. Controlla la cronologia prima di inviare di nuovo."); }
        setProposalRefreshKey((value) => value + 1);
        void refreshConversations();
        void refreshStatus();
      }
    }
  }

  async function requestAbort(conversationId: string, target: AiAbortRequest) {
    try {
      const result = await aiRequest<AiAbortResult>(`/ai/conversations/${conversationId}/abort`, json(target));
      if (result.state === "already_finished") setAnnouncement("La risposta era già conclusa.");
    } catch { setNotice("Interruzione non confermata dal servizio. Riprova."); }
  }

  /** Interrompi ferma solo l'esecuzione mostrata: con l'ID della risposta, o con la chiave se l'API non l'ha ancora confermata. */
  async function cancel() {
    mark("jarvis:stop");
    const current = runRef.current;
    if (current && current.conversationId === conversation?.id) {
      setRun((value) => ({ ...value, stopRequested: true }));
      setAnnouncement("Interruzione richiesta.");
      await requestAbort(current.conversationId, current.messageId ? { messageId: current.messageId } : { idempotencyKey: current.key });
      return;
    }
    const pending = [...(conversation?.messages ?? [])].reverse().find((message) => message.role === "assistant" && (message.status === "pending" || message.status === "streaming"));
    if (conversation && pending) {
      const id = conversation.id;
      setAnnouncement("Interruzione richiesta.");
      await requestAbort(id, { messageId: pending.id });
      // Senza stream in questa scheda l'esito arriva dalla cronologia: aggiornamento immediato invece di attendere il polling.
      const loaded = await aiRequest<AiConversation>(conversationPath(id)).catch(() => null);
      if (loaded) showConversation(id, (value) => mergeConversation(value, loaded));
    }
  }

  async function updateBinding(patch: Partial<AiModeBinding>) {
    if (!active) return;
    try {
      await aiRequest(`/ai/connections/${active.id}`, { method: "PATCH", body: JSON.stringify({ modes: { [mode]: patch } }) });
      await refreshStatus();
    } catch (error) { setNotice(errorText(error)); }
  }

  async function activate(id: string) {
    if (runRef.current || switching) return;
    setSwitching(true);
    try {
      await aiRequest(`/ai/connections/${id}/activate`, json({}));
      await refreshStatus();
    } catch (error) { setNotice(errorText(error)); }
    finally { setSwitching(false); }
  }

  function confirmConflict() {
    const pending = conflict;
    if (!pending || !pending.selection.model) return;
    setConflict(null);
    setDraft("");
    void sendText(pending.content, conversation?.id === pending.conversationId ? conversation : null, { key: pending.key, selection: pending.selection });
  }

  function retryUncertain() {
    const pending = uncertain;
    if (!pending) return;
    setUncertain(null);
    setDraft("");
    void sendText(pending.content, conversation?.id === pending.conversationId ? conversation : null, { key: pending.idempotencyKey });
  }

  const binding = active?.modes[mode];
  const thread = conversation?.messages ?? [];
  const modelInfo = models?.models.find((model) => model.id === binding?.model);
  const efforts = modelInfo?.reasoningEfforts ?? [];
  const suggested = models?.models.find((model) => model.suggestedFor?.includes(mode) && model.id !== binding?.model);
  const ready = readiness(active, binding?.model);

  const last = thread.at(-1);
  const owning = conversation ? conversationConnection(conversation) : null;
  const mismatch = Boolean(owning && owning !== activeId);
  const busyElsewhere = run && run.conversationId !== conversation?.id ? run : null;
  const phase = viewRun ? viewRun.stopRequested ? "Interruzione…" : { sending: "Invio…", waiting: "Ricevuto · in attesa di JARVIS", streaming: "Risposta in corso" }[viewRun.phase]
    : conversation?.generating ? "Risposta in corso" : last?.status === "cancelled" ? "Interrotta"
    : notice || last?.status === "failed" || last?.status === "partial" ? "Errore" : ready.label;
  const answering = active ? `${connectionName(active)} · ${binding?.model ?? "nessun modello"}${binding?.reasoningEffort ? ` · ragionamento ${effortLabels[binding.reasoningEffort].toLowerCase()}` : ""}` : "JARVIS";
  return (
    <div className="jv-ai" data-chat={section==="chat"}>
      <div className="jv-ai__header">
        {section==="chat" ? <button className="jv-toggle" type="button" aria-expanded={sidebar} onClick={()=>setSidebar(!sidebar)}>Chat e account</button> :
          <button type="button" onClick={()=>setSection("chat")}>← Chat</button>}
        <p className="jv-ai__state" data-state={viewGenerating ? "generating" : state.key} title={answering}><i aria-hidden="true"/><span className="jv-ai__who-answers">{answering}</span><span className="jv-ai__phase">{phase}</span></p>
        <details className="jv-menu" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
          <summary>Strumenti</summary>
      <nav className="jv-ai__tabs" aria-label="Sezioni JARVIS">
        {(["chat", "briefing", "strategy", "imports", "memory", "permissions", "accounts", "usage", "settings"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={e => {e.currentTarget.closest("details")!.open=false;setSection(id);setSidebar(false);}}>
            {{ chat: "Chat", briefing: "Briefing", strategy: "Strategia", imports: "Import", memory: "Memoria", permissions: "Autorizzazioni", accounts: "Account", usage: "Consumi", settings: "Impostazioni" }[id]}
          </button>
        ))}
      </nav>
        </details>
      </div>
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
      {statusError && <p role="alert" className="jv-ai__alert">{statusError}</p>}
      {notice && <p role="alert" className="jv-ai__alert">{notice}</p>}
      {section === "chat" && (
        <div className="jv-ai__chat">
          <div className="jv-ai__workspace">
            <aside className="jv-side" data-visible={sidebar}>
          <div className="jv-ai__controls">
            <label>Connessione
              <select aria-label="Connessione" value={active?.id ?? ""} onChange={(event) => void activate(event.target.value)} disabled={switching || generating || !status?.connections.length}>
                {!active && <option value="">Nessuna</option>}
                {status?.connections.map((connection) => <option key={connection.id} value={connection.id}>{connectionName(connection)} · {providerNames[connection.provider]} · {statusLabels[connection.status]}</option>)}
              </select>
            </label>
            {active && ready.key !== "ready" && <small className="jv-ai__readiness" data-ready={ready.key}>{ready.label}{ready.detail ? ` · ${ready.detail}` : ""}</small>}
            <button type="button" onClick={()=>setSection("accounts")}>Gestisci connessioni</button>
            <details><summary>{binding?.model ? `${modes.find((item) => item.id === mode)!.label} · ${binding.model}` : "Scegli un modello"}</summary>
            <div className="jv-ai__modes" role="group" aria-label="Profilo di risposta">
              {modes.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id} disabled={generating} onClick={() => setMode(item.id)}>{item.label}</button>)}
            </div>
            <label>Modello
              <select value={binding?.model ?? ""} onChange={(event) => void updateBinding({ model: event.target.value || null })} disabled={!models || generating}>
                <option value="">Scegli un modello</option>
                {binding?.model && models && !modelInfo && <option value={binding.model}>{binding.model} (non più disponibile: scegline un altro)</option>}
                {binding?.model && !models && <option value={binding.model}>{binding.model} (catalogo non disponibile)</option>}
                {models?.models.map((model) => <option key={model.id} value={model.id}>{model.label}{model.tier ? ` · ${tierLabels[model.tier]}` : ""}</option>)}
              </select>
            </label>
            {!models && !modelsError && activeStatus === "connected" && <p className="jv-ai__detail" role="status">Caricamento dei modelli di questa connessione…</p>}
            {suggested && <p className="jv-ai__detail">Suggerito per {modes.find((item) => item.id === mode)!.label.toLowerCase()}: {suggested.label} <button type="button" className="jv-ai__link" disabled={generating} onClick={() => void updateBinding({ model: suggested.id })}>Usa</button></p>}
            {efforts.length > 0 && <label>Ragionamento
              <select value={binding?.reasoningEffort ?? ""} onChange={(event) => void updateBinding({ reasoningEffort: (event.target.value || null) as AiReasoningEffort | null })} disabled={generating}>
                <option value="">Predefinito del modello</option>
                {efforts.map((effort) => <option key={effort} value={effort}>{effortLabels[effort]}</option>)}
              </select>
            </label>}
            {modelsError && <p className="jv-ai__detail">{modelsError}</p>}
            <label>Strategia
              <select value={strategic?.mode ?? ""} disabled={generating} aria-describedby="jarvis-strategic-hint"
                onChange={(event) => setStrategic(event.target.value ? { mode: event.target.value as StrategicMode, perspectives: strategic?.perspectives ?? [], analysisId: strategic?.analysisId ?? null } : null)}>
                <option value="">Conversazione normale</option>
                {(Object.keys(strategicModeLabels) as StrategicMode[]).map((id) => <option key={id} value={id}>{strategicModeLabels[id].label}</option>)}
              </select>
            </label>
            {strategic && <details className="jv-strategic__lenses">
              <summary>Prospettive ({strategic.perspectives?.length || "automatiche"})</summary>
              {(Object.keys(perspectiveLabels) as StrategicPerspective[]).map((id) => <label key={id} className="jv-ai__check">
                <input type="checkbox" checked={strategic.perspectives?.includes(id) ?? false} disabled={generating}
                  onChange={(event) => setStrategic({ ...strategic, perspectives: event.target.checked ? [...(strategic.perspectives ?? []), id] : (strategic.perspectives ?? []).filter((item) => item !== id) })} />
                {perspectiveLabels[id]}
              </label>)}
            </details>}
            {strategic && <p id="jarvis-strategic-hint" className="jv-ai__detail">{strategicModeLabels[strategic.mode].hint}. Un solo JARVIS, una sola risposta: le prospettive sono sezioni della stessa risposta.{strategic.analysisId ? " Collegata a un'analisi guidata." : ""}</p>}
          </details></div>
            <div className="jv-ai__history" aria-label="Cronologia conversazioni">
              <button type="button" className="jv-ai__new" onClick={() => void newConversation().catch((error) => setNotice(errorText(error)))}>+ Nuova</button>
              <label className="jv-ai__history-search"><span className="sr-only">Cerca nelle conversazioni</span><input type="search" value={conversationQuery} onChange={(event) => { setConversationQuery(event.target.value); setConversationMatches([]); }} placeholder="Cerca nella cronologia" /></label>
              {conversationQuery.trim() && <ul aria-label="Passaggi trovati">{conversationMatches.filter(m => conversations.some(c=>c.id===m.conversationId && c.connectionId===activeId)).map((match) => <li key={match.messageId}><button type="button" onClick={() => void openConversation(match.conversationId, match.messageId)}><span>{match.title}</span><small>{match.excerpt}</small></button></li>)}</ul>}
              <ul>
                {conversations.filter(c => !c.messageCount || c.connectionId === activeId).map((item) => (
                  <li key={item.id}>
                    <button type="button" aria-current={conversation?.id === item.id} onClick={() => void openConversation(item.id)}>
                      <span>{item.title}</span>
                      <small>{new Date(item.updatedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}{item.generating || run?.conversationId === item.id ? " · risposta in corso" : ""}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            </aside>
            <section className="jv-ai__thread" aria-label="Conversazione">
              {conversation && <ConversationTitle conversation={conversation} onChange={(next) => { setConversation((value) => value && value.id === next.id ? { ...value, title: next.title } : value); void refreshConversations(); }} onDeleted={() => { setConversation(null); void refreshConversations(); }} busy={viewGenerating} onError={setNotice} />}
              <ol ref={threadRef} onScroll={e=>{
                const el=e.currentTarget;
                follow.current = el.scrollHeight-el.scrollTop-el.clientHeight < 48;
                setAway(!follow.current);
              }}>
                {conversation?.hasEarlier && <li className="jv-ai__earlier"><button type="button" onClick={() => void loadEarlier()} disabled={loadingEarlier}>{loadingEarlier ? "Caricamento…" : "Messaggi precedenti"}</button></li>}
                {!thread.length && !viewRun && <li className="jv-welcome"><div className="jv-pulse" aria-hidden="true"/>
                  <strong>{active ? "Da dove iniziamo?" : "Scegli una connessione"}</strong>
                  {active ? <><small>{providerNames[active.provider]} · {binding?.model ?? "Seleziona un modello"}</small>
                  <button type="button" onClick={()=>setDraft("Quali missioni aperte ho in Università?")}>Missioni aperte in Università</button></> :
                  <button type="button" onClick={()=>setSection("accounts")}>Gestisci connessioni</button>}
                </li>}
                {thread.map((message) => <MessageItem key={message.id} message={message} onRemembered={() => setNotice(undefined)}
                  streamingText={viewRun && message.id === viewRun.messageId ? viewRun.text : null}
                  usage={usage?.messageId === message.id && !viewRun ? usage : null} />)}
                {viewRun?.phase === "sending" && <li className="jv-ai__message" data-role="user" data-status="sending">
                  <p className="jv-ai__who">Tu</p><p className="jv-ai__text">{viewRun.content}</p><p className="jv-ai__flag">Invio…</p>
                </li>}
              </ol>
              {away && <button type="button" className="jv-latest" onClick={()=>{follow.current=true;setAway(false);if(threadRef.current)threadRef.current.scrollTop=threadRef.current.scrollHeight;}}>↓ Ultima risposta</button>}
              {mismatch && <p role="alert">Chat di un’altra connessione. Apri una nuova chat per continuare.</p>}
              {conflict && conflict.conversationId === conversation?.id && <div className="jv-ai__decision" role="alert">
                <strong>La selezione è cambiata</strong>
                <p>Il messaggio non è stato inviato. Ora risponderebbe «{conflict.selection.label}» con {conflict.selection.model ?? "nessun modello"}{conflict.selection.reasoningEffort ? ` (ragionamento ${effortLabels[conflict.selection.reasoningEffort].toLowerCase()})` : ""}.</p>
                <div className="jv-ai__actions">
                  <button type="button" disabled={!conflict.selection.model || Boolean(run)} onClick={confirmConflict}>Invia con questa selezione</button>
                  <button type="button" onClick={() => setConflict(null)}>Lascia nella bozza</button>
                </div>
              </div>}
              {uncertain && uncertain.conversationId === conversation?.id && <div className="jv-ai__decision" role="alert">
                <strong>Invio non confermato</strong>
                <p>Non risulta che il messaggio sia arrivato. «Riprova» ripresenta lo stesso invio: se era già arrivato non verrà duplicato.</p>
                <div className="jv-ai__actions">
                  <button type="button" disabled={Boolean(run)} onClick={retryUncertain}>Riprova</button>
                  <button type="button" onClick={() => { pendingSends.clear(uncertain.idempotencyKey); setUncertain(null); }}>Lascia nella bozza</button>
                </div>
              </div>}
              {conversation && !mismatch && <AgentExperience key={conversation.id} conversationId={conversation.id} events={agentEvents.conversationId === conversation.id ? agentEvents.events : []} refreshKey={proposalRefreshKey} onOpenMission={onOpenMission} />}
              {busyElsewhere && <p className="jv-ai__detail jv-ai__elsewhere">Una risposta è in corso in un'altra chat. <button type="button" className="jv-ai__link" onClick={() => void openConversation(busyElsewhere.conversationId)}>Apri</button></p>}
              <form className="jv-ai__composer" onSubmit={(event) => void send(event)}>
                <label className="sr-only" htmlFor="jarvis-ai-input">Messaggio per JARVIS</label>
                <textarea id="jarvis-ai-input" value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={20000}
                  placeholder={active ? "Scrivi a JARVIS… (Invio per inviare, Maiusc+Invio per andare a capo)" : "Collega un account per scrivere a JARVIS"} disabled={!active || switching || mismatch}
                  onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
                {viewGenerating
                  ? <button type="button" onClick={() => void cancel()} disabled={viewRun?.stopRequested}>{viewRun?.stopRequested ? "Interruzione…" : "Interrompi"}</button>
                  : <button type="submit" disabled={!draft.trim() || !ready.canSend || !binding?.model || switching || mismatch || Boolean(run) || Boolean(conflict)}>Invia</button>}
              </form>
            </section>
          </div>
        </div>
      )}
      <Suspense fallback={<p role="status">Caricamento…</p>}>
      {section === "strategy" && <StrategicAdvisor onAsk={(nextMode, text) => { setStrategic({ mode: nextMode, perspectives: [], analysisId: null }); setConversation(null); setDraft(text); setSection("chat"); }} />}
      {section === "briefing" && <Briefing connectionId={active?.id ?? null} mode={mode} onOpenMission={onOpenMission} />}
      {section === "imports" && <Bridge connectionId={active?.id ?? null} simulated={status?.environment === "demo" || status?.environment === "test"} onAskJarvis={(content, title) => void askInNewConversation(content, title)} onOpenPermissions={() => setSection("permissions")} />}
      {section === "permissions" && <Permissions connections={status?.connections ?? []} />}
      {section === "accounts" && <Accounts status={status} onChanged={refreshStatus} onError={setNotice} />}
      {section === "memory" && <MemoryCenter connectionId={active?.id ?? null} onOpenConversation={(id, messageId) => void openConversation(id, messageId)} />}
      </Suspense>
      {section === "usage" && <Usage status={status} mode={mode} />}
      {section === "settings" && <Settings status={status} onChanged={refreshStatus} onError={setNotice} />}
    </div>
  );
}

/** Connessione a cui appartiene una conversazione (la prima risposta), anche se la pagina caricata non la contiene. */
function conversationConnection(conversation: AiConversation): string | null {
  return conversation.connectionId ?? conversation.messages.find((message) => message.role === "assistant")?.connectionId ?? null;
}

function ConversationTitle({ conversation, onChange, onDeleted, busy, onError }: {
  conversation: AiConversation; onChange: (next: AiConversation) => void; onDeleted: () => void; busy: boolean; onError: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  async function rename(event: FormEvent) {
    event.preventDefault();
    try { onChange(await aiRequest<AiConversation>(`/ai/conversations/${conversation.id}`, { method: "PATCH", body: JSON.stringify({ title }) })); setEditing(false); }
    catch (error) { onError(errorText(error)); }
  }
  async function remove() {
    if (!window.confirm(`Eliminare «${conversation.title}» dalla cronologia? I messaggi restano archiviati in PostgreSQL.`)) return;
    try { await aiRequest(`/ai/conversations/${conversation.id}`, { method: "DELETE" }); onDeleted(); } catch (error) { onError(errorText(error)); }
  }
  if (editing) {
    return (
      <form className="jv-ai__title" onSubmit={(event) => void rename(event)}>
        <label className="sr-only" htmlFor="jarvis-ai-title">Titolo</label>
        <input id="jarvis-ai-title" value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} />
        <button type="submit">Salva</button>
        <button type="button" onClick={() => setEditing(false)}>Annulla</button>
      </form>
    );
  }
  return (
    <div className="jv-ai__title">
      <h3>{conversation.title}</h3>
      <button type="button" onClick={() => { setTitle(conversation.title); setEditing(true); }}>Rinomina</button>
      <button type="button" onClick={() => void remove()} disabled={busy}>Elimina</button>
    </div>
  );
}

const messageStatus: Partial<Record<AiMessage["status"], string>> = {
  partial: "Risposta parziale",
  failed: "Non completata",
  cancelled: "Interrotta",
  pending: "Ricevuto · in attesa di JARVIS",
  streaming: "Risposta in corso",
};

function MessageItem({ message, streamingText, usage, onRemembered }: { message: AiMessage; streamingText: string | null; usage: RunUsage | null; onRemembered: () => void }) {
  const content = streamingText ?? message.content;
  const live = streamingText !== null || message.status === "pending" || message.status === "streaming";
  const [remember, setRemember] = useState<{ text: string; kind: MemoryKind } | null>(null);
  const [remembered, setRemembered] = useState<string>();
  async function propose(event: FormEvent) {
    event.preventDefault();
    if (!remember?.text.trim()) return;
    try {
      await aiRequest("/memory/proposals", json({ kind: remember.kind, content: remember.text.trim(), sourceMessageId: message.id }));
      setRemember(null); setRemembered("Suggerimento creato: valutalo in Memoria. Finché non lo accetti JARVIS non lo usa."); onRemembered();
    } catch (error) { setRemembered(errorText(error)); }
  }
  return (
    <li id={`jarvis-message-${message.id}`} className="jv-ai__message" data-role={message.role} data-status={message.status} aria-busy={live || undefined}>
      <p className="jv-ai__who">{message.role === "user" ? "Tu" : "JARVIS"}
        {message.role === "assistant" && message.model && <small> · {message.model}{message.reasoningEffort ? ` · ragionamento ${effortLabels[message.reasoningEffort].toLowerCase()}` : ""} · {message.connectionLabel}</small>}
      </p>
      {message.role === "assistant"
        ? content ? <RichText text={content} /> : live ? <p className="jv-ai__text jv-ai__waiting">{message.status === "pending" && !streamingText ? "In attesa della risposta…" : "…"}</p> : null
        : <p className="jv-ai__text">{content}</p>}
      {messageStatus[message.status] && !(live && content) && <p className="jv-ai__flag">{messageStatus[message.status]}{message.errorMessage ? ` · ${message.errorMessage}` : ""}</p>}
      {usage && <p className="jv-ai__usage">{usage.inputTokens === null && usage.outputTokens === null ? "Token: non forniti da questa connessione"
        : `Token ${usage.measured ? "misurati" : "parzialmente misurati"}: ${formatTokens(usage.inputTokens ?? 0)} in / ${formatTokens(usage.outputTokens ?? 0)} out`}{usage.estimatedCostUsd !== null ? ` · costo stimato ${formatUsd(usage.estimatedCostUsd)}` : ""}</p>}
      {message.role === "user" && message.status === "completed" && !remember && <button type="button" className="jv-ai__link jv-ai__remember" onClick={() => { setRemembered(undefined); setRemember({ text: message.content.slice(0, 4000), kind: "fact" }); }}>Suggerisci come ricordo</button>}
      {remember && <form className="jv-ai__remember-form" onSubmit={(event) => void propose(event)}>
        <label>Ricordo suggerito<textarea value={remember.text} maxLength={4000} rows={2} onChange={(event) => setRemember({ ...remember, text: event.target.value })} /></label>
        <label>Tipo <select value={remember.kind} onChange={(event) => setRemember({ ...remember, kind: event.target.value as MemoryKind })}>
          {Object.entries(memoryKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <div className="jv-ai__actions"><button type="submit" disabled={!remember.text.trim()}>Aggiungi ai suggerimenti</button><button type="button" onClick={() => setRemember(null)}>Annulla</button></div>
      </form>}
      {remembered && <p className="jv-ai__detail" role="status">{remembered}</p>}
    </li>
  );
}

function Accounts({ status, onChanged, onError }: { status?: AiStatusResponse; onChanged: () => Promise<void>; onError: (text: string) => void }) {
  const [label, setLabel] = useState("");
  const [attempt, setAttempt] = useState<AiAuthAttempt | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiLabel, setApiLabel] = useState("");
  const apiProvider = status?.providers.find((provider) => provider.id === "openai-api");
  const hasChatGpt = status?.providers.some((provider) => provider.id === "openai-chatgpt-plan");
  const hasMock = status?.providers.some((provider) => provider.id === "mock");

  useEffect(() => {
    if (!attempt || attempt.state !== "waiting") return;
    const timer = setInterval(() => {
      void aiRequest<AiAuthAttempt>(`/ai/auth/attempts/${attempt.id}`).then((next) => {
        setAttempt(next);
        if (next.state !== "waiting") void onChanged();
      }, () => undefined);
    }, 1500);
    return () => clearInterval(timer);
  }, [attempt, onChanged]);

  /** La finestra si apre subito (gesto dell'utente); poi passa dal redirect locale al consenso OpenAI. */
  async function login(connectionId?: string) {
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    try {
      const next = connectionId
        ? await aiRequest<AiAuthAttempt>(`/ai/connections/${connectionId}/reauth`, json({}))
        : await aiRequest<AiAuthAttempt>("/ai/connections/chatgpt/login", json({ label: label.trim() || undefined }));
      setAttempt(next);
      if (popup) popup.location.href = `/api${next.startPath}`;
      else window.open(`/api${next.startPath}`, "_blank", "noopener");
      await onChanged();
    } catch (error) { popup?.close(); onError(errorText(error)); }
  }

  async function act(path: string, init: RequestInit, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      const result = await aiRequest<{ revoked?: boolean } | undefined>(path, init);
      if (result && result.revoked === false) onError("Revoca non confermata da OpenAI: puoi scollegare l'app anche dalle impostazioni di ChatGPT.");
      await onChanged();
    } catch (error) { onError(errorText(error)); }
  }

  return (
    <div className="jv-ai__panel">
      <ul className="jv-ai__accounts">
        {status?.connections.map((connection) => <AccountRow key={connection.id} connection={connection} onLogin={login} onAct={act} />)}
        {!status?.connections.length && <li className="jv-ai__empty">Nessun account collegato.</li>}
      </ul>
      {hasChatGpt && (
        <fieldset className="jv-ai__box">
          <legend>Accesso ChatGPT · richiede abilitazione</legend>
          <p>L’accesso richiede l’autorizzazione diretta di OpenAI per questa app. L’abbonamento da solo non la garantisce.</p>
          <label>Etichetta <input value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Account ChatGPT" /></label>
          <button type="button" onClick={() => void login()}>Collega ChatGPT</button>
          {attempt && <p role="status">{attempt.state === "waiting" ? "Autenticazione in corso: completa l'accesso nella finestra OpenAI." : attempt.message}
            {attempt.state === "waiting" && <button type="button" className="jv-ai__link" onClick={() => void aiRequest<AiAuthAttempt>(`/ai/auth/attempts/${attempt.id}/cancel`, json({})).then((next) => { setAttempt(next); void onChanged(); })}>Annulla</button>}</p>}
        </fieldset>
      )}
      {apiProvider && (
        <fieldset className="jv-ai__box" disabled={!apiProvider.enabled}>
          <legend>OpenAI API (a consumo)</legend>
          {!apiProvider.enabled && <p>{apiProvider.disabledReason}</p>}
          <p>Chiave di progetto custodita solo nel backend, cifrata con l'account Windows. Verrà mostrata solo con le ultime 4 cifre.</p>
          <label>Etichetta <input value={apiLabel} maxLength={80} onChange={(event) => setApiLabel(event.target.value)} placeholder="OpenAI API" /></label>
          <label>Chiave di progetto <input type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-…" /></label>
          <button type="button" disabled={!apiKey} onClick={() => void act("/ai/connections", json({ provider: "openai-api", label: apiLabel.trim() || undefined, apiKey })).then(() => setApiKey(""))}>Aggiungi</button>
        </fieldset>
      )}
      {hasMock && (
        <fieldset className="jv-ai__box">
          <legend>Simulatore (solo test/demo)</legend>
          <p>Nessuna AI reale e nessuna richiesta di rete.</p>
          <button type="button" onClick={() => void act("/ai/connections", json({ provider: "mock" }))}>Aggiungi simulatore</button>
        </fieldset>
      )}
    </div>
  );
}

function AccountRow({ connection, onLogin, onAct }: {
  connection: AiConnection; onLogin: (id?: string) => Promise<void>; onAct: (path: string, init: RequestInit, confirmText?: string) => Promise<void>;
}) {
  const [adminKey, setAdminKey] = useState("");
  const [newKey, setNewKey] = useState("");
  const state = panelStatus(connection, false);
  const ready = readiness(connection, Object.values(connection.modes).find((binding) => binding.model)?.model);
  return (
    <li className="jv-ai__account-row">
      <div>
        <strong>{connection.label}</strong> <span className="jv-ai__state" data-state={state.key}><i aria-hidden="true" /> {ready.label}</span>
        <p>{providerNames[connection.provider]}{connection.accountEmail ? ` · ${connection.accountEmail}` : ""}{connection.keyHint ? ` · chiave …${connection.keyHint}` : ""}{connection.active ? " · attiva" : ""}</p>
        {ready.detail && <p className="jv-ai__detail">{ready.detail}</p>}
      </div>
      <div className="jv-ai__actions">
        {!connection.active && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/activate`, json({}))}>Attiva</button>}
        {connection.provider === "openai-chatgpt-plan" && <button type="button" onClick={() => void onLogin(connection.id)}>Riconnetti</button>}
        {connection.status !== "not_connected" && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/disconnect`, json({}), `Scollegare «${connection.label}»? I token vengono revocati e cancellati.`)}>Scollega</button>}
        <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}`, { method: "DELETE" }, `Rimuovere «${connection.label}»? Le conversazioni restano in THE PLAN.`)}>Rimuovi</button>
      </div>
      {connection.provider === "openai-api" && (
        <div className="jv-ai__keys">
          <label>Nuova chiave <input type="password" autoComplete="off" value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="sk-…" /></label>
          <button type="button" disabled={!newKey} onClick={() => void onAct(`/ai/connections/${connection.id}/api-key`, { method: "PUT", body: JSON.stringify({ apiKey: newKey }) }).then(() => setNewKey(""))}>Sostituisci</button>
          <label>Admin key facoltativa (solo lettura costi) <input type="password" autoComplete="off" value={adminKey} onChange={(event) => setAdminKey(event.target.value)} placeholder={connection.hasAdminKey ? "configurata" : "sk-admin-…"} /></label>
          <button type="button" disabled={!adminKey} onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey }) }).then(() => setAdminKey(""))}>Salva</button>
          {connection.hasAdminKey && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey: null }) })}>Rimuovi Admin key</button>}
        </div>
      )}
    </li>
  );
}

const billingUrl = "https://platform.openai.com/settings/organization/billing/overview";

function Usage({ status, mode }: { status?: AiStatusResponse; mode: AiMode }) {
  const [report, setReport] = useState<AiUsageResponse>();
  const [error, setError] = useState<string>();
  const [apiEnabled, setApiEnabled] = useState<boolean | null>(null);
  useEffect(() => { void aiRequest<AiSettings>("/ai/settings").then((next) => setApiEnabled(next.openaiApiEnabled), () => setApiEnabled(null)); }, []);
  const load = useCallback(() => aiRequest<AiUsageResponse>("/ai/usage").then((next) => { setReport(next); setError(undefined); }, (reason) => setError(errorText(reason))), []);
  useEffect(() => { void load(); }, [load]);
  async function refreshCosts(id: string) {
    try { await aiRequest(`/ai/connections/${id}/costs/refresh`, json({})); await load(); } catch (reason) { setError(errorText(reason)); }
  }
  if (error) return <p role="alert" className="jv-ai__alert">{error}</p>;
  if (!report) return <p role="status">Caricamento…</p>;
  return (
    <div className="jv-ai__panel">
      <EconomicSummary status={status} mode={mode} report={report} apiEnabled={apiEnabled} />
      <p className="jv-ai__detail">Misurato = contato da THE PLAN o restituito da OpenAI. Stimato = listino locale {report.priceListUpdatedOn ? `del ${report.priceListUpdatedOn}` : "senza data"}. Confermato = costo registrato da OpenAI (solo con Admin key). Nessun valore qui è un addebito.</p>
      {report.connections.map((item) => (
        <section key={item.connectionId} className="jv-ai__box">
          <h3>{item.label} <small>· {providerNames[item.provider]}</small></h3>
          <table className="jv-ai__table">
            <thead><tr><th scope="col">Voce</th><th scope="col">Misurato</th><th scope="col">Stimato</th><th scope="col">Confermato</th></tr></thead>
            <tbody>
              <tr><th scope="row">Richieste oggi / mese</th><td>{item.requestsToday} / {item.requestsMonth}</td><td>—</td><td>—</td></tr>
              <tr><th scope="row">Token mese (input / output)</th><td>{item.provider === "openai-chatgpt-plan" ? "Non forniti" : `${formatTokens(item.inputTokensMonth)} / ${formatTokens(item.outputTokensMonth)}`}</td><td>—</td><td>—</td></tr>
              <tr><th scope="row">Costo mese</th><td>—</td><td>{item.billing === "openai-api-credit" ? `${formatUsd(item.estimatedCostMonthUsd)} (stima)` : "Incluso nell'abbonamento / nessuno"}</td>
                <td>{item.billing === "openai-api-credit" ? <>{formatUsd(item.recordedCostMonthUsd)}{item.recordedCostCheckedAt ? ` · costo registrato da OpenAI al ${new Date(item.recordedCostCheckedAt).toLocaleString("it-IT")}` : ""}</> : "—"}</td></tr>
              {item.billing === "chatgpt-subscription" && <tr><th scope="row">Quota abbonamento</th><td colSpan={3}>Non disponibile · <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">chatgpt.com/settings/usage</a></td></tr>}
            </tbody>
          </table>
          {item.rateLimit && <p className="jv-ai__detail">Limiti di frequenza: {Object.entries(item.rateLimit).map(([name, value]) => `${name.replace("x-ratelimit-", "")}: ${value}`).join(" · ")}</p>}
          {item.blocked && <p role="alert" className="jv-ai__alert">Bloccata: {item.blocked}</p>}
          {item.warnings.map((warning) => <p key={warning} className="jv-ai__warning">{warning}</p>)}
          {item.billing === "openai-api-credit" && <button type="button" onClick={() => void refreshCosts(item.connectionId)}>Leggi costi registrati (Admin key)</button>}
        </section>
      ))}
      <section className="jv-ai__box">
        <h3>Non disponibili tramite API pubbliche</h3>
        <ul>{report.unavailable.map((item) => <li key={item.label}>{item.label}: Non disponibile · <a href={item.link} target="_blank" rel="noreferrer">apri pagina OpenAI</a></li>)}</ul>
      </section>
      <section className="jv-ai__box">
        <h3>Registro recente</h3>
        <table className="jv-ai__table">
          <thead><tr><th scope="col">Quando</th><th scope="col">Connessione</th><th scope="col">Modello</th><th scope="col">Esito</th><th scope="col">Token misurati</th><th scope="col">Costo stimato</th></tr></thead>
          <tbody>{report.recent.map((row) => (
            <tr key={row.id}><td>{new Date(row.createdAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}</td><td>{row.connectionLabel}</td><td>{row.model}</td><td>{row.outcome}</td>
              <td>{row.inputTokens === null ? "—" : `${formatTokens(row.inputTokens)} / ${formatTokens(row.outputTokens)}`}</td><td>{row.estimatedCostUsd === null ? "—" : formatUsd(row.estimatedCostUsd)}</td></tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}

/**
 * Sprint 05.8 · trasparenza economica: modalità attiva, account, modello, richieste, token misurati e stimati,
 * costo API stimato, soglie e stato delle protezioni. Dove un dato non esiste: «Non disponibile» e il link a OpenAI.
 */
function EconomicSummary({ status, mode, report, apiEnabled }: { status?: AiStatusResponse; mode: AiMode; report: AiUsageResponse; apiEnabled: boolean | null }) {
  const active = status?.connections.find((connection) => connection.active) ?? null;
  const usage = active ? report.connections.find((item) => item.connectionId === active.id) : undefined;
  const kind = !active ? "Nessuna connessione attiva" : active.provider === "mock" ? "Simulatore · nessuna AI reale, nessun costo"
    : active.provider === "openai-chatgpt-plan" ? "Abbonamento ChatGPT (Sign in with ChatGPT) · nessun addebito a consumo da THE PLAN" : "OpenAI API a consumo · credito a pagamento";
  const limits = usage?.limits;
  const configured = limits ? Object.values(limits).filter((value) => value !== null && value !== undefined).length : 0;
  const notAvailable = (link = billingUrl) => <>Non disponibile · <a href={link} target="_blank" rel="noreferrer">apri OpenAI</a></>;
  return (
    <section className="jv-ai__box" aria-label="Riepilogo economico">
      <h3>Riepilogo <small>· connessione attiva</small></h3>
      <table className="jv-ai__table"><tbody>
        <tr><th scope="row">Modalità</th><td>{kind}</td></tr>
        <tr><th scope="row">Modalità API</th><td>{apiEnabled === null ? "Non disponibile" : apiEnabled ? "Abilitata (consuma credito)" : "Disattivata"}</td></tr>
        <tr><th scope="row">Account</th><td>{active ? `${active.label}${active.accountEmail ? ` · ${active.accountEmail}` : ""}` : "—"}</td></tr>
        <tr><th scope="row">Modello ({mode})</th><td>{active?.modes[mode]?.model ?? "Non scelto"}</td></tr>
        <tr><th scope="row">Richieste oggi / mese</th><td>{usage ? `${usage.requestsToday} / ${usage.requestsMonth}` : "—"}</td></tr>
        <tr><th scope="row">Token misurati nel mese</th><td>{!usage ? "—" : usage.inputTokensMonth + usage.outputTokensMonth > 0 ? `${formatTokens(usage.inputTokensMonth)} in / ${formatTokens(usage.outputTokensMonth)} out` : active?.provider === "openai-chatgpt-plan" ? notAvailable("https://chatgpt.com/settings/usage") : "0"}</td></tr>
        <tr><th scope="row">Token stimati</th><td>Non disponibile: THE PLAN non stima i token, mostra solo quelli restituiti dal provider.</td></tr>
        <tr><th scope="row">Costo API stimato nel mese</th><td>{active?.provider !== "openai-api" ? "Nessuno (non a consumo)" : usage?.estimatedCostMonthUsd === null || usage?.estimatedCostMonthUsd === undefined ? <>Non disponibile: listino senza i modelli usati · <a href={billingUrl} target="_blank" rel="noreferrer">Billing OpenAI</a></> : `${formatUsd(usage.estimatedCostMonthUsd)} (stima locale, non un addebito)`}</td></tr>
        <tr><th scope="row">Soglie</th><td>{configured ? `${configured} impostate (Impostazioni)` : "Nessuna soglia impostata"}</td></tr>
        <tr><th scope="row">Protezioni</th><td>{usage?.blocked ? `Bloccata: ${usage.blocked}` : usage?.warnings.length ? `Avvisi attivi: ${usage.warnings.length}` : "Nessun blocco attivo"} · conferma obbligatoria per abilitare l'API · nessun passaggio automatico dall'abbonamento all'API</td></tr>
        <tr><th scope="row">Saldo e fatturazione</th><td>{notAvailable()}</td></tr>
      </tbody></table>
    </section>
  );
}

const limitFields: { key: keyof AiLimits; label: string }[] = [
  { key: "warnRequestsPerDay", label: "Avviso richieste/giorno" },
  { key: "maxRequestsPerDay", label: "Blocco richieste/giorno" },
  { key: "warnTokensPerMonth", label: "Avviso token/mese" },
  { key: "maxTokensPerMonth", label: "Blocco token/mese" },
  { key: "warnEstimatedCostPerMonth", label: "Avviso costo stimato/mese (USD)" },
  { key: "maxEstimatedCostPerMonth", label: "Blocco costo stimato/mese (USD)" },
];

function Settings({ status, onChanged, onError }: { status?: AiStatusResponse; onChanged: () => Promise<void>; onError: (text: string) => void }) {
  const [settings, setSettings] = useState<AiSettings>();
  const [persona, setPersona] = useState<AiPersona>();
  const [personaDraft, setPersonaDraft] = useState("");
  const [prices, setPrices] = useState("");
  const [saved, setSaved] = useState<string>();
  useEffect(() => {
    void aiRequest<AiSettings>("/ai/settings").then((next) => { setSettings(next); setPrices(pricesToText(next)); }, (error) => onError(errorText(error)));
    void aiRequest<AiPersona>("/ai/persona").then((next) => { setPersona(next); setPersonaDraft(next.instructions); }, () => undefined);
  }, [onError]);
  if (!settings) return <p role="status">Caricamento…</p>;

  async function save(body: Partial<AiSettings>, message: string) {
    try { const next = await aiRequest<AiSettings>("/ai/settings", { method: "PUT", body: JSON.stringify(body) }); setSettings(next); setSaved(message); await onChanged(); }
    catch (error) { onError(errorText(error)); }
  }
  async function toggleApi(enabled: boolean) {
    if (enabled && !window.confirm([
      "Abilitare la modalità OpenAI API?",
      "• Ogni richiesta con una chiave API consuma credito a pagamento sul tuo account OpenAI.",
      "• Non esiste alcun passaggio automatico dall'abbonamento ChatGPT all'API.",
      "• Imposta prima le soglie di avviso e blocco e controlla saldo e limiti nella pagina Billing di OpenAI.",
      "• Le stime di THE PLAN usano il listino locale e non sono addebiti.",
      "Confermi di aver verificato queste condizioni?",
    ].join("\n"))) return;
    await save({ openaiApiEnabled: enabled }, enabled ? "Modalità API abilitata." : "Modalità API disattivata.");
  }
  async function savePersona(reset: boolean) {
    try {
      const next = await aiRequest<AiPersona>("/ai/persona", { method: "PUT", body: JSON.stringify({ instructions: reset ? null : personaDraft }) });
      setPersona(next); setPersonaDraft(next.instructions); setSaved("Persona salvata.");
    } catch (error) { onError(errorText(error)); }
  }
  async function savePrices() {
    try { await save({ priceList: textToPrices(prices, settings!.priceList.updatedOn) }, "Listino salvato."); } catch (error) { onError(errorText(error)); }
  }

  return (
    <div className="jv-ai__panel">
      {saved && <p role="status" className="jv-ai__detail">{saved}</p>}
      <fieldset className="jv-ai__box">
        <legend>Modalità OpenAI API</legend>
        <label className="jv-ai__check"><input type="checkbox" checked={settings.openaiApiEnabled} onChange={(event) => void toggleApi(event.target.checked)} /> Abilita la modalità a consumo (disattivata di default)</label>
        <p className="jv-ai__detail">Richiede conferma esplicita delle condizioni. Saldo e fatturazione: <a href={billingUrl} target="_blank" rel="noreferrer">Billing OpenAI</a>.</p>
      </fieldset>
      <fieldset className="jv-ai__box">
        <legend>Persona JARVIS {persona?.isDefault ? "(predefinita)" : "(personalizzata)"}</legend>
        <label className="sr-only" htmlFor="jarvis-persona">Istruzioni della persona</label>
        <textarea id="jarvis-persona" rows={7} value={personaDraft} maxLength={20000} onChange={(event) => setPersonaDraft(event.target.value)} />
        <p className="jv-ai__detail">Inviata a OpenAI come istruzioni con ogni richiesta. Non aggiungere dati personali che non vuoi trasmettere.</p>
        <button type="button" onClick={() => void savePersona(false)}>Salva persona</button>
        <button type="button" onClick={() => void savePersona(true)}>Ripristina predefinita</button>
      </fieldset>
      <fieldset className="jv-ai__box">
        <legend>Listino per le stime (USD per 1M token)</legend>
        <label>Data del listino <input type="date" value={settings.priceList.updatedOn ?? ""} onChange={(event) => setSettings({ ...settings, priceList: { ...settings.priceList, updatedOn: event.target.value || null } })} /></label>
        <label>Una riga per modello: <code>modello input output [input in cache]</code>
          <textarea rows={4} value={prices} onChange={(event) => setPrices(event.target.value)} placeholder="nome-modello 1.25 10 0.125" /></label>
        <button type="button" onClick={() => void savePrices()}>Salva listino</button>
      </fieldset>
      {status?.connections.map((connection) => <LimitsBox key={connection.id} connection={connection} limits={settings.limits[connection.id]} onSave={(limits) => save({ limits: { ...settings.limits, [connection.id]: limits } }, "Soglie salvate.")} />)}
    </div>
  );
}

function LimitsBox({ connection, limits, onSave }: { connection: AiConnection; limits?: AiLimits; onSave: (limits: AiLimits) => Promise<void> }) {
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(limitFields.map(({ key }) => [key, limits?.[key]?.toString() ?? ""])));
  return (
    <fieldset className="jv-ai__box">
      <legend>Soglie · {connection.label}</legend>
      <div className="jv-ai__limits">
        {limitFields.map(({ key, label }) => (
          <label key={key}>{label}<input inputMode="decimal" value={values[key]} onChange={(event) => setValues({ ...values, [key]: event.target.value })} /></label>
        ))}
      </div>
      <button type="button" onClick={() => void onSave(Object.fromEntries(limitFields.map(({ key }) => [key, values[key]?.trim() ? Number(values[key]!.replace(",", ".")) : null])) as unknown as AiLimits)}>Salva soglie</button>
    </fieldset>
  );
}

function pricesToText(settings: AiSettings) {
  return Object.entries(settings.priceList.models).map(([model, price]) => `${model} ${price.input} ${price.output}${price.cachedInput !== undefined ? ` ${price.cachedInput}` : ""}`).join("\n");
}

function textToPrices(text: string, updatedOn: string | null): AiSettings["priceList"] {
  const models: AiSettings["priceList"]["models"] = {};
  for (const line of text.split("\n").map((row) => row.trim()).filter(Boolean)) {
    const [model, input, output, cached] = line.split(/\s+/u);
    const numbers = [input, output, cached].map((value) => value === undefined ? undefined : Number(value.replace(",", ".")));
    if (!model || numbers[0] === undefined || numbers[1] === undefined || numbers.some((value) => value !== undefined && !Number.isFinite(value))) {
      throw new Error(`Riga del listino non valida: «${line}».`);
    }
    models[model] = numbers[2] === undefined ? { input: numbers[0]!, output: numbers[1]! } : { input: numbers[0]!, output: numbers[1]!, cachedInput: numbers[2] };
  }
  return { updatedOn, currency: "USD", models };
}
