/**
 * Sprint 05.3 · porta verso il Context Engine del branch Mind (contratto parallelo dello Sprint 05).
 * `composeContext(input, signal)` è l'unico punto di selezione prima dell'invio al modello.
 * I tipi seguono `packages/contracts/context.d.ts` del branch Mind (ContextInput/ContextResult); all'integrazione
 * l'adapter passa `(input, signal) => composeContext(pool, input, signal)` tramite le opzioni del runtime.
 */

export interface AgentContextSourceRef {
  kind: string;
  id: string;
  revision: string | null;
  title: string | null;
  location: string | null;
  observedAt: string;
  environment: "personal" | "demo" | "test";
}

export interface AgentContextInput {
  environment: "personal" | "demo" | "test";
  localOwnerId: string;
  conversationId: string;
  conversationRevision: string;
  currentMessage: string;
  currentMessageId: string;
  connectionId: string;
  allowConversation: boolean;
  allowPersonalMemories: boolean;
  maxInputTokens: number;
}

export interface AgentContextResult {
  turns: { role: "user" | "assistant"; content: string }[];
  locallyConsulted: AgentContextSourceRef[];
  sharedSources: AgentContextSourceRef[];
  estimatedTokens: number;
  exclusions: string[];
  limitations: string[];
  truncated: boolean;
}

export type ContextComposer = (input: AgentContextInput, signal: AbortSignal) => Promise<AgentContextResult>;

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
    exclusions: ["Cronologia e memorie escluse: Context Engine non disponibile in questo branch."],
    limitations: ["Fallback del contratto: solo il messaggio corrente."],
    truncated: false,
  };
};
