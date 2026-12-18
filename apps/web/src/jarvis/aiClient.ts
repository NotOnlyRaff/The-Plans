import type { AiConnection, AiConnectionStatus, AiSendRequest, AiStreamEvent } from "@the-plan/contracts";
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

/** Invia un messaggio e legge lo stream SSE dell'AI Gateway locale. */
export async function streamMessage(conversationId: string, body: AiSendRequest, onEvent: (event: AiStreamEvent | JarvisAgentEvent) => void, signal?: AbortSignal) {
  const response = await fetch(`/api/ai/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) {
    const error = await response.json().catch(() => undefined) as { message?: string; code?: string } | undefined;
    throw new RequestError(error?.message || "Servizio AI locale non disponibile.", response.status, error ?? {});
  }
  let terminal = false;
  const parse = createSseParser<AiStreamEvent | JarvisAgentEvent>(event => {
    if (event.type === "done" || event.type === "error") terminal = true;
    onEvent(event);
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parse(decoder.decode(value, { stream: true }));
  }
  parse(decoder.decode(), true);
  if (!terminal) throw Error("Connessione interrotta. Verifica la risposta nella cronologia prima di inviare di nuovo.");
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
