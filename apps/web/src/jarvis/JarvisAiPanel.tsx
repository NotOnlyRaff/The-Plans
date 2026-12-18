import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  AiAuthAttempt, AiConnection, AiConversation, AiConversationSummary, AiLimits, AiMessage, AiMode, AiModelList, AiPersona, AiSettings,
  AiStatusResponse, AiUsageResponse,
} from "@the-plan/contracts";
import { aiRequest, announceAiChange, formatTokens, formatUsd, newIdempotencyKey, panelStatus, providerNames, statusLabels, streamMessage } from "./aiClient";
import type { JarvisAgentEvent } from "@the-plan/contracts/jarvis-experience";
import { AgentExperience } from "./AgentExperience";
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

/**
 * Sprint 05.1 · JARVIS nella proiezione «Console Jarvis»: collegamento account, scelta connessione e modello,
 * chat in streaming, cronologia, consumi e impostazioni essenziali. La console circolare resta per i comandi locali.
 */
export function JarvisAiPanel({ onOpenMission, drafts }: { drafts: Map<string,string>; onOpenMission: (taskId: string) => void }) {
  const [status, setStatus] = useState<AiStatusResponse>();
  const [statusError, setStatusError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [mode, setMode] = useState<AiMode>("bilanciata");
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [conversationQuery, setConversationQuery] = useState("");
  const [conversationMatches, setConversationMatches] = useState<{ messageId: string; conversationId: string; title: string; excerpt: string }[]>([]);
  const [targetMessageId, setTargetMessageId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState<{ conversationId: string; text: string } | null>(null);
  const [agentEvents, setAgentEvents] = useState<JarvisAgentEvent[]>([]);
  const [proposalRefreshKey, setProposalRefreshKey] = useState(0);
  const [modelState, setModelState] = useState<{ list: AiModelList | null; error?: string; connectionId: string } | null>(null);
  const [section, setSection] = useState<"chat" | "briefing" | "strategy" | "imports" | "memory" | "permissions" | "accounts" | "usage" | "settings">("chat");
  // Sprint 06.5 · strategic mode of the same JARVIS for the next messages (null = ordinary conversation).
  const [strategic, setStrategic] = useState<StrategicRunOptions | null>(null);
  const [sidebar,setSidebar] = useState(false);
  const [switching,setSwitching] = useState(false);
  const [away,setAway] = useState(false);
  const follow = useRef(true);
  const sending = useRef(false);
  const navigation = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const threadRef = useRef<HTMLOListElement>(null);

  const refreshStatus = useCallback(async () => {
    try { setStatus(await aiRequest<AiStatusResponse>("/ai/status")); setStatusError(undefined); announceAiChange(); }
    catch (error) { setStatusError(errorText(error)); }
  }, []);
  const refreshConversations = useCallback(async () => {
    try { setConversations(await aiRequest<AiConversationSummary[]>("/ai/conversations")); } catch { /* lo stato mostra già l'errore */ }
  }, []);

  useEffect(() => {
    let live = true;
    aiRequest<AiStatusResponse>("/ai/status").then((next) => {
      if (!live) return;
      // The draft map outlives the panel: restore the active connection's draft together with the first status.
      const id = next.connections.find((connection) => connection.active)?.id;
      if (id && drafts.has(id)) setDraft((value) => value || drafts.get(id) || "");
      setStatus(next);
    }, (error) => { if (live) setStatusError(errorText(error)); });
    aiRequest<AiConversationSummary[]>("/ai/conversations").then((next) => { if (live) setConversations(next); }, () => undefined);
    return () => { live = false; abortRef.current?.abort(); };
  }, [drafts]);

  const active = useMemo(() => status?.connections.find((connection) => connection.active) ?? null, [status]);
  const generating = Boolean(streaming) || Boolean(conversation?.generating);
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
    setConversation(null); setTargetMessageId(null); setStrategic(null);
    setConversationQuery(""); setNotice(undefined); setAgentEvents([]);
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
  const current = modelState && modelState.connectionId === activeId && activeStatus === "connected" ? modelState : null;
  const models = current?.list ?? null;
  const modelsError = current?.error;

  async function openConversation(id: string, messageId?: string) {
    const ticket = ++navigation.current;
    try {
      const loaded = await aiRequest<AiConversation>(`/ai/conversations/${id}`);
      if (ticket !== navigation.current) return;
      if (conversation?.id !== id) { setAgentEvents([]); follow.current=true; setAway(false); }
      setTargetMessageId(messageId ?? null);
      setConversation(loaded); setSection("chat"); setSidebar(false);
    }
    catch (error) { setNotice(errorText(error)); }
  }

  // Sprint 06.5 · a Guided Analysis (or another surface) opens the console on its conversation with a strategic mode and a draft.
  useEffect(() => {
    const take = () => {
      const request = takeJarvisRequest();
      if (!request) return;
      setStrategic(request.strategic);
      setDraft(request.draft);
      setSection("chat");
      if (request.conversationId) void aiRequest<AiConversation>(`/ai/conversations/${request.conversationId}`).then(setConversation, (error) => setNotice(errorText(error)));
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

  // Dopo un ricaricamento: se una risposta è ancora in generazione, la cronologia si aggiorna finché non termina.
  const pendingId = conversation?.generating && !streaming ? conversation.id : null;
  useEffect(() => {
    if (!pendingId) return;
    const timer = setInterval(() => { void aiRequest<AiConversation>(`/ai/conversations/${pendingId}`).then(next => setConversation(old => old?.id === pendingId ? next : old), () => undefined); }, 1500);
    return () => clearInterval(timer);
  }, [pendingId]);

  useEffect(() => {
    if (targetMessageId) {
      document.getElementById(`jarvis-message-${targetMessageId}`)?.scrollIntoView({ block: "center" });
      return;
    }
    if (threadRef.current && follow.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [conversation?.messages.length, streaming?.text, targetMessageId]);

  async function newConversation() {
    const created = await aiRequest<AiConversation>("/ai/conversations", json({}));
    setTargetMessageId(null);
    navigation.current++;
    setConversation(created); setAgentEvents([]); setSidebar(false); setAway(false); follow.current=true;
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

  async function sendText(content: string, existing: AiConversation | null) {
    if (!content || existing?.messages.some(m=>m.role==="assistant" && m.connectionId!==activeId) || sending.current || generating || switching || !active || !active.modes[mode].model) return;
    sending.current = true;
    setTargetMessageId(null);
    follow.current=true; setAway(false);
    setNotice(undefined);
    let target = existing;
    try { if (!target) target = await newConversation(); } catch (error) { sending.current=false; setNotice(errorText(error)); return; }
    const conversationId = target.id;
    let partial = "";
    const ticket = ++navigation.current;
    const controller = new AbortController();
    abortRef.current = controller;
    drafts.delete(active.id);
    setStreaming({ conversationId, text: "" });
    setAgentEvents([]);
    setDraft("");
    try {
      await streamMessage(conversationId, { content, idempotencyKey: newIdempotencyKey(), mode, connectionId:active.id, model:active.modes[mode].model ?? undefined, ...(strategic ? { strategic } : {}) }, (streamEvent) => {
        if (ticket !== navigation.current) return;
        if (streamEvent.type === "accepted") {
          setConversation((current) => current && current.id === conversationId
            ? { ...current, messages: [...current.messages, streamEvent.userMessage, streamEvent.assistantMessage], generating: true } : current);
        } else if (streamEvent.type === "delta") {
          partial += streamEvent.text;
          setStreaming((current) => current && { ...current, text: current.text + streamEvent.text });
        } else if (streamEvent.type === "error") {
          if (streamEvent.code !== "cancelled") { setNotice(active.provider === "mock" ? "Simulazione · " + streamEvent.text : streamEvent.text); setDraft(previous => previous || content); }
        } else if (["activity", "sources", "proposal", "usage", "run"].includes(streamEvent.type) && "v" in streamEvent && streamEvent.v === 1) {
          if (streamEvent.type === "activity" && streamEvent.status === "denied") {
            setNotice("Permesso mancante. Controlla lettura e condivisione in Strumenti → Autorizzazioni.");
            setDraft(previous => previous || content);
          }
          setAgentEvents((current) => [...current.slice(-39), streamEvent as JarvisAgentEvent]);
        }
      }, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) { setNotice((active.provider === "mock" ? "Simulazione · " : "") + errorText(error)); setDraft(previous=>previous || content); }
    } finally {
      abortRef.current = null;
      if (ticket === navigation.current) {
        try {
          const loaded = await aiRequest<AiConversation>(`/ai/conversations/${conversationId}`);
          if (ticket === navigation.current) setConversation(loaded);
        } catch {
          setNotice("Risposta non verificata. Controlla la cronologia prima di inviare di nuovo.");
          setConversation(old => old && old.id === conversationId ? { ...old, generating:false, messages: old.messages.map(m=>m.role==="assistant" && ["pending","streaming"].includes(m.status) ? {...m,status:"partial",content:partial} : m) } : old);
        }
      }
      sending.current=false;
      setStreaming(null);
      setProposalRefreshKey((current) => current + 1);
      void refreshConversations();
      void refreshStatus();
    }
  }

  async function cancel() {
    const id = streaming?.conversationId ?? conversation?.id;
    if (!id) return;
    await aiRequest(`/ai/conversations/${id}/abort`, json({})).catch(() => { abortRef.current?.abort(); setNotice("Interruzione non confermata dal servizio."); });
  }

  async function updateBinding(model: string) {
    if (!active) return;
    try {
      await aiRequest(`/ai/connections/${active.id}`, { method: "PATCH", body: JSON.stringify({ modes: { [mode]: { model: model || null } } }) });
      await refreshStatus();
    } catch (error) { setNotice(errorText(error)); }
  }

  async function activate(id: string) {
    if (sending.current || switching) return;
    setSwitching(true);
    try {
      await aiRequest(`/ai/connections/${id}/activate`, json({}));
      await refreshStatus();
    } catch (error) { setNotice(errorText(error)); }
    finally { setSwitching(false); }
  }

  const binding = active?.modes[mode];
  const thread = conversation?.messages ?? [];

  const last = thread.at(-1);
  const mismatch = thread.some(message => message.role === "assistant" && message.connectionId !== activeId);
  const phase = streaming ? streaming.text ? "Risposta in corso" : "In attesa" : last?.status === "cancelled" ? "Interrotta" :
    notice || last?.status === "failed" || last?.status === "partial" ? "Errore" : state.key === "connected" ? "Pronta" : state.label;
  return (
    <div className="jv-ai" data-chat={section==="chat"}>
      <div className="jv-ai__header">
        {section==="chat" ? <button className="jv-toggle" type="button" aria-expanded={sidebar} onClick={()=>setSidebar(!sidebar)}>Chat e account</button> :
          <button type="button" onClick={()=>setSection("chat")}>← Chat</button>}
        <p className="jv-ai__state" data-state={state.key} role="status"><i aria-hidden="true"/>{active?.label ?? "JARVIS"} · {phase}</p>
        <details className="jv-menu" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
          <summary>Strumenti</summary>
      <nav className="jv-ai__tabs" aria-label="Sezioni JARVIS">
        {(["chat", "briefing", "strategy", "imports", "memory", "permissions", "accounts", "usage", "settings"] as const).map((id) => (
          <button key={id} type="button" disabled={generating && id !== "chat"} aria-pressed={section === id} onClick={e => {e.currentTarget.closest("details")!.open=false;setSection(id);setSidebar(false);}}>
            {{ chat: "Chat", briefing: "Briefing", strategy: "Strategia", imports: "Import", memory: "Memoria", permissions: "Autorizzazioni", accounts: "Account", usage: "Consumi", settings: "Impostazioni" }[id]}
          </button>
        ))}
      </nav>


        </details>
      </div>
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
                {status?.connections.map((connection) => <option key={connection.id} value={connection.id}>{connection.label} · {providerNames[connection.provider]} · {statusLabels[connection.status]}</option>)}
              </select>
            </label>
            {active && <small>{providerNames[active.provider]} · {state.label}</small>}
            <button type="button" disabled={generating} onClick={()=>setSection("accounts")}>Gestisci connessioni</button>
            <details><summary>{binding?.model ?? "Scegli un modello"}</summary>
            <div className="jv-ai__modes" role="group" aria-label="Modalità">
              {modes.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id} disabled={generating} onClick={() => setMode(item.id)}>{item.label}</button>)}
            </div>
            <label>Modello
              <select value={binding?.model ?? ""} onChange={(event) => void updateBinding(event.target.value)} disabled={!models || generating}>
                <option value="">Scegli un modello</option>
                {binding?.model && models && !models.models.some((model) => model.id === binding.model) && <option value={binding.model}>{binding.model} (non disponibile)</option>}
                {models?.models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
              </select>
            </label>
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
              <button type="button" className="jv-ai__new" onClick={() => void newConversation().catch((error) => setNotice(errorText(error)))} disabled={generating}>+ Nuova</button>
              <label className="jv-ai__history-search"><span className="sr-only">Cerca nelle conversazioni</span><input type="search" value={conversationQuery} onChange={(event) => { setConversationQuery(event.target.value); setConversationMatches([]); }} placeholder="Cerca nella cronologia" /></label>
              {conversationQuery.trim() && <ul aria-label="Passaggi trovati">{conversationMatches.filter(m => conversations.some(c=>c.id===m.conversationId && c.connectionId===activeId)).map((match) => <li key={match.messageId}><button type="button" disabled={generating} onClick={() => void openConversation(match.conversationId, match.messageId)}><span>{match.title}</span><small>{match.excerpt}</small></button></li>)}</ul>}
              <ul>
                {conversations.filter(c => !c.messageCount || c.connectionId === activeId).map((item) => (
                  <li key={item.id}>
                    <button type="button" aria-current={conversation?.id === item.id} disabled={generating} onClick={() => void openConversation(item.id)}>
                      <span>{item.title}</span>
                      <small>{new Date(item.updatedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}{item.generating ? " · in corso" : ""}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            </aside>
            <section className="jv-ai__thread" aria-label="Conversazione">
              {conversation && <ConversationTitle conversation={conversation} onChange={(next) => { setConversation(next); void refreshConversations(); }} onDeleted={() => { setConversation(null); void refreshConversations(); }} busy={generating} onError={setNotice} />}
              <ol ref={threadRef} aria-live="polite" onScroll={e=>{
                const el=e.currentTarget;
                follow.current = el.scrollHeight-el.scrollTop-el.clientHeight < 48;
                setAway(!follow.current);
              }}>
                {!thread.length && <li className="jv-welcome"><div className="jv-pulse" aria-hidden="true"/>
                  <strong>{active ? "Da dove iniziamo?" : "Scegli una connessione"}</strong>
                  {active ? <><small>{providerNames[active.provider]} · {binding?.model ?? "Seleziona un modello"}</small>
                  <button type="button" onClick={()=>setDraft("Quali missioni aperte ho in Università?")}>Missioni aperte in Università</button></> :
                  <button type="button" disabled={generating} onClick={()=>setSection("accounts")}>Gestisci connessioni</button>}
                </li>}
                {thread.map((message) => <MessageItem key={message.id} message={message} onRemembered={() => setNotice(undefined)} streamingText={streaming && message.role === "assistant" && (message.status === "pending" || message.status === "streaming") ? streaming.text : null} />)}
              </ol>
              {away && <button type="button" className="jv-latest" onClick={()=>{follow.current=true;setAway(false);if(threadRef.current)threadRef.current.scrollTop=threadRef.current.scrollHeight;}}>↓ Ultima risposta</button>}
              {mismatch && <p role="alert">Chat di un’altra connessione. Apri una nuova chat per continuare.</p>}
              {conversation && !mismatch && <AgentExperience key={conversation.id} conversationId={conversation.id} events={agentEvents} refreshKey={proposalRefreshKey} onOpenMission={onOpenMission} />}
              <form className="jv-ai__composer" onSubmit={(event) => void send(event)}>
                <label className="sr-only" htmlFor="jarvis-ai-input">Messaggio per JARVIS</label>
                <textarea id="jarvis-ai-input" value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={20000}
                  placeholder={active ? "Scrivi a JARVIS…" : "Collega un account per scrivere a JARVIS"} disabled={!active || switching || mismatch}
                  onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
                {generating
                  ? <button type="button" onClick={() => void cancel()}>Interrompi</button>
                  : <button type="submit" disabled={!draft.trim() || !active || !binding?.model || switching || mismatch}>Invia</button>}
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
  cancelled: "Annullata",
  pending: "In attesa",
  streaming: "Generazione in corso",
};

function MessageItem({ message, streamingText, onRemembered }: { message: AiMessage; streamingText: string | null; onRemembered: () => void }) {
  const content = streamingText ?? message.content;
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
    <li id={`jarvis-message-${message.id}`} className="jv-ai__message" data-role={message.role} data-status={message.status}>
      <p className="jv-ai__who">{message.role === "user" ? "Tu" : "JARVIS"}
        {message.role === "assistant" && message.model && <small> · {message.model} · {message.connectionLabel}</small>}
      </p>
      <p className="jv-ai__text">{content || (message.status === "pending" || message.status === "streaming" ? "…" : "")}</p>
      {messageStatus[message.status] && streamingText === null && <p className="jv-ai__flag">{messageStatus[message.status]}{message.errorMessage ? ` · ${message.errorMessage}` : ""}</p>}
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
  return (
    <li className="jv-ai__account-row">
      <div>
        <strong>{connection.label}</strong> <span className="jv-ai__state" data-state={state.key}><i aria-hidden="true" /> {state.label}</span>
        <p>{providerNames[connection.provider]}{connection.accountEmail ? ` · ${connection.accountEmail}` : ""}{connection.keyHint ? ` · chiave …${connection.keyHint}` : ""}{connection.active ? " · attiva" : ""}</p>
        {connection.statusDetail && <p className="jv-ai__detail">{connection.statusDetail}</p>}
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
