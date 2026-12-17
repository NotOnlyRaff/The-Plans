import type { Pool } from "pg";
import type { ContextInput, ContextResult } from "../../../../packages/contracts/jarvis/context.js";
import { authorizeContextForEgress } from "./authorize.js";
import { composeContext } from "./compose.js";

type Composer = ((input: ContextInput, signal: AbortSignal) => Promise<ContextResult>) & {
  authorizeForEgress: (input: ContextInput, context: ContextResult, signal: AbortSignal) => Promise<ContextResult>;
};

/**
 * Sprint 05.7 · unico Context Engine montato dal composition root (opzione `context` del runtime Agency).
 * Compone e autorizza; `authorizeForEgress` ripete la verifica prima di ogni invio successivo al provider.
 */
export function createContextComposer(pool: Pool): Composer {
  const composer = async (input: ContextInput, signal: AbortSignal) => {
    const selected = await composeContext(pool, input, signal);
    return authorizeContextForEgress(pool, input, selected, signal);
  };
  return Object.assign(composer, {
    authorizeForEgress: (input: ContextInput, context: ContextResult, signal: AbortSignal) => authorizeContextForEgress(pool, input, context, signal),
  });
}
