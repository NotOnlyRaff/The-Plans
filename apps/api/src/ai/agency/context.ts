/**
 * Sprint 05.3 · porta verso il Context Engine del branch Mind (contratto parallelo dello Sprint 05).
 * `composeContext(input, signal)` è l'unico punto di selezione prima dell'invio al modello.
 * I tipi seguono `packages/contracts/jarvis/context.d.ts` del branch Mind (ContextInput/ContextResult); all'integrazione
 * l'adapter passa `(input, signal) => composeContext(pool, input, signal)` tramite le opzioni del runtime.
 */

import type { ContextInput, ContextResult } from "@the-plan/contracts/context";
import type { MemorySourceRef } from "@the-plan/contracts/memory";

/** Sprint 05.7 · tipi unici del contratto condiviso (packages/contracts/jarvis/context.d.ts): nessuna copia divergente. */
export type AgentContextSourceRef = MemorySourceRef;
export type AgentContextInput = ContextInput;
export type AgentContextResult = ContextResult;

/**
 * Sprint 05.7 · il composer può esporre `authorizeForEgress`: il runtime lo richiama subito prima di OGNI invio al provider
 * (ogni passo del ciclo agentico e ogni nuovo tentativo), così una fonte revocata dopo il recupero non viene trasmessa.
 */
export type ContextComposer = ((input: AgentContextInput, signal: AbortSignal) => Promise<AgentContextResult>) & {
  authorizeForEgress?: (input: AgentContextInput, context: AgentContextResult, signal: AbortSignal) => Promise<unknown>;
};

/**
 * Fallback esplicito del contratto: solo messaggio corrente e istruzioni di base, senza cronologia, fonti o memoria.
 * Nessuna cronologia completa viene riaggiunta dal runtime.
 */
export const fallbackContext: ContextComposer = async (input, signal) => {
  if (signal.aborted) throw signal.reason;
  return {
    turns: [{ role: "user", content: input.currentMessage }],
    locallyConsulted: [],
    sharedSources: [],
    estimatedTokens: Math.ceil(input.currentMessage.length / 3),
    exclusions: ["Cronologia e memorie escluse: Context Engine non disponibile."],
    limitations: ["Fallback del contratto: solo il messaggio corrente."],
    truncated: false,
  };
};
