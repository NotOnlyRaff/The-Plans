import type { AiConnection, AiConnectionStatus, AiConversation, AiMessage, AiModel, AiReasoningEffort, AiSendRequest, AiStreamEvent } from "@the-plan/contracts";
import type { JarvisAgentEvent } from "@the-plan/contracts/jarvis-experience";
import { RequestError } from "../missions/missionClient";

export { missionRequest as aiRequest } from "../missions/missionClient";

/** Etichette di stato della console Jarvis (Sprint 05.1). */
export const statusLabels: Record<AiConnectionStatus | "generating" | "none", string> = {
  none: "Non collegato",
  not_connected: "Non collegato",
  authenticating: "Autenticazione in corso",
  connected: "Collegato",
  plan_not_authorized: "Utilizzo del piano non autorizzato",
  credentials_expired: "Credenziali scadute",
  limit_reached: "Limite raggiunto",
  unavailable: "Connessione indisponibile",
  error: "Errore",
  generating: "Generazione in corso",
};

export function panelStatus(connection: AiConnection | null | undefined, generating: boolean) {
  if (generating) return { key: "generating" as const, label: statusLabels.generating };
  const key = connection ? connection.status : "none";
  return { key, label: statusLabels[key] };
}

/**
 * Sprint 08 · prontezza della connessione per l'invio, distinta dallo stato tecnico: identità collegata ma piano non concesso,
 * credenziali scadute o revocate, temporaneamente non verificabile, valida ma senza modello scelto, pronta.
 */
export type Readiness = { key: "none" | "signing_in" | "disconnected" | "not_authorized" | "expired" | "unverifiable" | "limited" | "error" | "no_model" | "ready"; label: string; detail: string; canSend: boolean };

export function readiness(connection: AiConnection | null | undefined, model: string | null | undefined): Readiness {
  if (!connection) return { key: "none", label: "Nessuna connessione", detail: "Collega un account dalla tab JARVIS · Connessioni.", canSend: false };
  switch (connection.status) {
    case "authenticating": return { key: "signing_in", label: "Accesso in corso", detail: "Completa l'accesso nella finestra OpenAI, oppure annullalo in Connessioni.", canSend: false };
    case "not_connected": return { key: "disconnected", label: "Non collegata", detail: "Ricollega l'account in Connessioni (tab JARVIS).", canSend: false };
    case "plan_not_authorized": return { key: "not_authorized", label: "Identità collegata, piano non autorizzato", detail: "L'accesso non ha concesso l'uso del piano: «Ricollega» in Connessioni richiede di nuovo il consenso.", canSend: false };
    case "credentials_expired": return { key: "expired", label: "Credenziali scadute o revocate", detail: connection.statusDetail ?? "Ricollega l'account in Connessioni: le credenziali non sono più valide.", canSend: false };
    case "unavailable": return { key: "unverifiable", label: "Temporaneamente non verificabile", detail: connection.statusDetail ?? "OpenAI non raggiungibile: riprova più tardi. Le credenziali non sono state cancellate.", canSend: true };
    case "limit_reached": return { key: "limited", label: "Limite raggiunto", detail: connection.statusDetail ?? "Limite d'uso raggiunto: riprova più tardi.", canSend: true };
    case "error": return { key: "error", label: "Errore", detail: connection.statusDetail ?? "Ultima richiesta non riuscita.", canSend: true };
    default: return model
      ? { key: "ready", label: "Pronta all'invio", detail: "", canSend: true }
      : { key: "no_model", label: "Collegata, modello non scelto", detail: "Scegli un modello per questa modalità prima di inviare.", canSend: false };
  }
}

export type NextStep = { text: string; action: "use" | "chat" | "reauth" | "key" | "remove" | null };

/**
 * Rifinitura del Reattore · cosa serve per poter scrivere con questa connessione: un testo e una sola azione, la più utile.
 * Avere identificato l'account e poterlo usare per inviare sono stati distinti (vedi `readiness`).
 */
export function connectionNextStep(connection: AiConnection, ready: Readiness): NextStep {
  switch (ready.key) {
    case "ready": return connection.active ? { text: "Pronta: risponde nella chat.", action: "chat" } : { text: "Pronta: selezionala per scrivere con questo account.", action: "use" };
    case "no_model": return { text: "Identità verificata. Scegli un modello nella chat prima di inviare.", action: connection.active ? "chat" : "use" };
    case "signing_in": return { text: "Completa l'accesso nella finestra OpenAI. Se l'hai chiusa, ricollega.", action: connection.provider === "openai-chatgpt-plan" ? "reauth" : null };
    case "disconnected": case "expired": case "not_authorized":
      if (connection.provider === "openai-chatgpt-plan") return { text: "Serve un nuovo accesso a ChatGPT: «Ricollega» apre la finestra di OpenAI.", action: "reauth" };
      if (connection.provider === "openai-api") return { text: "Serve una chiave di progetto valida: sostituiscila in «Chiave API».", action: "key" };
      return { text: "Il simulatore non si ricollega: rimuovilo e aggiungine uno nuovo.", action: "remove" };
    case "unverifiable": case "limited": case "error":
      return { text: `${ready.detail} Puoi comunque provare a inviare.`, action: connection.active ? "chat" : "use" };
    default: return { text: ready.detail, action: null };
  }
}

