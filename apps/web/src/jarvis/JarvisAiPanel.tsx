import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, Link2, Plus, RefreshCw, Search, SlidersHorizontal, Square, X } from "lucide-react";
import { JarvisArc } from "./JarvisArc";
import { OpenChatsStrip } from "./OpenChatsStrip";
import { closeChatInStrip, draftKeyFor, loadOpenChats, openChatIn, resolveOpenTabs, saveOpenChats, type OpenChatMap } from "./openChats";
import type {
  AiAbortRequest, AiAbortResult, AiAuthAttempt, AiConnection, AiConversation, AiConversationSummary, AiLimits, AiMessage, AiMode, AiModeBinding,
  AiModelList, AiPersona, AiSelection, AiSettings, AiStatusResponse, AiUsageResponse,
} from "@the-plan/contracts";
import {
  aiRequest, announceAiChange, connectionName, createDeltaBuffer, effortLabels, findAcceptedSend, formatTokens, formatUsd, mergeConversation,
  newIdempotencyKey, openConversationMemory, pendingSends, providerNames, readiness, streamMessage,
  UncertainSend, upsertMessages, type PendingSend, connectionNextStep,
} from "./aiClient";
import { announceMissionChange, RequestError } from "../missions/missionClient";
import type { JarvisAgentEvent, JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionDraftChange, ShownMissionDraft } from "@the-plan/contracts/proposals";
import { AgentExperience } from "./AgentExperience";
import { MissionDraftCard } from "./MissionDraftCard";
import { WorldProposalCard } from "./WorldProposalCard";
import { worldTitle } from "./worldProposal";
import { claimsChange, noChangeText } from "./replyOutcome";
import { shownDrafts } from "./missionDraft";
import { confirmMissionDraft, confirmReviewedProposal, DraftChanged } from "./proposalClient";
import { RichText } from "./RichText";
import type { StrategicMode, StrategicPerspective, StrategicRunOptions } from "@the-plan/contracts/agent";
import { jarvisRequestEvent, takeJarvisRequest } from "./jarvisBridge";
import { perspectiveLabels, strategicModeLabels } from "./strategicLabels";
import { jarvisToolLabels, type JarvisTool, type JarvisToolRequest } from "./jarvisTools";
import { PermissionNeedCard } from "./PermissionNeedCard";
import type { AgentConversationOutcomes, AgentPermissionNeed } from "@the-plan/contracts/agent";
import type { MemoryKind } from "@the-plan/contracts/memory";

const memoryKindLabels: Record<MemoryKind, string> = { fact: "Fatto", preference: "Preferenza", interest: "Interesse", principle: "Principio", decision: "Decisione", habit: "Abitudine", goal: "Obiettivo", other: "Altro" };
// Sprint 05.8 · strumenti secondari caricati solo quando si aprono: la Chat non li scarica.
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
const proposalsPath = (conversationId: string) => `/ai/proposals?limit=30&conversationId=${conversationId}`;
const mark = (name: string, detail?: unknown) => { try { performance.mark(name, detail === undefined ? undefined : { detail }); } catch { /* misure facoltative */ } };

/**
 * Sprint 08 · un invio dalla bozza all'esito. `sending` finché l'API non conferma (`accepted`), poi `waiting` fino al primo
 * testo e `streaming`. Identità stabile: la chiave resta la stessa per ogni nuovo tentativo dello stesso invio.
 */
interface Run {
  conversationId: string;
  /** La connessione con cui la risposta è partita: resta sua anche se nel frattempo si seleziona un altro account. */
  connectionId: string;
  key: string;
  content: string;
  messageId: string | null;
  text: string;
  phase: "sending" | "waiting" | "streaming";
  stopRequested: boolean;
}

interface RunUsage { messageId: string; inputTokens: number | null; outputTokens: number | null; measured: boolean; estimatedCostUsd: number | null }

type Tool = JarvisTool;
const toolLabels = jarvisToolLabels;
/** Sotto questa larghezza la superficie usa proporzioni compatte (telefono o pannello stretto). */
const narrowChat = 760;

/**
 * Sprint 05.1 · JARVIS nel Reattore. Sprint 08 · ciclo di invio esplicito (ricevuto → in attesa → risposta → esito), ripresa dopo
 * ricarica, Interrompi mirato, cambio di vista durante la generazione senza perdere né spostare la risposta.
 * Direction B · Consolle continua: una sola sessione permanente sulla plancia (Chat + Connessioni) con composer stabile,
 * popover account/modello ancorato al campo, striscia orizzontale delle chat aperte e cronologia ricercabile separata.
 */
