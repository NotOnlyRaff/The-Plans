import type { Pool } from "pg";
import type { ContextInput, ContextResult } from "../../../../packages/contracts/context.js";
import { authorizeContextForEgress } from "./authorize.js";
import { composeContext } from "./compose.js";

/** Plug into Agency's ContextComposer without modifying its runtime during parallel work. */
export function createContextComposer(pool: Pool): (input: ContextInput, signal: AbortSignal) => Promise<ContextResult> {
  return async (input, signal) => {
    const selected = await composeContext(pool, input, signal);
    return authorizeContextForEgress(pool, input, selected, signal);
  };
}