/** Sprint 08 · etichetta che distingue due connessioni con lo stesso nome (email dell'account o ultime cifre della chiave). */
export function connectionName(connection: Pick<AiConnection, "label" | "accountEmail" | "keyHint">) {
  const hint = connection.accountEmail ?? (connection.keyHint ? `chiave …${connection.keyHint}` : null);
  return hint ? `${connection.label} · ${hint}` : connection.label;
}

export const effortLabels: Record<AiReasoningEffort, string> = {
  none: "Nessuno", minimal: "Minimo", low: "Basso", medium: "Medio", high: "Alto", xhigh: "Molto alto", max: "Massimo",
};

export const tierLabels: Record<NonNullable<AiModel["tier"]>, string> = {
  flagship: "massima qualità", balanced: "bilanciato", fast: "rapido", efficient: "economico",
};

export const providerNames: Record<AiConnection["provider"], string> = {
  "openai-chatgpt-plan": "Abbonamento ChatGPT",
  "openai-api": "OpenAI API · a consumo",
  mock: "Simulatore · nessuna AI reale",
};

/** Divide un flusso SSE in eventi: tollera blocchi spezzati fra più chunk. */
export function createSseParser<T extends { type: string } = AiStreamEvent>(onEvent: (event: T) => void) {
  let buffer = "";
  let pendingCR = false;
  return (chunk: string, final = false) => {
    if (pendingCR) chunk = "\r" + chunk;
    pendingCR = !final && chunk.endsWith("\r");
    buffer += (pendingCR ? chunk.slice(0,-1) : chunk).replace(/\r\n?/gu, "\n");
    let index: number;
    while ((index = buffer.indexOf("\n\n")) >= 0) {
      emit(buffer.slice(0, index));
      buffer = buffer.slice(index + 2);
    }
    if (final && buffer.trim()) { emit(buffer); buffer = ""; }
  };
  function emit(block: string) {
    const data = block.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
    if (!data) return;
    try { onEvent(JSON.parse(data) as T); } catch { /* blocco non valido ignorato */ }
  }
}

/**
 * Sprint 08 · esito incerto di un invio: la richiesta potrebbe essere arrivata (rete caduta prima di `accepted`) oppure lo
 * stream si è chiuso senza un esito. Va riconciliato con la cronologia prima di proporre un nuovo invio.
 */
export class UncertainSend extends Error {
  constructor(readonly accepted: boolean) {
    super(accepted
      ? "Connessione interrotta durante la risposta. Verifico lo stato nella cronologia."
      : "Esito dell'invio non verificato: la richiesta potrebbe essere arrivata. «Riprova» ripresenta lo stesso invio senza duplicarlo.");
  }
}

export type StreamOutcome = "done" | "error" | "in_progress";

/**
 * Invia un messaggio e legge lo stream SSE dell'AI Gateway locale.
 * Un rifiuto esplicito dell'API è un `RequestError` (con il corpo, per esempio la selezione corrente di un conflitto);
 * una rete caduta o uno stream senza esito è `UncertainSend`. L'annullamento locale propaga l'AbortError.
 */