export function JarvisAiPanel({
  drafts,
  chatTarget,
  connectionsTarget,
  chatActive = true,
  compact = false,
  keyboardOpen = false,
  onShow,
  onFocusChat,
  onOpenMission,
  toolRequest = null,
  onOpenTool,
}: {
  drafts: Map<string, string>;
  /** Superficie permanente della Chat sulla plancia del Reattore. */
  chatTarget: HTMLElement | null;
  /** Corpo della proiezione Connessioni, se aperta sopra la chat. */
  connectionsTarget: HTMLElement | null;
  chatActive?: boolean;
  compact?: boolean;
  keyboardOpen?: boolean;
  onShow: (view: "chat" | "connections") => void;
  onFocusChat?: () => void;
  onOpenMission: (taskId: string) => void;
  /** Sprint 09.4 · strumento chiesto dall'esterno (Dock, riquadro di un permesso mancante). */
  toolRequest?: JarvisToolRequest | null;
  /** Apre uno strumento nella finestra Connessioni, portandola in primo piano. */
  onOpenTool?: (tool: JarvisTool | null, options?: { connectionId?: string | null; highlight?: string[] }) => void;
}) {
  const [status, setStatus] = useState<AiStatusResponse>();
  const [statusError, setStatusError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [connectionsNotice, setConnectionsNotice] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [mode, setMode] = useState<AiMode>("bilanciata");
  const [conversations, setConversations] = useState<AiConversationSummary[]>([]);
  const [conversationQuery, setConversationQuery] = useState("");
  const [conversationMatches, setConversationMatches] = useState<{ messageId: string; conversationId: string; title: string; excerpt: string }[]>([]);
  const [targetMessageId, setTargetMessageId] = useState<string | null>(null);
  const [conversation, setConversation] = useState<AiConversation | null>(null);
  // Sprint 09.0 · il testo non inviato vive solo nella mappa `drafts`, una voce per conversazione o per «nuova chat»
  // di ciascun account; il composer mostra sempre la voce della chat corrente (vedi `currentDraftKey`).
  const [, redrawDraft] = useReducer((value: number) => value + 1, 0);
  const [run, setRunState] = useState<Run | null>(null);
  const [conflict, setConflict] = useState<{ selection: AiSelection; content: string; key: string; conversationId: string; shownDrafts?: ShownMissionDraft[] } | null>(null);
  const [uncertain, setUncertain] = useState<PendingSend | null>(null);
  const [usage, setUsage] = useState<RunUsage | null>(null);
  const [agentEvents, setAgentEvents] = useState<{ conversationId: string; events: JarvisAgentEvent[] }>({ conversationId: "", events: [] });
  const [proposalRefreshKey, setProposalRefreshKey] = useState(0);
  // Sprint 09.4 · permessi mancanti incontrati dalle risposte (dall'audit del server), per messaggio.
  const [outcomes, setOutcomes] = useState<{ conversationId: string; needs: AgentPermissionNeed[] }>({ conversationId: "", needs: [] });
  // Sprint 08.4 · proposte della conversazione mostrata (una lettura per tutte): bozze di missioni nel flusso, le altre in «Attività».
  const [proposalList, setProposalList] = useState<{ conversationId: string; items: JarvisProposal[]; unavailable: boolean }>({ conversationId: "", items: [], unavailable: false });
  const [draftChanges, setDraftChanges] = useState<Record<string, MissionDraftChange>>({});
  const [draftBusy, setDraftBusy] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<{ id: string; text: string } | null>(null);
  const [modelState, setModelState] = useState<{ list: AiModelList | null; error?: string; connectionId: string } | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [permissionFocus, setPermissionFocus] = useState<{ connectionId: string | null; highlight: string[]; tick: number } | null>(null);
  // Richiesta dall'esterno applicata durante il render (una volta per numero), senza effetti a cascata.
  const [handledToolRequest, setHandledToolRequest] = useState(0);
  if (toolRequest && handledToolRequest !== toolRequest.tick) {
    setHandledToolRequest(toolRequest.tick);
    setConnectionsNotice(undefined);
    setTool(toolRequest.tool);
    setPermissionFocus(toolRequest.tool === "permissions" ? { connectionId: toolRequest.connectionId ?? null, highlight: toolRequest.highlight ?? [], tick: toolRequest.tick } : null);
  }
  // Sprint 06.5 · strategic mode of the same JARVIS for the next messages (null = ordinary conversation).
  const [strategic, setStrategic] = useState<StrategicRunOptions | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [openChatMap, setOpenChatMap] = useState<OpenChatMap>(() => loadOpenChats());
  const [chatWidth, setChatWidth] = useState(0);
  const [chatRoot, setChatRoot] = useState<HTMLDivElement | null>(null);
  const [switching, setSwitching] = useState(false);
  const [away, setAway] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [catalogNote, setCatalogNote] = useState<{ connectionId: string; text: string } | null>(null);
  const follow = useRef(true);
  const runRef = useRef<Run | null>(null);
  const disposed = useRef(false);
  const navigation = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const threadRef = useRef<HTMLOListElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const accountPopoverRef = useRef<HTMLDivElement>(null);
  const historyPopoverRef = useRef<HTMLDivElement>(null);
  const prevChatActiveRef = useRef(false);
  /** L'utente ha chiesto esplicitamente una chat vuota («Nuova chat» o chiusura dell'ultima scheda). */
  const explicitNewRef = useRef(false);
  const conversationsLoadedRef = useRef(false);
  /** Posizione di lettura della conversazione mostrata: sopravvive al passaggio sui moduli sopra la chat. */
  /** Sprint 09.0 · posizione di lettura per conversazione (solo in memoria): passare da A a B e tornare ritrova il punto lasciato. */
  const readingPositions = useRef(new Map<string, { top: number; follow: boolean }>());
  /** Un solo invio alla volta, anche prima che la nuova conversazione esista (doppio Invio o doppio clic). */
  const sendLock = useRef(false);
  const wantComposer = useRef(false);
  /** Riapertura della conversazione ricordata in corso (dopo una ricarica). */
  const restoring = useRef(false);
  /** Conversazione mostrata, per scartare letture arrivate dopo un cambio di chat. */
  const shownConversation = useRef<string | null>(null);
  /** Primo messaggio visibile prima di un aggiornamento delle bozze: la lettura resta dov'era se una scheda cambia sopra. */
  const readingAnchor = useRef<{ id: string; offset: number } | null>(null);
  /** Bozza appena creata dal pulsante: «Apri missione» riceve il fuoco. */
  const focusDraft = useRef<string | null>(null);
  const openButtons = useRef(new Map<string, HTMLButtonElement>());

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
    saveOpenChats(openChatMap);
  }, [openChatMap]);

  /** Porta in primo piano la Chat; su desktop riporta il cursore nel composer appena pronta. */
  const showChat = useCallback((focus = true) => {
    if (focus && !compact) wantComposer.current = true;
    onShow("chat");
  }, [compact, onShow]);

  // Sprint 09.0 · il cursore arriva nel composer appena il campo è attivo: alla prima apertura lo stato dell'account arriva
  // dopo la chat, quindi la richiesta resta in attesa finché il campo non si abilita. Un'apertura automatica (ingresso nel
  // Reattore) rinuncia se nel frattempo l'utente ha portato il fuoco su un modulo, sul Dock o in un dialogo.
  const entryFocus = useRef(false);
  useEffect(() => {
    if ((!wantComposer.current && !entryFocus.current) || !chatTarget || !chatActive) return;
    const frame = requestAnimationFrame(() => {
      const input = composerRef.current;
      if (!input || input.disabled) return;
      const elsewhere = document.querySelector("dialog[open]")
        || document.activeElement?.closest("[data-projection], .cc-dock, [data-jv-popover], .cc-topbar");
      if (wantComposer.current || !elsewhere) input.focus({ preventScroll: true });
      wantComposer.current = false;
      entryFocus.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [chatTarget, chatActive, status, switching, conversation?.id]);

  // Su desktop, ogni volta che la chat torna in primo piano (apertura del Reattore), il campo è subito pronto da tastiera.
  // Su telefono non forziamo il focus per lasciare visibile la scena finché l'utente non tocca il campo.
  useEffect(() => {
    const wasActive = prevChatActiveRef.current;
    prevChatActiveRef.current = chatActive;
    if (!chatActive) { entryFocus.current = false; return; }
    if (wasActive || compact) return;
    entryFocus.current = true;
    const frame = requestAnimationFrame(() => {
      const input = composerRef.current;
      if (!entryFocus.current || !input || input.disabled) return;
      if (!document.querySelector("dialog[open]")) input.focus({ preventScroll: true });
      entryFocus.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [chatActive, compact]);

  // Chiusura dei popover Account e Cronologia con clic esterno o Escape senza chiudere il Reattore.
  useEffect(() => {
    if (!accountMenuOpen && !historyOpen) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (accountMenuOpen && !accountPopoverRef.current?.contains(target) && !accountTriggerRef.current?.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (historyOpen && !historyPopoverRef.current?.contains(target) && !historyButtonRef.current?.contains(target)) {
        setHistoryOpen(false);
      }
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (accountMenuOpen) {
        event.preventDefault();
        event.stopPropagation();
        setAccountMenuOpen(false);
        requestAnimationFrame(() => accountTriggerRef.current?.focus({ preventScroll: true }));
      } else if (historyOpen) {
        event.preventDefault();
        event.stopPropagation();
        setHistoryOpen(false);
        requestAnimationFrame(() => historyButtonRef.current?.focus({ preventScroll: true }));
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [accountMenuOpen, historyOpen]);

  useEffect(() => {
    let live = true;
    disposed.current = false;
    aiRequest<AiStatusResponse>("/ai/status").then((next) => {
      if (!live) return;
      setStatus(next);
    }, (error) => { if (live) setStatusError(errorText(error)); });
    aiRequest<AiConversationSummary[]>("/ai/conversations").then((next) => {
      if (!live) return;
      conversationsLoadedRef.current = true;
      setConversations(next);
    }, () => { conversationsLoadedRef.current = true; });
    // Chiudere la sessione chiude solo il canale verso il browser: la generazione prosegue nell'API e viene salvata.
    return () => { live = false; disposed.current = true; abortRef.current?.abort(); };
  }, [drafts]);

  // Sprint 08 · dopo una ricarica: riapre l'ultima conversazione e riconcilia un invio di cui non si conosce l'esito.
  useEffect(() => {
    const pending = pendingSends.read();
    const id = pending?.conversationId ?? openConversationMemory.read();
    if (!id) return;
    restoring.current = true;
    let live = true;
    const ticket = navigation.current;
    aiRequest<AiConversation>(conversationPath(id)).then((loaded) => {
      if (!live) return;
      restoring.current = false;
      // Sprint 09.0 · un gesto deliberato arrivato prima della lettura («Nuova chat», un'altra scheda) vince sul ripristino.
      if (ticket === navigation.current && !explicitNewRef.current) setConversation((current) => current ?? loaded);
      if (!pending || pending.conversationId !== loaded.id) return;
      if (findAcceptedSend(loaded, pending)) { pendingSends.clear(pending.idempotencyKey); return; }
      setUncertain(pending);
      // Il testo dell'invio incerto torna nella bozza della sua chat (solo se lì non c'è già altro testo).
      const key = draftKeyFor(null, loaded.id);
      if (!drafts.get(key)?.trim()) { drafts.set(key, pending.content); redrawDraft(); }
    }, () => { if (live) { restoring.current = false; openConversationMemory.write(null); } });
    return () => { live = false; };
  }, [drafts]);

  // Finché la conversazione ricordata non è stata riaperta, una chat ancora vuota non la cancella dalla memoria della scheda
  // (in sviluppo gli effetti partono due volte: senza questo la ricarica riapriva sempre una chat nuova).
  useEffect(() => {
    if (!conversation?.id && restoring.current) return;
    openConversationMemory.write(conversation?.id ?? null);
  }, [conversation?.id]);

  /** Fissa il primo messaggio visibile: dopo l'aggiornamento delle schede la vista viene riallineata su di esso. */
  const captureReadingAnchor = useCallback(() => {
    const list = threadRef.current;
    readingAnchor.current = null;
    if (!list || follow.current) return;
    const top = list.getBoundingClientRect().top;
    for (const item of Array.from(list.children)) {
      if (!item.id.startsWith("jarvis-message-")) continue;
      const rect = item.getBoundingClientRect();
      if (rect.bottom > top + 1) { readingAnchor.current = { id: item.id, offset: rect.top - top }; return; }
    }
  }, []);

  // Sprint 08.4 · proposte della conversazione: alla apertura, dopo ogni risposta, a ogni evento di proposta e quando la scheda
  // torna in primo piano (un'altra finestra può aver aggiornato o creato la bozza).
  const applyProposals = useCallback((conversationId: string, items: JarvisProposal[] | null) => {
    if (shownConversation.current !== conversationId) return;
    if (!items) {
      setProposalList((value) => value.conversationId === conversationId ? { ...value, unavailable: true } : { conversationId, items: [], unavailable: true });
      return;
    }
    captureReadingAnchor();
    setProposalList({ conversationId, items, unavailable: false });
  }, [captureReadingAnchor]);
  const refreshOutcomes = useCallback((conversationId: string) => aiRequest<AgentConversationOutcomes>(`/ai/conversations/${conversationId}/outcomes`)
    .then((next) => { if (shownConversation.current === conversationId) setOutcomes({ conversationId, needs: next.needs }); }, () => undefined), []);
  const refreshProposals = useCallback((conversationId: string) => {
    void refreshOutcomes(conversationId);
    return aiRequest<JarvisProposal[]>(proposalsPath(conversationId))
      .then((items) => applyProposals(conversationId, items), () => applyProposals(conversationId, null));
  }, [applyProposals, refreshOutcomes]);
  const shownId = conversation?.id ?? null;
  useEffect(() => {
    if (!shownId) return;
    shownConversation.current = shownId;
    void aiRequest<JarvisProposal[]>(proposalsPath(shownId)).then((items) => applyProposals(shownId, items), () => applyProposals(shownId, null));
    void refreshOutcomes(shownId);
  }, [shownId, proposalRefreshKey, applyProposals, refreshOutcomes]);
  // Tornando alla chat (per esempio dopo aver concesso un permesso) i riquadri si aggiornano.
  useEffect(() => {
    if (chatActive && shownId) void refreshOutcomes(shownId);
  }, [chatActive, shownId, refreshOutcomes]);
  useEffect(() => {
    if (!shownId) return;
    const onVisible = () => { if (document.visibilityState === "visible") void refreshProposals(shownId); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.removeEventListener("focus", onVisible); document.removeEventListener("visibilitychange", onVisible); };
  }, [shownId, refreshProposals]);
  useLayoutEffect(() => {
    const anchor = readingAnchor.current;
    readingAnchor.current = null;
    const list = threadRef.current;
    if (!anchor || !list || follow.current) return;
    const item = document.getElementById(anchor.id);
    if (!item) return;
    const delta = item.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset;
    if (Math.abs(delta) > 1) list.scrollTop += delta;
  }, [proposalList]);
  // Una bozza nuova, una nuova revisione o un esito mentre si segue la conversazione: la scheda si vede dall'intestazione
  // (stato, missione, mondo). Se non entra tutta, la vista si ferma sul suo inizio invece che in fondo.
  const seenDrafts = useRef<{ conversationId: string; keys: Set<string> }>({ conversationId: "", keys: new Set() });
  useLayoutEffect(() => {
    const drafts = proposalList.items.filter((item) => item.kind === "missions" || item.kind === "world");
    const keys = new Set(drafts.map((item) => `${item.id}:${item.revision}:${item.status}`));
    const previous = seenDrafts.current;
    seenDrafts.current = { conversationId: proposalList.conversationId, keys };
    const list = threadRef.current;
    if (!list || previous.conversationId !== proposalList.conversationId || !follow.current) return;
    const fresh = drafts.find((item) => !previous.keys.has(`${item.id}:${item.revision}:${item.status}`));
    const card = fresh ? document.getElementById(`jarvis-draft-${fresh.id}`) : null;
    if (!card) return;
    const top = card.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 8;
    const bottom = list.scrollHeight - list.clientHeight;
    if (top >= bottom) { list.scrollTop = bottom; return; }
    follow.current = false;
    list.scrollTop = Math.max(0, top);
    setAway(true);
  }, [proposalList]);

  // Dopo una creazione dal pulsante il fuoco va su «Apri missione» della stessa scheda.
  useEffect(() => {
    const id = focusDraft.current;
    const button = id ? openButtons.current.get(id) : undefined;
    if (!id || !button) return;
    focusDraft.current = null;
    button.focus();
  });

  const proposals = useMemo(() => proposalList.conversationId === shownId ? proposalList.items : [], [proposalList, shownId]);
  const replaceProposal = useCallback((next: JarvisProposal) => {
    captureReadingAnchor();
    setProposalList((value) => ({ ...value, items: value.items.map((item) => item.id === next.id
      ? { ...item, ...next, anchorMessageId: next.anchorMessageId ?? item.anchorMessageId, conversationId: next.conversationId ?? item.conversationId }
      : item) }));
  }, [captureReadingAnchor]);

  const active = useMemo(() => status?.connections.find((connection) => connection.active) ?? null, [status]);
  /** Sprint 09.0 · identità degli account ancora in arrivo: distinta da «nessun account» per evitare il lampo «Collega un account». */
  const statusLoading = !status && !statusError;
  const viewRun = run && run.conversationId === conversation?.id ? run : null;
  const viewGenerating = Boolean(viewRun) || Boolean(conversation?.generating);

  // Elenco modelli della connessione attiva; si ricarica al cambio account.
  const activeId = active?.id;
  const activeStatus = active?.status;
  const currentDraftKey = draftKeyFor(activeId, conversation?.id);
  // Sprint 09.0 · il testo mostrato è sempre quello della chiave corrente: cambiare chat o account non può più copiare
  // la bozza di una chat (o la «nuova chat» di un account) nella chiave di un'altra. Durata: finché il Reattore resta montato.
  const draft = drafts.get(currentDraftKey) ?? "";
  const draftKeyRef = useRef(currentDraftKey);
  useLayoutEffect(() => { draftKeyRef.current = currentDraftKey; }, [currentDraftKey]);
  /** Scrive la bozza di una chat (di default quella mostrata). */
  const writeDraft = useCallback((text: string, key: string = draftKeyRef.current) => {
    if (text) drafts.set(key, text); else drafts.delete(key);
    redrawDraft();
  }, [drafts]);
  /** Riporta un testo non consegnato nella sua chat, senza sovrascrivere quello che l'utente ha scritto lì nel frattempo. */
  function recoverDraft(key: string, content: string) {
    if (drafts.get(key)?.trim()) return;
    writeDraft(content, key);
  }

  // Cambio di account (dal popover, da Connessioni o da una revoca): riprende l'ultima chat dell'account o apre campo vuoto,
  // lasciando qualsiasi risposta già partita attribuita alla sua conversazione originaria.
  const owner = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!status) return;
    const previous = owner.current;
    owner.current = activeId ?? null;
    if (previous === owner.current || previous === undefined) return;
    navigation.current++;
    explicitNewRef.current = false;
    setConversation(null);
    setTargetMessageId(null);
    setStrategic(null);
    setConflict(null);
    setUncertain(null);
    setConversationQuery("");
    setNotice(undefined);
    setAgentEvents({ conversationId: "", events: [] });
    follow.current = true;
    setAway(false);
  }, [status, activeId]);

  // Ripresa automatica dell'ultima chat pertinente all'account selezionato se manca una chat aperta (e non si è chiesta «Nuova chat»).
  useEffect(() => {
    if (!status || !activeId || !conversationsLoadedRef.current) return;
    if (conversation || restoring.current || explicitNewRef.current) return;
    const accountList = conversations.filter((item) => item.messageCount > 0 && item.connectionId === activeId);
    const preferredId = openChatMap[activeId]?.find((id) => accountList.some((item) => item.id === id)) ?? accountList[0]?.id;
    if (!preferredId) return;
    const ticket = ++navigation.current;
    let live = true;
    aiRequest<AiConversation>(conversationPath(preferredId)).then((loaded) => {
      if (!live || ticket !== navigation.current || explicitNewRef.current) return;
      setConversation(loaded);
      follow.current = true;
      setAway(false);
    }, () => undefined);
    return () => { live = false; };
  }, [status, activeId, conversations, conversation, openChatMap]);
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

  /** Aggiorna il catalogo dei modelli di una connessione (richiesta esplicita, `refresh=1`). */
  async function refreshCatalog(connectionId: string) {
    setCatalogNote({ connectionId, text: "Aggiornamento del catalogo…" });
    try {
      const list = await aiRequest<AiModelList>(`/ai/connections/${connectionId}/models?refresh=1`);
      if (connectionId === activeId) setModelState({ list, connectionId });
      setCatalogNote({ connectionId, text: `Catalogo aggiornato: ${list.models.length} ${list.models.length === 1 ? "modello" : "modelli"}.` });
    } catch (error) {
      setCatalogNote({ connectionId, text: errorText(error) });
      void refreshStatus();
    }
  }

  const openConversation = useCallback(async (id: string, messageId?: string) => {
    explicitNewRef.current = false;
    const ticket = ++navigation.current;
    try {
      const loaded = await aiRequest<AiConversation>(conversationPath(id));
      if (ticket !== navigation.current) return;
      if (shownConversation.current !== id) {
        const saved = readingPositions.current.get(id);
        follow.current = saved?.follow ?? true;
        setAway(saved ? !saved.follow : false);
      }
      setTargetMessageId(messageId ?? null);
      setConversation(loaded);
      setHistoryOpen(false);
      if (activeId) setOpenChatMap((prev) => openChatIn(prev, activeId, loaded.id, conversations));
    } catch (error) { setNotice(errorText(error)); }
  }, [activeId, conversations]);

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

  // Sprint 06.5 · a Guided Analysis (or another surface) opens the chat on its conversation with a strategic mode and a draft.
  useEffect(() => {
    const take = () => {
      const request = takeJarvisRequest();
      if (!request) return;
      setStrategic(request.strategic);
      writeDraft(request.draft, request.conversationId ? draftKeyFor(null, request.conversationId) : undefined);
      wantComposer.current = true;
      if (request.conversationId) void aiRequest<AiConversation>(conversationPath(request.conversationId)).then(setConversation, (error) => setNotice(errorText(error)));
    };
    take();
    const listener = () => requestAnimationFrame(take);
    window.addEventListener(jarvisRequestEvent, listener);
    return () => window.removeEventListener(jarvisRequestEvent, listener);
  }, [writeDraft]);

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

  // Lo streaming non sposta la vista: segue l'ultima risposta solo se l'utente è già in fondo. Riaprendo la Chat si ritrova
  // la posizione di lettura lasciata.
  useLayoutEffect(() => {
    const list = threadRef.current;
    if (!list) return;
    if (targetMessageId) {
      document.getElementById(`jarvis-message-${targetMessageId}`)?.scrollIntoView({ block: "center" });
      return;
    }
    if (follow.current) list.scrollTop = list.scrollHeight;
    else {
      const saved = conversation?.id ? readingPositions.current.get(conversation.id) : undefined;
      if (saved) list.scrollTop = saved.top;
    }
  }, [conversation?.id, conversation?.messages.length, viewRun?.text, viewRun?.phase, targetMessageId, chatTarget]);

  // Larghezza della chat (non della finestra): una tab stretta su desktop si comporta come il telefono.
  useEffect(() => {
    if (!chatRoot) return;
    const observer = new ResizeObserver(([entry]) => { if (entry) setChatWidth(Math.round(entry.contentRect.width)); });
    observer.observe(chatRoot);
    return () => observer.disconnect();
  }, [chatRoot]);
  const narrow = compact || (chatWidth > 0 && chatWidth < narrowChat);

  // Il composer cresce con il testo fino a un limite, poi scorre: la conversazione resta visibile sopra.
  useLayoutEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight, keyboardOpen ? 104 : narrow ? 132 : 188)}px`;
  }, [draft, chatTarget, narrow, keyboardOpen]);

  // Attività, fonti e proposte arrivano dopo il testo: se si sta seguendo l'ultima risposta, restano in vista.
  const followGrowth = useCallback((element: HTMLLIElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => { if (follow.current && threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight; });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const toggleHistory = useCallback(() => {
    setAccountMenuOpen(false);
    setHistoryOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => historyPopoverRef.current?.querySelector<HTMLInputElement>("input[type='search']")?.focus({ preventScroll: true }));
      }
      return next;
    });
  }, []);

  const closeHistory = useCallback(() => {
    setHistoryOpen(false);
    requestAnimationFrame(() => historyButtonRef.current?.focus({ preventScroll: true }));
  }, []);

  function toLatest() {
    follow.current = true; setAway(false); setTargetMessageId(null);
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }

  /** Apre un campo vuoto pronto per una nuova conversazione (senza duplicare record finché non si invia). */
  const startFreshChat = useCallback(() => {
    navigation.current++;
    explicitNewRef.current = true;
    setTargetMessageId(null);
    setConversation(null);
    setHistoryOpen(false);
    setAway(false);
    follow.current = true;
    if (!compact) {
      requestAnimationFrame(() => composerRef.current?.focus({ preventScroll: true }));
    }
  }, [compact]);

  async function newConversation() {
    const ticket = ++navigation.current;
    explicitNewRef.current = false;
    const created = await aiRequest<AiConversation>("/ai/conversations", json({}));
    void refreshConversations();
    // Un invio partito nel frattempo resta nella conversazione mostrata: la nuova chat non la sostituisce.
    if (ticket !== navigation.current) return created;
    setTargetMessageId(null);
    setConversation(created);
    setHistoryOpen(false);
    setAway(false);
    follow.current = true;
    if (activeId) setOpenChatMap((prev) => openChatIn(prev, activeId, created.id, conversations));
    return created;
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    // Invio da tastiera: stesse condizioni del pulsante (account pronto, modello scelto, nessun altro invio).
    if (!canSend) return;
    // Solo un messaggio scritto qui porta le bozze mostrate: «crea le missioni» applica esattamente quelle revisioni.
    await sendText(draft.trim(), conversation, undefined, conversation ? shownDrafts(proposals) : undefined);
  }

  /** Chiede a JARVIS in una nuova conversazione con il titolo dato (usato dal Bridge per le proposte da import). */
  async function askInNewConversation(content: string, title: string) {
    try {
      const created = await aiRequest<AiConversation>("/ai/conversations", json({ title: title.slice(0, 160) }));
      setTargetMessageId(null); setConversation(created); showChat(false);
      await sendText(content, created);
    } catch (error) { setConnectionsNotice(errorText(error)); }
  }

  const showConversation = useCallback((conversationId: string, update: (value: AiConversation) => AiConversation) => {
    setConversation((value) => value && value.id === conversationId ? update(value) : value);
  }, []);

  // Sprint 08.4 · una bozza creata o aggiornata da un'altra finestra può ancorarsi a messaggi che questa vista non ha ancora:
  // si rilegge la conversazione (una volta per esito), così la scheda torna accanto alla risposta che la riguarda.
  const syncedDrafts = useRef(new Set<string>());
  const liveRun = Boolean(run && run.conversationId === shownId);
  useEffect(() => {
    if (!shownId || liveRun || proposalList.conversationId !== shownId) return;
    const messages = conversation?.messages ?? [];
    const ids = new Set(messages.map((message) => message.id));
    const newest = messages.at(-1)?.createdAt ?? "";
    const missing = proposalList.items.filter((item) => (item.kind === "missions" || item.kind === "world") && item.anchorMessageId && !ids.has(item.anchorMessageId) && (item.updatedAt ?? "") > newest)
      .map((item) => `${item.id}:${item.revision}:${item.status}`).filter((key) => !syncedDrafts.current.has(key));
    if (!missing.length) return;
    for (const key of missing) syncedDrafts.current.add(key);
    void aiRequest<AiConversation>(conversationPath(shownId)).then((loaded) => showConversation(shownId, (value) => mergeConversation(value, loaded)), () => undefined);
  }, [proposalList, shownId, liveRun, conversation?.messages, showConversation]);

  /**
   * Un invio: la chiave identifica l'intenzione (un nuovo tentativo dopo un esito incerto o un conflitto riusa la stessa).
   * La selezione mostrata (connessione, modello, livello) viaggia con l'invio: se nel frattempo è cambiata l'API rifiuta
   * con la selezione corrente e la vista chiede conferma, senza inviare.
   */
  async function sendText(content: string, existing: AiConversation | null, retry?: { key: string; selection?: AiSelection }, shown?: ShownMissionDraft[]) {
    // Sprint 09.0 · il blocco vale anche mentre si crea la conversazione di una nuova chat, prima che esista la risposta.
    if (sendLock.current) return;
    sendLock.current = true;
    try { await deliver(content, existing, retry, shown); } finally { sendLock.current = false; }
  }

  async function deliver(content: string, existing: AiConversation | null, retry?: { key: string; selection?: AiSelection }, shown?: ShownMissionDraft[]) {
    if (!content || runRef.current || switching || !active) return;
    const connectionId = retry?.selection?.connectionId ?? active.id;
    const model = retry?.selection ? retry.selection.model : active.modes[mode].model;
    const effort = retry?.selection ? retry.selection.reasoningEffort : active.modes[mode].reasoningEffort ?? null;
    if (!model || (existing && conversationConnection(existing) && conversationConnection(existing) !== connectionId)) return;
    setTargetMessageId(null);
    follow.current=true; setAway(false);
    setNotice(undefined); setConflict(null); setUncertain(null); setDraftNotice(null);
    const shownNow = shown?.length && existing ? shown : undefined;
    let target = existing;
    if (target) navigation.current++;
    try { if (!target) target = await newConversation(); } catch (error) { setNotice(errorText(error)); return; }
    const conversationId = target.id;
    const key = retry?.key ?? newIdempotencyKey();
    pendingSends.write({ conversationId, idempotencyKey: key, content, connectionId, startedAt: new Date().toISOString(), ...(shownNow ? { shownDrafts: shownNow } : {}) });
    const controller = new AbortController();
    abortRef.current = controller;
    setRun({ conversationId, connectionId, key, content, messageId: null, text: "", phase: "sending", stopRequested: false });
    setAgentEvents({ conversationId, events: [] });
    setUsage(null);
    const sentKey = draftKeyFor(connectionId, conversationId);
    drafts.delete(draftKeyFor(active.id, existing?.id));
    writeDraft("", sentKey);
    setOpenChatMap((prev) => openChatIn(prev, active.id, conversationId, conversations));
    setAnnouncement("Invio del messaggio…");
    mark("jarvis:send");
    const simulated = active.provider === "mock";
    const buffer = createDeltaBuffer((text) => setRun((value) => ({ ...value, text: value.text + text, phase: "streaming" })));
    let firstDelta = false;
    try {
      await streamMessage(conversationId, { content, idempotencyKey: key, mode, connectionId, model, reasoningEffort: effort, ...(strategic ? { strategic } : {}), ...(shownNow ? { shownDrafts: shownNow } : {}) }, (streamEvent) => {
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
            if (!streamEvent.message?.content) recoverDraft(sentKey, content);
          }
        } else if (["activity", "sources", "proposal", "usage", "run"].includes(streamEvent.type) && "v" in streamEvent && streamEvent.v === 1) {
          const agentEvent = streamEvent as JarvisAgentEvent;
          if (agentEvent.type === "permission_required") {
            const need = agentEvent.need;
            setOutcomes((value) => value.conversationId === conversationId
              ? { conversationId, needs: [...value.needs.filter((item) => !(item.runId === need.runId && item.tool === need.tool)), need] }
              : { conversationId, needs: [need] });
          }
          if (agentEvent.type === "proposal") onProposalEvent(conversationId, agentEvent);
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
        // Sessione chiusa: l'esito resta nell'API; la riapertura lo riconcilia dalla cronologia.
      } else if (error instanceof RequestError && error.details.code === "model_changed" && error.details.current) {
        pendingSends.clear(key);
        setConflict({ selection: error.details.current as AiSelection, content, key, conversationId, ...(shownNow ? { shownDrafts: shownNow } : {}) });
        recoverDraft(sentKey, content);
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
          setUncertain({ conversationId, idempotencyKey: key, content, connectionId, startedAt: pending?.startedAt ?? new Date().toISOString(), ...(shownNow ? { shownDrafts: shownNow } : {}) });
          recoverDraft(sentKey, content);
          setAnnouncement("Esito dell'invio non verificato.");
        }
      } else if (error instanceof UncertainSend) {
        setAnnouncement("Canale interrotto: controllo lo stato della risposta.");
      } else {
        pendingSends.clear(key);
        setNotice((simulated ? "Simulazione · " : "") + errorText(error));
        recoverDraft(sentKey, content);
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

  /** Sprint 08.4 · una bozza creata, aggiornata o applicata durante la risposta: scheda riletta dal server, mondi avvisati. */
  function onProposalEvent(conversationId: string, event: Extract<JarvisAgentEvent, { type: "proposal" }>) {
    if (event.proposal.kind !== "missions") { void refreshProposals(conversationId); return; }
    const change = event.change;
    if (change) setDraftChanges((value) => ({ ...value, [event.proposal.id]: change }));
    if (event.proposal.status === "applied") {
      announceMissionChange();
      setAnnouncement(`Missioni create e verificate dal server: «${event.proposal.title}».`);
    } else if (change) setAnnouncement(`Bozza aggiornata: ${change.summary}`);
    else setAnnouncement(`Bozza pronta: «${event.proposal.title}». Nulla è stato ancora creato.`);
    void refreshProposals(conversationId);
  }

  /** «Crea missione con N sotto-missioni»: stessa operazione del server della frase «crea le missioni». */
  async function createDraft(proposal: JarvisProposal) {
    if (draftBusy) return;
    setDraftBusy(proposal.id); setDraftNotice(null);
    setAnnouncement(`Creazione di «${proposal.title}»…`);
    try {
      const outcome = await confirmMissionDraft(proposal);
      replaceProposal({ ...outcome.proposal, result: outcome.proposal.result ?? outcome.operation.result });
      announceMissionChange();
      setAnnouncement(outcome.already ? "Le missioni erano già state create: nessuna seconda copia." : "Missioni create e verificate dal server.");
      focusDraft.current = proposal.id;
    } catch (error) {
      if (error instanceof DraftChanged) replaceProposal(error.current);
      setDraftNotice({ id: proposal.id, text: error instanceof DraftChanged ? error.message : `${errorText(error)} Nessuna missione è stata dichiarata creata.` });
      setAnnouncement("Missioni non create.");
    } finally {
      setDraftBusy(null);
      if (shownConversation.current) void refreshProposals(shownConversation.current);
    }
  }

  /** Sprint 09.4 · E3 · «Salva in THE BODY»: il pulsante è la conferma esplicita, con revisione e impronta viste. */
  async function confirmWorld(proposal: JarvisProposal) {
    if (draftBusy) return;
    const world = worldTitle(proposal.world?.worldId);
    setDraftBusy(proposal.id); setDraftNotice(null);
    setAnnouncement(`Salvataggio in ${world}…`);
    try {
      await confirmReviewedProposal(proposal, () => true);
      replaceProposal(await aiRequest<JarvisProposal>(`/ai/proposals/${proposal.id}`));
      window.dispatchEvent(new Event("the-plan:data-change"));
      setAnnouncement(`Salvata in ${world} e verificata dal server.`);
    } catch (error) {
      setDraftNotice({ id: proposal.id, text: `${errorText(error)} Nulla è stato dichiarato salvato.` });
      setAnnouncement(`Non salvata in ${world}.`);
    } finally {
      setDraftBusy(null);
      if (shownConversation.current) void refreshProposals(shownConversation.current);
    }
  }

  async function discardDraft(proposal: JarvisProposal) {
    if (draftBusy) return;
    setDraftBusy(proposal.id); setDraftNotice(null);
    try {
      replaceProposal(await aiRequest<JarvisProposal>(`/ai/proposals/${proposal.id}/reject`, json({ revision: proposal.revision })));
      setAnnouncement("Bozza scartata: non è stato creato nulla.");
      composerRef.current?.focus({ preventScroll: true });
    } catch (error) {
      setDraftNotice({ id: proposal.id, text: errorText(error) });
    } finally {
      setDraftBusy(null);
      if (shownConversation.current) void refreshProposals(shownConversation.current);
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
    const current = active.modes[mode];
    const next: AiModeBinding = {
      model: "model" in patch ? (patch.model ?? null) : current.model,
      reasoningEffort: "reasoningEffort" in patch ? (patch.reasoningEffort ?? null) : (current.reasoningEffort ?? null),
    };
    if ("model" in patch && patch.model !== current.model) {
      const info = models?.models.find((item) => item.id === patch.model);
      if (!info?.reasoningEfforts?.length || (next.reasoningEffort && !info.reasoningEfforts.includes(next.reasoningEffort))) {
        next.reasoningEffort = null;
      }
    }
    try {
      await aiRequest(`/ai/connections/${active.id}`, { method: "PATCH", body: JSON.stringify({ modes: { [mode]: next } }) });
      await refreshStatus();
    } catch (error) { setNotice(errorText(error)); }
  }

  /**
   * Seleziona l'account che risponde nella chat. Consentito anche durante una risposta: quella resta nella sua conversazione,
   * con la connessione con cui è partita; la chat passa alla cronologia del nuovo account.
   */
  async function activate(id: string, onError: (text: string) => void = setNotice) {
    if (switching) return false;
    if (id === activeId) return true;
    setSwitching(true);
    try {
      await aiRequest(`/ai/connections/${id}/activate`, json({}));
      await refreshStatus();
      return true;
    } catch (error) { onError(errorText(error)); return false; }
    finally { setSwitching(false); }
  }

  function confirmConflict() {
    const pending = conflict;
    if (!pending || !pending.selection.model) return;
    setConflict(null);
    writeDraft("");
    void sendText(pending.content, conversation?.id === pending.conversationId ? conversation : null, { key: pending.key, selection: pending.selection }, pending.shownDrafts);
  }

  function retryUncertain() {
    const pending = uncertain;
    if (!pending) return;
    setUncertain(null);
    writeDraft("");
    void sendText(pending.content, conversation?.id === pending.conversationId ? conversation : null, { key: pending.idempotencyKey }, pending.shownDrafts);
  }

  const connections = status?.connections ?? [];
  const binding = active?.modes[mode];
  const messages = conversation?.messages;
  const thread = useMemo(() => messages ?? [], [messages]);
  const modelInfo = models?.models.find((model) => model.id === binding?.model);
  const efforts = modelInfo?.reasoningEfforts ?? [];
  const suggested = models?.models.find((model) => model.suggestedFor?.includes(mode) && model.id !== binding?.model);
  const ready = readiness(active, binding?.model);

  const last = thread.at(-1);
  const owning = conversation ? conversationConnection(conversation) : null;
  const mismatch = Boolean(owning && owning !== activeId);
  const busyElsewhere = run && run.conversationId !== conversation?.id ? run : null;
  const busyConnection = busyElsewhere ? connections.find((connection) => connection.id === busyElsewhere.connectionId) : null;
  const phase = viewRun ? viewRun.stopRequested ? "Interruzione…" : { sending: "Invio…", waiting: "Ricevuto · in attesa di JARVIS", streaming: "Risposta in corso" }[viewRun.phase]
    : conversation?.generating ? "Risposta in corso" : last?.status === "cancelled" ? "Interrotta"
    : notice || last?.status === "failed" || last?.status === "partial" ? "Errore" : ready.label;
  const phaseKey = viewGenerating ? "generating" : notice || last?.status === "failed" ? "error" : ready.key;
  const answering = active ? `${connectionName(active)} · ${binding?.model ?? "nessun modello"}${binding?.reasoningEffort ? ` · ragionamento ${effortLabels[binding.reasoningEffort].toLowerCase()}` : ""}` : "Nessun account";
  // Etichetta, email o ultime cifre della chiave e tipo: due account dello stesso tipo restano distinguibili.
  const mixedKinds = new Set(connections.map((connection) => connection.provider)).size > 1;
  const shownConversations = useMemo(
    () => conversations.filter((item) => !item.messageCount || item.connectionId === activeId),
    [conversations, activeId],
  );
  const openTabs = useMemo(
    () => activeId ? resolveOpenTabs({
      storedIds: openChatMap[activeId],
      accountConversations: shownConversations,
      activeConversationId: conversation?.id ?? null,
      activeConversationTitle: conversation?.title ?? null,
      generatingConversationId: run && run.connectionId === activeId ? run.conversationId : null,
    }) : [],
    [activeId, openChatMap, shownConversations, conversation?.id, conversation?.title, run],
  );

  const handleCloseTab = useCallback((closingId: string) => {
    if (!activeId) return;
    const currentIds = openTabs.map((tab) => tab.id);
    const { nextIds, nextActiveId } = closeChatInStrip(currentIds, closingId, conversation?.id ?? null);
    setOpenChatMap((prev) => ({ ...prev, [activeId]: nextIds }));
    if (closingId !== conversation?.id) return;
    if (nextActiveId) {
      void openConversation(nextActiveId);
    } else {
      startFreshChat();
    }
  }, [activeId, openTabs, conversation?.id, openConversation, startFreshChat]);

  const canSend = Boolean(draft.trim()) && ready.canSend && Boolean(binding?.model) && !switching && !mismatch && !run && !conflict;

  // Sprint 08.4 · ogni bozza accanto alla risposta che la introduce (o che l'ha creata); una bozza ancora confermabile la cui
  // risposta non è fra i messaggi caricati resta in fondo, così non sparisce mai dalla conversazione.
  // Sprint 09.4 · E3: anche le proposte dei mondi sono schede nel flusso; restano nel riepilogo solo pianificazione e strategia.
  const otherProposals = useMemo(() => proposals.filter((proposal) => proposal.kind !== "missions" && proposal.kind !== "world"), [proposals]);
  const draftPlacement = useMemo(() => {
    const ids = new Set(thread.map((message) => message.id));
    const anchored = new Map<string, JarvisProposal[]>();
    const loose: JarvisProposal[] = [];
    const newest = thread.at(-1)?.createdAt ?? "";
    const drafts = proposals.filter((proposal) => (proposal.kind === "missions" && proposal.operations?.length) || (proposal.kind === "world" && proposal.world))
      .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
    for (const proposal of drafts) {
      const anchor = proposal.anchorMessageId;
      if (anchor && ids.has(anchor)) anchored.set(anchor, [...(anchored.get(anchor) ?? []), proposal]);
      // Ancora confermabile, oppure decisa dopo l'ultimo messaggio caricato (da un'altra finestra): resta visibile in fondo.
      else if (proposal.status === "awaiting_confirmation" || (proposal.updatedAt ?? "") > newest) loose.push(proposal);
    }
    return { anchored, loose };
  }, [proposals, thread]);
  /** Sprint 09.4 · E4: risposte che hanno prodotto una proposta di qualsiasi tipo (bozza, piano, strategia, mondo). */
  const proposedReplies = useMemo(() => new Set(proposals.map((proposal) => proposal.anchorMessageId).filter(Boolean)), [proposals]);
  const needsByMessage = useMemo(() => {
    const map = new Map<string, AgentPermissionNeed[]>();
    if (outcomes.conversationId !== conversation?.id) return map;
    for (const need of outcomes.needs) if (need.messageId) map.set(need.messageId, [...(map.get(need.messageId) ?? []), need]);
    return map;
  }, [outcomes, conversation?.id]);
  /** La richiesta dell'utente che precede una risposta, da rimettere nel composer (mai inviata da sola). */
  const retryFor = (messageId: string) => {
    const index = thread.findIndex((message) => message.id === messageId);
    const request = index > 0 ? [...thread.slice(0, index)].reverse().find((message) => message.role === "user") : undefined;
    if (!request) return null;
    return () => { writeDraft(request.content); showChat(true); };
  };
  const draftLock = mismatch ? "Questa chat appartiene a un altro account: per creare le missioni apri una nuova chat con l'account attuale."
    : viewGenerating ? "JARVIS sta rispondendo: la bozza potrebbe cambiare. Potrai crearla al termine della risposta." : null;
  const worldItem = (proposal: JarvisProposal) => <li key={`world-${proposal.id}`} id={`jarvis-draft-${proposal.id}`} className="jv-chat__draft" ref={followGrowth}>
    <WorldProposalCard proposal={proposal} busy={draftBusy === proposal.id}
      locked={mismatch ? "Questa chat appartiene a un altro account: apri una nuova chat con l'account attuale per salvare."
        : viewGenerating ? "JARVIS sta rispondendo: la bozza potrebbe cambiare. Potrai salvarla al termine della risposta."
        : draftBusy && draftBusy !== proposal.id ? "Salvataggio di un'altra bozza in corso." : null}
      notice={draftNotice?.id === proposal.id ? draftNotice.text : null}
      onConfirm={() => void confirmWorld(proposal)} onReject={() => void discardDraft(proposal)} />
  </li>;
  const proposalItem = (proposal: JarvisProposal) => proposal.kind === "world" ? worldItem(proposal) : draftItem(proposal);
  const draftItem = (proposal: JarvisProposal) => <li key={`draft-${proposal.id}`} id={`jarvis-draft-${proposal.id}`} className="jv-chat__draft" ref={followGrowth}>
    <MissionDraftCard proposal={proposal} change={draftChanges[proposal.id] ?? null} busy={draftBusy === proposal.id}
      locked={draftLock ?? (draftBusy && draftBusy !== proposal.id ? "Creazione di un'altra bozza in corso." : null)}
      notice={draftNotice?.id === proposal.id ? draftNotice.text : null}
      onCreate={() => void createDraft(proposal)} onDiscard={() => void discardDraft(proposal)}
      onEdit={() => composerRef.current?.focus()} onOpenMission={onOpenMission}
      openRef={(element) => { if (element) openButtons.current.set(proposal.id, element); else openButtons.current.delete(proposal.id); }} />
  </li>;
  const sendBlocked = !viewGenerating && Boolean(draft.trim()) && !canSend;
  const hasThread = thread.length > 0 || Boolean(viewRun);
  const selectedModelLabel = modelInfo?.label ?? binding?.model ?? (models ? "Scegli modello" : activeStatus === "connected" && !modelsError ? "Caricamento modelli…" : "Modello");
  const compactEffortLabel = efforts.length > 0 && binding?.reasoningEffort ? effortLabels[binding.reasoningEffort] : null;

  const chatView = (
    <div
      className="jv-ai jv-chat jv-b"
      ref={setChatRoot}
      data-narrow={narrow}
      data-density={hasThread ? "conversation" : "empty"}
      data-generating={viewGenerating}
      data-keyboard={keyboardOpen}
    >
      <p className="sr-only" role="status" aria-live="polite">{announcement}</p>

      {/* Piano superiore: Arco JARVIS + colonna di lettura ampia e nitida */}
      <section className="jv-b-stage" aria-label="Conversazione con JARVIS">
        {hasThread && (
          <header className="jv-b-thread-head">
            <div className="jv-b-thread-head__left">
              {conversation ? (
                <ConversationTitle
                  conversation={conversation}
                  onChange={(next) => {
                    setConversation((value) => value && value.id === next.id ? { ...value, title: next.title } : value);
                    void refreshConversations();
                  }}
                  onDeleted={() => {
                    if (activeId && conversation) {
                      setOpenChatMap((prev) => ({ ...prev, [activeId]: (prev[activeId] ?? []).filter((id) => id !== conversation.id) }));
                    }
                    startFreshChat();
                    void refreshConversations();
                  }}
                  busy={viewGenerating}
                  onError={setNotice}
                />
              ) : (
                <h3 className="jv-chat__title">Nuova chat</h3>
              )}
            </div>
            <div className="jv-b-thread-head__right">
              {(viewGenerating || phaseKey === "error" || last?.status === "cancelled") && (
                <p className="jv-chat__phase" data-state={phaseKey} title={answering}>
                  <i aria-hidden="true" />
                  <span>{phase}</span>
                </p>
              )}
              <JarvisArc variant="receded" generating={viewGenerating} />
            </div>
          </header>
        )}

        <div className="jv-b-thread-wrap">
          {!hasThread ? (
            <div className="jv-b-empty">
              <JarvisArc variant="hero" generating={viewGenerating} />
              <h2 className="jv-b-empty__title">JARVIS</h2>
              {statusLoading && <p className="jv-b-empty__loading" role="status">Preparazione di JARVIS…</p>}
              {!active && status && (
                <button
                  type="button"
                  className="jv-b-empty__connect"
                  onClick={() => onShow("connections")}
                >
                  <Link2 size={15} strokeWidth={1.8} aria-hidden="true" />
                  <span>Collega un account</span>
                </button>
              )}
            </div>
          ) : (
            <ol
              ref={threadRef}
              className={`jv-chat__thread jv-b-thread ${away ? "jv-b-thread--away" : ""}`}
              onScroll={(event) => {
                const el = event.currentTarget;
                follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                if (conversation?.id) readingPositions.current.set(conversation.id, { top: el.scrollTop, follow: follow.current });
                setAway(!follow.current);
              }}
            >
              {conversation?.hasEarlier && (
                <li className="jv-ai__earlier">
                  <button type="button" onClick={() => void loadEarlier()} disabled={loadingEarlier}>
                    {loadingEarlier ? "Caricamento…" : "Messaggi precedenti"}
                  </button>
                </li>
              )}
              {thread.map((message) => (
                <Fragment key={message.id}>
                  <MessageItem
                    message={message}
                    onRemembered={() => setNotice(undefined)}
                    streamingText={viewRun && message.id === viewRun.messageId ? viewRun.text : null}
                    usage={usage?.messageId === message.id && !viewRun ? usage : null}
                  />
                  {draftPlacement.anchored.get(message.id)?.map(proposalItem)}
                  {message.role === "assistant" && message.status === "completed" && !(viewRun && message.id === viewRun.messageId)
                    && proposalList.conversationId === conversation?.id && !proposalList.unavailable && outcomes.conversationId === conversation?.id
                    && !proposedReplies.has(message.id) && !needsByMessage.has(message.id) && claimsChange(message.content)
                    && <li className="jv-outcome" data-outcome="none" role="note"><span aria-hidden="true">!</span><p>{noChangeText}</p></li>}
                  {needsByMessage.get(message.id)?.map((need) => <PermissionNeedCard key={`${need.runId}-${need.tool}`} need={need}
                    onOpenPermissions={(item) => onOpenTool?.("permissions", { connectionId: item.connectionId, highlight: item.missing })}
                    onRetry={retryFor(message.id)} />)}
                </Fragment>
              ))}
              {draftPlacement.loose.map(proposalItem)}
              {viewRun?.phase === "sending" && (
                <li className="jv-ai__message" data-role="user" data-status="sending">
                  <p className="jv-ai__text">{viewRun.content}</p>
                  <p className="jv-ai__flag">Invio…</p>
                </li>
              )}
              {conversation && !mismatch && (
                <li className="jv-chat__agent" ref={followGrowth}>
                  <AgentExperience
                    key={conversation.id}
                    events={agentEvents.conversationId === conversation.id ? agentEvents.events : []}
                    proposals={otherProposals}
                    unavailable={proposalList.conversationId === conversation.id && proposalList.unavailable}
                    onRefresh={() => refreshProposals(conversation.id)}
                    onOpenMission={onOpenMission}
                  />
                </li>
              )}
            </ol>
          )}
          {away && hasThread && (
            <button type="button" className="jv-latest jv-b-latest" onClick={toLatest}>
              <ArrowDown size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>Ultima risposta</span>
            </button>
          )}
        </div>
      </section>

      {/* Fascia inferiore di comando (stabile dall'ingresso: avvisi, composer, account/modello, chat aperte) */}
      <div
        className="jv-b-command"
        onPointerDownCapture={() => onFocusChat?.()}
        onFocusCapture={() => onFocusChat?.()}
      >
        <div className="jv-chat__notices">
          {statusError && (
            <div role="alert" className="jv-chat__ready" data-ready="error">
              <p><strong>Account di JARVIS non verificati.</strong> {statusError}</p>
              <button type="button" onClick={() => void refreshStatus()}>Riprova</button>
            </div>
          )}
          {notice && <p role="alert" className="jv-ai__alert">{notice}</p>}
          {mismatch && (
            <div role="alert" className="jv-chat__ready">
              <p>Questa chat appartiene a un altro account: la leggi, ma per scrivere apri una nuova chat.</p>
              <button type="button" onClick={startFreshChat}>Nuova chat</button>
            </div>
          )}
          {active && !ready.canSend && (
            <div className="jv-chat__ready" role="status" data-ready={ready.key}>
              <p><strong>{active.label}: {ready.label.toLowerCase()}.</strong> {ready.detail}</p>
              {ready.key === "no_model" ? (
                <button type="button" onClick={() => setAccountMenuOpen(true)}>Scegli modello</button>
              ) : (
                <button type="button" onClick={() => onShow("connections")}>Apri Connessioni</button>
              )}
            </div>
          )}
          {conflict && conflict.conversationId === conversation?.id && (
            <div className="jv-ai__decision" role="alert">
              <strong>La selezione è cambiata</strong>
              <p>Il messaggio non è stato inviato. Ora risponderebbe «{conflict.selection.label}» con {conflict.selection.model ?? "nessun modello"}{conflict.selection.reasoningEffort ? ` (ragionamento ${effortLabels[conflict.selection.reasoningEffort].toLowerCase()})` : ""}.</p>
              <div className="jv-ai__actions">
                <button type="button" disabled={!conflict.selection.model || Boolean(run)} onClick={confirmConflict}>Invia con questa selezione</button>
                <button type="button" onClick={() => setConflict(null)}>Lascia nella bozza</button>
              </div>
            </div>
          )}
          {uncertain && uncertain.conversationId === conversation?.id && (
            <div className="jv-ai__decision" role="alert">
              <strong>Invio non confermato</strong>
              <p>Non risulta che il messaggio sia arrivato. «Riprova» ripresenta lo stesso invio: se era già arrivato non verrà duplicato.</p>
              <div className="jv-ai__actions">
                <button type="button" disabled={Boolean(run)} onClick={retryUncertain}>Riprova</button>
                <button type="button" onClick={() => { pendingSends.clear(uncertain.idempotencyKey); setUncertain(null); }}>Lascia nella bozza</button>
              </div>
            </div>
          )}
          {busyElsewhere && (
            <p className="jv-ai__detail jv-ai__elsewhere">
              Una risposta{busyConnection ? ` di ${busyConnection.label}` : ""} è in corso in un&apos;altra chat.{" "}
              <button type="button" className="jv-ai__link" onClick={() => void openConversation(busyElsewhere.conversationId)}>Apri</button>
            </p>
          )}
        </div>

        {/* Composer centrale permanente con selettore Account / Modello / Impegno integrato */}
        <div className="jv-b-composer-shell">
          {/* Popover Account, Modello e Impegno ancorato al composer */}
          {accountMenuOpen && (
            <div
              ref={accountPopoverRef}
              id="jarvis-account-popover"
              className="jv-b-popover"
              role="dialog"
              aria-label="Account, modello e impegno"
              data-jv-popover="open"
            >
              <div className="jv-b-popover__section">
                <p className="jv-b-popover__label">Account</p>
                {connections.length > 0 ? (
                  <ul className="jv-b-popover__list" aria-label="Account disponibili">
                    {connections.map((connection) => {
                      const state = readiness(connection, connection.modes[mode].model);
                      const isCurrent = connection.id === active?.id;
                      return (
                        <li key={connection.id}>
                          <button
                            type="button"
                            className="jv-b-popover__option"
                            aria-current={isCurrent ? "true" : undefined}
                            disabled={switching}
                            onClick={() => {
                              void activate(connection.id);
                            }}
                          >
                            <span className="jv-b-popover__opt-main">
                              <span className="jv-chat__dot" data-ready={state.key} aria-hidden="true" />
                              <span className="jv-b-popover__opt-name">{connectionName(connection)}</span>
                              {mixedKinds && <small className="jv-b-popover__opt-meta">{providerShort[connection.provider]}</small>}
                            </span>
                            <span className="jv-b-popover__opt-right">
                              {!state.canSend && <small className="jv-b-popover__opt-warn">{state.label}</small>}
                              {isCurrent && <Check size={14} strokeWidth={2.2} aria-hidden="true" />}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="jv-b-popover__empty">Nessun account collegato.</p>
                )}
              </div>

              {active && (
                <div className="jv-b-popover__section">
                  <div className="jv-b-popover__row-head">
                    <p className="jv-b-popover__label">Modello</p>
                    {activeStatus === "connected" && (
                      <button
                        type="button"
                        className="jv-b-popover__refresh"
                        onClick={() => void refreshCatalog(active.id)}
                        title="Aggiorna elenco modelli"
                      >
                        <RefreshCw size={12} strokeWidth={1.8} aria-hidden="true" />
                        <span>Aggiorna</span>
                      </button>
                    )}
                  </div>
                  {modelsError ? (
                    <p className="jv-b-popover__warn">{modelsError}</p>
                  ) : !models && activeStatus === "connected" ? (
                    <p className="jv-b-popover__empty">Caricamento modelli…</p>
                  ) : (
                    <select
                      className="jv-b-popover__select"
                      aria-label="Modello"
                      value={binding?.model ?? ""}
                      disabled={!models || switching}
                      onChange={(event) => void updateBinding({ model: event.target.value || null })}
                    >
                      <option value="">{models ? "Scegli un modello" : "Modello"}</option>
                      {binding?.model && models && !modelInfo && (
                        <option value={binding.model}>{binding.model} (non più disponibile)</option>
                      )}
                      {binding?.model && !models && (
                        <option value={binding.model}>{binding.model}</option>
                      )}
                      {models?.models.map((model) => (
                        <option key={model.id} value={model.id}>{model.label}</option>
                      ))}
                    </select>
                  )}
                  {catalogNote && catalogNote.connectionId === active.id && (
                    <p className="jv-b-popover__note" role="status">{catalogNote.text}</p>
                  )}
                </div>
              )}

              {active && efforts.length > 0 && (
                <div className="jv-b-popover__section">
                  <p className="jv-b-popover__label">Impegno di ragionamento</p>
                  <div className="jv-b-popover__pills" role="group" aria-label="Impegno di ragionamento">
                    <button
                      type="button"
                      aria-pressed={!binding?.reasoningEffort}
                      disabled={switching}
                      onClick={() => void updateBinding({ reasoningEffort: null })}
                    >
                      Predefinito
                    </button>
                    {efforts.map((effort) => (
                      <button
                        key={effort}
                        type="button"
                        aria-pressed={binding?.reasoningEffort === effort}
                        disabled={switching}
                        onClick={() => void updateBinding({ reasoningEffort: effort })}
                      >
                        {effortLabels[effort]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="jv-b-popover__foot">
                <button
                  type="button"
                  className="jv-b-popover__connect"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    onShow("connections");
                  }}
                >
                  <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
                  <span>Collega un account</span>
                </button>
              </div>
            </div>
          )}

          {/* Popover Cronologia completa (separato dalla striscia chat aperte) */}
          {historyOpen && (
            <div
              ref={historyPopoverRef}
              id="jarvis-history-popover"
              className="jv-b-history-pop"
              role="dialog"
              aria-label="Cronologia conversazioni"
              data-jv-popover="open"
            >
              <div className="jv-b-history-pop__head">
                <h4>Cronologia</h4>
                <button type="button" className="jv-b-history-pop__close" aria-label="Chiudi cronologia" onClick={closeHistory}>
                  <X size={15} strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>
              <label className="jv-chat__search">
                <Search size={14} strokeWidth={1.8} aria-hidden="true" />
                <span className="sr-only">Cerca nelle conversazioni</span>
                <input
                  type="search"
                  value={conversationQuery}
                  onChange={(event) => { setConversationQuery(event.target.value); setConversationMatches([]); }}
                  placeholder="Cerca nelle conversazioni…"
                />
              </label>
              {conversationQuery.trim() ? (
                <ul className="jv-chat__list" aria-label="Passaggi trovati">
                  {conversationMatches
                    .filter((match) => conversations.some((item) => item.id === match.conversationId && item.connectionId === activeId))
                    .map((match) => (
                      <li key={match.messageId}>
                        <button
                          type="button"
                          aria-current={conversation?.id === match.conversationId}
                          onClick={() => void openConversation(match.conversationId, match.messageId)}
                        >
                          <span>{match.title}</span>
                          <small>{match.excerpt}</small>
                        </button>
                      </li>
                    ))}
                  {conversationMatches.filter((match) => conversations.some((item) => item.id === match.conversationId && item.connectionId === activeId)).length === 0 && (
                    <li className="jv-chat__empty">Nessun passaggio trovato.</li>
                  )}
                </ul>
              ) : (
                <ul className="jv-chat__list" aria-label={active ? `Cronologia di ${connectionName(active)}` : "Cronologia"}>
                  {shownConversations.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-current={conversation?.id === item.id}
                        onClick={() => void openConversation(item.id)}
                      >
                        <span>{item.title}</span>
                        <small>
                          {new Date(item.updatedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                          {item.generating || run?.conversationId === item.id ? " · risposta in corso" : ""}
                        </small>
                      </button>
                    </li>
                  ))}
                  {!shownConversations.length && (
                    <li className="jv-chat__empty">
                      {active ? "Nessuna conversazione salvata per questo account." : "Collega un account per iniziare."}
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          <form className="jv-b-composer" data-generating={viewGenerating} onSubmit={(event) => void send(event)}>
            <div className="jv-b-composer__row">
              <label className="sr-only" htmlFor="jarvis-ai-input">Messaggio per JARVIS</label>
              <textarea
                ref={composerRef}
                id="jarvis-ai-input"
                value={draft}
                onChange={(event) => writeDraft(event.target.value)}
                rows={1}
                maxLength={20000}
                aria-describedby="jarvis-ai-hint"
                placeholder={active ? "Scrivi a JARVIS…" : statusLoading ? "Preparazione di JARVIS…" : status ? "Collega un account per scrivere a JARVIS" : "Account non verificati"}
                disabled={!active || switching || mismatch}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              {viewGenerating ? (
                <button type="button" className="jv-chat__stop" onClick={() => void cancel()} disabled={viewRun?.stopRequested}>
                  <Square size={13} strokeWidth={2} aria-hidden="true" />
                  <span>{viewRun?.stopRequested ? "Interruzione…" : "Interrompi"}</span>
                </button>
              ) : (
                <button type="submit" className="jv-chat__send" disabled={!canSend} aria-label="Invia">
                  <ArrowUp size={15} strokeWidth={2.1} aria-hidden="true" />
                  {!narrow && <span>Invia</span>}
                </button>
              )}
            </div>

            <div className="jv-b-composer__meta">
              <div className="jv-b-composer__who-group">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  className="jv-b-account-btn"
                  data-ready={statusLoading ? "loading" : ready.key}
                  aria-haspopup="dialog"
                  aria-expanded={accountMenuOpen}
                  aria-controls="jarvis-account-popover"
                  title={answering}
                  onClick={() => {
                    if (!status) return;
                    if (!active && !connections.length) {
                      onShow("connections");
                      return;
                    }
                    setHistoryOpen(false);
                    setAccountMenuOpen((prev) => !prev);
                  }}
                >
                  <span className="jv-chat__dot" data-ready={ready.key} aria-hidden="true" />
                  <span className="jv-b-account-btn__text">
                    {active ? (
                      <>
                        <strong>{connectionName(active)}</strong>
                        <span className="jv-b-account-btn__sep" aria-hidden="true">·</span>
                        <span className="jv-b-account-btn__model">{selectedModelLabel}</span>
                        {compactEffortLabel && !narrow && (
                          <>
                            <span className="jv-b-account-btn__sep" aria-hidden="true">·</span>
                            <span className="jv-b-account-btn__effort">{compactEffortLabel}</span>
                          </>
                        )}
                      </>
                    ) : (
                      <strong>{statusLoading ? "Caricamento account…" : status ? "Collega un account" : "Account non verificati"}</strong>
                    )}
                  </span>
                  <ChevronDown size={13} strokeWidth={2} className="jv-b-account-btn__chev" aria-hidden="true" />
                </button>

                <details className="jv-menu jv-b-options" onKeyDown={closeMenuOnEscape}>
                  <summary aria-label="Opzioni risposta e strategia" title="Profilo e strategia">
                    <SlidersHorizontal size={14} strokeWidth={1.8} aria-hidden="true" />
                  </summary>
                  <div className="jv-menu__panel jv-b-options__panel">
                    <div className="jv-ai__modes" role="group" aria-label="Profilo di risposta">
                      {modes.map((item) => (
                        <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => setMode(item.id)}>
                          {item.label}
                        </button>
                      ))}
                    </div>
                    {suggested && (
                      <p className="jv-ai__detail">
                        Suggerito: {suggested.label}{" "}
                        <button type="button" className="jv-ai__link" onClick={() => void updateBinding({ model: suggested.id })}>Usa</button>
                      </p>
                    )}
                    <label>
                      Strategia
                      <select
                        value={strategic?.mode ?? ""}
                        disabled={viewGenerating}
                        aria-describedby="jarvis-strategic-hint"
                        onChange={(event) => setStrategic(event.target.value ? { mode: event.target.value as StrategicMode, perspectives: strategic?.perspectives ?? [], analysisId: strategic?.analysisId ?? null } : null)}
                      >
                        <option value="">Conversazione normale</option>
                        {(Object.keys(strategicModeLabels) as StrategicMode[]).map((id) => (
                          <option key={id} value={id}>{strategicModeLabels[id].label}</option>
                        ))}
                      </select>
                    </label>
                    {strategic && (
                      <details className="jv-strategic__lenses">
                        <summary>Prospettive ({strategic.perspectives?.length || "automatiche"})</summary>
                        {(Object.keys(perspectiveLabels) as StrategicPerspective[]).map((id) => (
                          <label key={id} className="jv-ai__check">
                            <input
                              type="checkbox"
                              checked={strategic.perspectives?.includes(id) ?? false}
                              disabled={viewGenerating}
                              onChange={(event) => setStrategic({
                                ...strategic,
                                perspectives: event.target.checked
                                  ? [...(strategic.perspectives ?? []), id]
                                  : (strategic.perspectives ?? []).filter((item) => item !== id),
                              })}
                            />
                            {perspectiveLabels[id]}
                          </label>
                        ))}
                      </details>
                    )}
                    {strategic && (
                      <p id="jarvis-strategic-hint" className="jv-ai__detail">
                        {strategicModeLabels[strategic.mode].hint}.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={(event) => {
                        (event.currentTarget.closest("details") as HTMLDetailsElement).open = false;
                        onShow("connections");
                      }}
                    >
                      Gestisci connessioni
                    </button>
                  </div>
                </details>
              </div>

              <span id="jarvis-ai-hint" className="jv-b-composer__hint">
                {sendBlocked && busyElsewhere
                  ? "Risposta in corso in un'altra chat"
                  : !narrow
                    ? "Invio invia · Maiusc+Invio a capo"
                    : ""}
              </span>
            </div>
          </form>
        </div>

        {/* Striscia orizzontale delle conversazioni aperte sotto il composer */}
        {!keyboardOpen && (
          <OpenChatsStrip
            tabs={openTabs}
            activeId={conversation?.id ?? null}
            canCreate={Boolean(active)}
            historyOpen={historyOpen}
            totalHistoryCount={shownConversations.length}
            compact={narrow}
            historyButtonRef={historyButtonRef}
            onSelect={(id) => void openConversation(id)}
            onCloseTab={handleCloseTab}
            onNewChat={startFreshChat}
            onToggleHistory={toggleHistory}
          />
        )}
      </div>
    </div>
  );

  const connectionsView = tool ? (
    <div className="jv-ai jv-conn" data-tool={tool}>
      <header className="jv-conn__toolbar">
        <button type="button" onClick={() => setTool(null)}><ArrowLeft size={14} strokeWidth={1.8} aria-hidden="true" />Connessioni</button>
        <h3>{toolLabels[tool]}</h3>
      </header>
      {connectionsNotice && <p role="alert" className="jv-ai__alert">{connectionsNotice}</p>}
      <div className="jv-conn__tool">
        <Suspense fallback={<p role="status">Caricamento…</p>}>
          {tool === "strategy" && <StrategicAdvisor onAsk={(nextMode, text) => { setStrategic({ mode: nextMode, perspectives: [], analysisId: null }); startFreshChat(); writeDraft(text, draftKeyFor(activeId, null)); showChat(); }} />}
          {tool === "briefing" && <Briefing connectionId={active?.id ?? null} mode={mode} onOpenMission={onOpenMission} />}
          {tool === "imports" && <Bridge connectionId={active?.id ?? null} simulated={status?.environment === "demo" || status?.environment === "test"} onAskJarvis={(content, title) => void askInNewConversation(content, title)} onOpenPermissions={() => setTool("permissions")} />}
          {tool === "permissions" && <Permissions key={permissionFocus?.tick ?? 0} connections={connections} initialScope={permissionFocus?.connectionId ?? null} highlight={permissionFocus?.highlight ?? []} />}
          {tool === "memory" && <MemoryCenter connectionId={active?.id ?? null} onOpenConversation={(id, messageId) => { void openConversation(id, messageId); showChat(false); }} />}
        </Suspense>
        {tool === "usage" && <Usage status={status} mode={mode} />}
        {tool === "settings" && <Settings status={status} onChanged={refreshStatus} onError={setConnectionsNotice} />}
      </div>
    </div>
  ) : (
    <Connections status={status} statusError={statusError} notice={connectionsNotice} mode={mode} switching={switching} run={run} catalogNote={catalogNote}
      onBackToChat={() => showChat(true)}
      onUse={async (id) => { if (await activate(id, setConnectionsNotice)) showChat(); }}
      onRefreshCatalog={(id) => void refreshCatalog(id)}
      onTool={(next) => { setConnectionsNotice(undefined); setTool(next); }}
      onChanged={refreshStatus} onError={setConnectionsNotice} />
  );

  return <>
    {chatTarget && createPortal(chatView, chatTarget)}
    {connectionsTarget && createPortal(connectionsView, connectionsTarget)}
  </>;
}

function closeMenuOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.preventDefault();
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary")?.focus();
}

const providerShort: Record<AiConnection["provider"], string> = {
  "openai-chatgpt-plan": "ChatGPT",
  "openai-api": "OpenAI API",
  mock: "Simulatore",
};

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
      {/* Attribuzione conservata nello storico: chi ha risposto e con quale modello, anche se la selezione cambia dopo. */}
      {message.role === "user" ? <p className="sr-only">Tu</p> : <p className="jv-ai__who">JARVIS
        {message.model && <small> · {message.connectionLabel} · {message.model}</small>}
      </p>}
      {message.role === "assistant"
        ? content ? <RichText text={content} /> : live ? <p className="jv-ai__text jv-ai__waiting">{message.status === "pending" && !streamingText ? "In attesa della risposta…" : "Sta scrivendo…"}</p> : null
        : <p className="jv-ai__text">{content}</p>}
      {messageStatus[message.status] && !(live && content) && <p className="jv-ai__flag">{messageStatus[message.status]}{message.errorMessage ? ` · ${message.errorMessage}` : ""}</p>}
      {message.role === "assistant" && !live && (message.reasoningEffort || usage) && <details className="jv-ai__tech">
        <summary>Dettagli</summary>
        {message.reasoningEffort && <p>Ragionamento {effortLabels[message.reasoningEffort].toLowerCase()}</p>}
        {usage && <p className="jv-ai__usage">{usage.inputTokens === null && usage.outputTokens === null ? "Token: non forniti da questa connessione"
          : `Token ${usage.measured ? "misurati" : "parzialmente misurati"}: ${formatTokens(usage.inputTokens ?? 0)} in / ${formatTokens(usage.outputTokens ?? 0)} out`}{usage.estimatedCostUsd !== null ? ` · costo stimato ${formatUsd(usage.estimatedCostUsd)}` : ""}</p>}
      </details>}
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

/**
 * Rifinitura del Reattore · tab JARVIS: gestione delle connessioni ChatGPT. Un elenco ordinato degli account, una sola azione
 * primaria («Collega ChatGPT»), il dettaglio dell'account scelto con stato e azione successiva; le azioni rare e quelle che
 * cancellano qualcosa stanno in «Altre azioni», con le conferme esistenti. Gli altri strumenti di JARVIS sono nel menu.
 */
function Connections({ status, statusError, notice, mode, switching, run, catalogNote, onBackToChat, onUse, onRefreshCatalog, onTool, onChanged, onError }: {
  status?: AiStatusResponse; statusError?: string; notice?: string; mode: AiMode; switching: boolean; run: Run | null;
  catalogNote: { connectionId: string; text: string } | null;
  onBackToChat: () => void;
  onUse: (id: string) => Promise<void>; onRefreshCatalog: (id: string) => void; onTool: (tool: Tool) => void;
  onChanged: () => Promise<void>; onError: (text: string) => void;
}) {
  const connections = status?.connections ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [label, setLabel] = useState("");
  const [attempt, setAttempt] = useState<AiAuthAttempt | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiLabel, setApiLabel] = useState("");
  const chatGpt = status?.providers.find((provider) => provider.id === "openai-chatgpt-plan");
  const apiProvider = status?.providers.find((provider) => provider.id === "openai-api");
  const hasMock = status?.providers.some((provider) => provider.id === "mock");
  const selected = connections.find((connection) => connection.id === selectedId) ?? connections.find((connection) => connection.active) ?? connections[0] ?? null;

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
      setAttempt(next); setLinking(false); setLabel("");
      if (popup) popup.location.href = `/api${next.startPath}`;
      else window.open(`/api${next.startPath}`, "_blank", "noopener");
      await onChanged();
    } catch (error) { popup?.close(); onError(errorText(error)); }
  }

  async function act(path: string, init: RequestInit, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return false;
    try {
      const result = await aiRequest<{ revoked?: boolean } | undefined>(path, init);
      if (result && result.revoked === false) onError("Revoca non confermata da OpenAI: puoi scollegare l'app anche dalle impostazioni di ChatGPT.");
      await onChanged();
      return true;
    } catch (error) { onError(errorText(error)); return false; }
  }

  return (
    <div className="jv-ai jv-conn">
      <header className="jv-conn__head">
        <button type="button" className="jv-conn__back" onClick={onBackToChat}>
          <ArrowLeft size={14} strokeWidth={1.9} aria-hidden="true" />
          <span>Torna alla chat</span>
        </button>
        <p>Gli account con cui JARVIS risponde. Quello selezionato è usato nella chat.</p>
        <div className="jv-conn__head-actions">
          <button type="button" className="jv-conn__primary" aria-expanded={linking} aria-controls="jarvis-link-chatgpt" disabled={!chatGpt?.enabled}
            title={chatGpt?.enabled ? undefined : chatGpt?.disabledReason ?? "Accesso ChatGPT non disponibile in questo ambiente"} onClick={() => setLinking((value) => !value)}>
            <Plus size={15} strokeWidth={1.9} aria-hidden="true" />Collega ChatGPT
          </button>
        </div>
      </header>
      {!chatGpt?.enabled && <p className="jv-ai__detail jv-conn__unavailable">{chatGpt?.disabledReason ?? (status?.environment === "test" || status?.environment === "demo" ? "In questo ambiente l'accesso ChatGPT non è disponibile: si usa il simulatore." : "Accesso ChatGPT non disponibile.")}</p>}
      {linking && chatGpt?.enabled && <form id="jarvis-link-chatgpt" className="jv-conn__link" onSubmit={(event) => { event.preventDefault(); void login(); }}>
        <p>L’accesso richiede l’autorizzazione diretta di OpenAI per questa app: l’abbonamento da solo non la garantisce. Si apre la finestra di OpenAI.</p>
        <label>Etichetta (facoltativa, per distinguere più account)<input value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Es. Studio, Lavoro" /></label>
        <div className="jv-ai__actions"><button type="submit" className="jv-conn__primary">Apri accesso OpenAI</button><button type="button" onClick={() => setLinking(false)}>Annulla</button></div>
      </form>}
      {attempt && <p role="status" className="jv-conn__attempt">{attempt.state === "waiting" ? "Autenticazione in corso: completa l'accesso nella finestra OpenAI." : attempt.message}
        {attempt.state === "waiting" && <button type="button" className="jv-ai__link" onClick={() => void aiRequest<AiAuthAttempt>(`/ai/auth/attempts/${attempt.id}/cancel`, json({})).then((next) => { setAttempt(next); void onChanged(); })}>Annulla</button>}</p>}
      {statusError && <p role="alert" className="jv-ai__alert">{statusError}</p>}
      {notice && <p role="alert" className="jv-ai__alert">{notice}</p>}

      {!status && !statusError ? <p role="status">Caricamento delle connessioni…</p> : !connections.length ? (
        <div className="jv-conn__empty">
          <strong>Nessun account collegato</strong>
          <p>{chatGpt?.enabled ? "Collega un account ChatGPT per scrivere a JARVIS dalla Chat." : "Aggiungi una connessione da «Altri tipi di connessione» per scrivere a JARVIS."}</p>
        </div>
      ) : (
        <div className="jv-conn__layout">
          <ul className="jv-conn__list" aria-label="Account collegati">
            {connections.map((connection) => {
              const state = readiness(connection, connection.modes[mode].model);
              return <li key={connection.id}>
                <button type="button" aria-pressed={selected?.id === connection.id} onClick={() => setSelectedId(connection.id)} data-ready={state.key}>
                  <span className="jv-conn__name">{connection.label}{connection.active && <span className="jv-conn__in-use">In uso nella chat</span>}</span>
                  <span className="jv-conn__kind">{providerShort[connection.provider]}{connection.accountEmail ? ` · ${connection.accountEmail}` : connection.keyHint ? ` · chiave …${connection.keyHint}` : ""}</span>
                  <span className="jv-conn__state"><i aria-hidden="true" />{state.label}{run?.connectionId === connection.id ? " · risposta in corso" : ""}</span>
                </button>
              </li>;
            })}
          </ul>
          {selected && <ConnectionDetail key={selected.id} connection={selected} mode={mode} switching={switching} running={run?.connectionId === selected.id}
            catalogNote={catalogNote?.connectionId === selected.id ? catalogNote.text : null}
            onUse={() => void onUse(selected.id)} onReauth={() => void login(selected.id)} onRefreshCatalog={() => onRefreshCatalog(selected.id)}
            onPermissions={() => onTool("permissions")} onAct={act} />}
        </div>
      )}

      {(apiProvider || hasMock) && <details className="jv-conn__other">
        <summary>Altri tipi di connessione</summary>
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
      </details>}
    </div>
  );
}

function ConnectionDetail({ connection, mode, switching, running, catalogNote, onUse, onReauth, onRefreshCatalog, onPermissions, onAct }: {
  connection: AiConnection; mode: AiMode; switching: boolean; running: boolean; catalogNote: string | null;
  onUse: () => void; onReauth: () => void; onRefreshCatalog: () => void; onPermissions: () => void;
  onAct: (path: string, init: RequestInit, confirmText?: string) => Promise<boolean>;
}) {
  const [adminKey, setAdminKey] = useState("");
  const [newKey, setNewKey] = useState("");
  const keyRef = useRef<HTMLDetailsElement>(null);
  const model = connection.modes[mode].model;
  const ready = readiness(connection, model);
  const step = connectionNextStep(connection, ready);
  // Identità e possibilità di inviare sono stati distinti: un account può essere riconosciuto ma non utilizzabile.
  const identified = !["not_connected", "authenticating"].includes(connection.status);
  const identity = connection.accountEmail ?? (connection.keyHint ? `chiave …${connection.keyHint}` : connection.provider === "mock" ? "simulatore locale" : null);
  const primary = {
    use: <button type="button" className="jv-conn__primary" disabled={switching} onClick={onUse}>Usa nella chat</button>,
    chat: <button type="button" className="jv-conn__primary" onClick={onUse}>Apri la chat</button>,
    reauth: <button type="button" className="jv-conn__primary" onClick={onReauth}>Ricollega</button>,
    key: <button type="button" className="jv-conn__primary" onClick={() => { if (keyRef.current) { keyRef.current.open = true; keyRef.current.querySelector("input")?.focus(); } }}>Sostituisci la chiave</button>,
    remove: null,
  }[step.action ?? "remove"];
  return (
    <section className="jv-conn__detail" aria-labelledby={`jv-conn-${connection.id}`} data-ready={ready.key}>
      <header>
        <h3 id={`jv-conn-${connection.id}`}>{connection.label}</h3>
        {connection.active && <span className="jv-conn__in-use">In uso nella chat</span>}
      </header>
      <dl className="jv-conn__facts">
        <div><dt>Tipo</dt><dd>{providerNames[connection.provider]}</dd></div>
        <div><dt>Account</dt><dd>{identified ? `Identificato${identity ? ` · ${identity}` : ""}` : connection.status === "authenticating" ? "Accesso in corso" : "Non identificato"}</dd></div>
        <div><dt>Invio messaggi</dt><dd data-ok={ready.canSend}>{ready.canSend ? "Possibile" : "Non possibile"} · {ready.label.toLowerCase()}</dd></div>
        <div><dt>Modello ({modes.find((item) => item.id === mode)!.label.toLowerCase()})</dt><dd>{model ?? "Non scelto"}{connection.modes[mode].reasoningEffort ? ` · ragionamento ${effortLabels[connection.modes[mode].reasoningEffort!].toLowerCase()}` : ""}</dd></div>
        {running && <div><dt>In corso</dt><dd>Una risposta partita con questo account sta terminando.</dd></div>}
      </dl>
      <div className="jv-conn__next" role="status">
        <p><strong>Prossimo passo.</strong> {step.text}</p>
        <div className="jv-ai__actions">
          {primary}
          {connection.status === "connected" && <button type="button" onClick={onRefreshCatalog}>Aggiorna catalogo</button>}
          <button type="button" onClick={onPermissions}>Autorizzazioni</button>
        </div>
        {catalogNote && <p className="jv-ai__detail" role="status">{catalogNote}</p>}
      </div>
      {connection.provider === "openai-api" && (
        <details ref={keyRef} className="jv-conn__keys">
          <summary>Chiave API e costi</summary>
          <div className="jv-ai__keys">
            <label>Nuova chiave <input type="password" autoComplete="off" value={newKey} onChange={(event) => setNewKey(event.target.value)} placeholder="sk-…" /></label>
            <button type="button" disabled={!newKey} onClick={() => void onAct(`/ai/connections/${connection.id}/api-key`, { method: "PUT", body: JSON.stringify({ apiKey: newKey }) }).then(() => setNewKey(""))}>Sostituisci</button>
            <label>Admin key facoltativa (solo lettura costi) <input type="password" autoComplete="off" value={adminKey} onChange={(event) => setAdminKey(event.target.value)} placeholder={connection.hasAdminKey ? "configurata" : "sk-admin-…"} /></label>
            <button type="button" disabled={!adminKey} onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey }) }).then(() => setAdminKey(""))}>Salva</button>
            {connection.hasAdminKey && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/admin-key`, { method: "PUT", body: JSON.stringify({ adminKey: null }) })}>Rimuovi Admin key</button>}
          </div>
        </details>
      )}
      <details className="jv-menu jv-conn__more" onKeyDown={closeMenuOnEscape}>
        <summary>Altre azioni</summary>
        <div className="jv-menu__panel jv-menu__panel--list" role="group" aria-label={`Altre azioni per ${connection.label}`}>
          {connection.provider === "openai-chatgpt-plan" && step.action !== "reauth" && <button type="button" onClick={onReauth}>Ricollega</button>}
          {connection.status !== "not_connected" && <button type="button" onClick={() => void onAct(`/ai/connections/${connection.id}/disconnect`, json({}), `Scollegare «${connection.label}»? I token vengono revocati e cancellati.`)}>Scollega</button>}
          <button type="button" className="jv-conn__danger" onClick={() => void onAct(`/ai/connections/${connection.id}`, { method: "DELETE" }, `Rimuovere «${connection.label}»? Le conversazioni restano in THE PLAN.`)}>Rimuovi</button>
        </div>
      </details>
    </section>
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