export async function streamMessage(conversationId: string, body: AiSendRequest, onEvent: (event: AiStreamEvent | JarvisAgentEvent) => void, signal?: AbortSignal): Promise<StreamOutcome> {
  let response: Response;
  try {
    response = await fetch(`/api/ai/conversations/${conversationId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new UncertainSend(false);
  }
  if (!response.ok || !response.body) {
    const error = await response.json().catch(() => undefined) as ({ message?: string; code?: string } & Record<string, unknown>) | undefined;
    // Il proxy locale non ha raggiunto l'API (o l'ha persa durante la richiesta): l'invio potrebbe essere arrivato.
    if ([502, 503, 504].includes(response.status) && (!error || error.code === "api_unreachable")) throw new UncertainSend(false);
    throw new RequestError(error?.message || "Servizio AI locale non disponibile.", response.status, error ?? {});
  }
  let accepted = false;
  let outcome: StreamOutcome | null = null;
  const parse = createSseParser<AiStreamEvent | JarvisAgentEvent>(event => {
    if (event.type === "accepted") accepted = true;
    if (event.type === "done" || event.type === "error" || event.type === "in_progress") outcome = event.type;
    onEvent(event);
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parse(decoder.decode(value, { stream: true }));
    }
    parse(decoder.decode(), true);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new UncertainSend(accepted);
  } finally {
    reader.releaseLock();
  }
  if (!outcome) throw new UncertainSend(accepted);
  return outcome;
}

/**
 * Sprint 08 · raggruppa i delta per frame: il primo testo si mostra subito (nessuna attesa del frame), i successivi al più
 * una volta per frame, così la chat non si ridisegna per ogni token. `flush` consegna il testo accumulato (prima dell'esito).
 */
export function createDeltaBuffer(apply: (text: string) => void, schedule: (callback: () => void) => unknown = nextFrame) {
  let pending = "";
  let scheduled = false;
  let closed = false;
  let first = true;
  const flush = () => {
    scheduled = false;
    if (!pending || closed) return;
    const text = pending;
    pending = "";
    apply(text);
  };
  return {
    push(text: string) {
      if (closed || !text) return;
      if (first) { first = false; apply(text); return; }
      pending += text;
      if (!scheduled) { scheduled = true; schedule(flush); }
    },
    flush,
    close() { flush(); closed = true; },
  };
}

/** Il prossimo frame, con un limite di 100 ms: in una scheda coperta o rallentata il testo non resta fermo in attesa del frame. */
function nextFrame(callback: () => void) {
  let done = false;
  const run = () => { if (!done) { done = true; callback(); } };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
  setTimeout(run, 100);
}

/** Sprint 08 · invio in sospeso nella scheda: sopravvive a ricarica e cambio vista, finché l'esito non è noto. */
export interface PendingSend {
  conversationId: string;
  idempotencyKey: string;
  content: string;
  connectionId: string;
  startedAt: string;
  /** Sprint 08.4 · bozze mostrate quando il messaggio è stato scritto: un nuovo tentativo le riporta identiche. */
  shownDrafts?: import("@the-plan/contracts/proposals").ShownMissionDraft[];
}

const pendingKey = "the-plan:jarvis:pending-send";
const openKey = "the-plan:jarvis:open-conversation";

function session(): Storage | null {
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
}

/** Solo sessionStorage (la scheda corrente): nessun segreto, nessun token; il testo resta finché l'esito non è verificato. */
export const pendingSends = {
  read(): PendingSend | null {
    try {
      const value = JSON.parse(session()?.getItem(pendingKey) ?? "null") as PendingSend | null;
      return value && typeof value.idempotencyKey === "string" && typeof value.conversationId === "string" && typeof value.content === "string" ? value : null;
    } catch { return null; }
  },
  write(value: PendingSend) { try { session()?.setItem(pendingKey, JSON.stringify(value)); } catch { /* quota o modalità privata */ } },
  clear(key?: string) {
    if (key && pendingSends.read()?.idempotencyKey !== key) return;
    try { session()?.removeItem(pendingKey); } catch { /* ignorato */ }
  },
};

export const openConversationMemory = {
  read() { try { return session()?.getItem(openKey) ?? null; } catch { return null; } },
  write(id: string | null) { try { if (id) session()?.setItem(openKey, id); else session()?.removeItem(openKey); } catch { /* ignorato */ } },
};

/** L'invio in sospeso risulta accettato se la conversazione contiene il messaggio utente con quel testo, dopo l'avvio. */
export function findAcceptedSend(conversation: AiConversation, pending: PendingSend): { user: AiMessage; reply: AiMessage | null } | null {
  const start = Date.parse(pending.startedAt) - 60_000;
  const index = conversation.messages.findIndex((message) => message.role === "user" && message.content === pending.content && Date.parse(message.createdAt) >= start);
  if (index < 0) return null;
  const reply = conversation.messages.slice(index + 1).find((message) => message.role === "assistant") ?? null;
  return { user: conversation.messages[index]!, reply };
}

/** Unisce una pagina recente con i messaggi precedenti già caricati (polling e riaperture non perdono lo storico mostrato). */
export function mergeConversation(previous: AiConversation | null, next: AiConversation): AiConversation {
  if (!previous || previous.id !== next.id || !next.hasEarlier) return next;
  const first = next.messages[0];
  const cut = first ? previous.messages.findIndex((message) => message.id === first.id) : -1;
  if (cut <= 0) return next;
  return { ...next, messages: [...previous.messages.slice(0, cut), ...next.messages], hasEarlier: previous.hasEarlier ?? next.hasEarlier };
}

/** Aggiorna o aggiunge messaggi per ID, nell'ordine della conversazione. */
export function upsertMessages(conversation: AiConversation, messages: AiMessage[]): AiConversation {
  const list = [...conversation.messages];
  for (const message of messages) {
    const index = list.findIndex((item) => item.id === message.id);
    if (index >= 0) list[index] = message; else list.push(message);
  }
  return { ...conversation, messages: list, generating: list.some((message) => message.status === "pending" || message.status === "streaming") };
}

export function newIdempotencyKey() {
  return crypto.randomUUID().replaceAll("-", "");
}

export function formatTokens(value: number | null | undefined) {
  return value === null || value === undefined ? "—" : new Intl.NumberFormat("it-IT").format(value);
}

export function formatUsd(value: number | null | undefined) {
  return value === null || value === undefined ? "Non disponibile" : `${value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} USD`;
}

/** Avvisa le altre viste (console circolare) che lo stato di JARVIS AI è cambiato. */
export const aiChangeEvent = "the-plan:ai-change";
export function announceAiChange() {
  window.dispatchEvent(new Event(aiChangeEvent));
}
