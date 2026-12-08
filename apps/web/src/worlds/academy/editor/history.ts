/**
 * Sprint 07 · document-level undo/redo for the knowledge editor. Pure and immutable: typing in the same field within a short
 * interval is one step (like a word processor), structural changes (add, move, delete a block) are always their own step.
 */
export interface History<T> { past: T[]; present: T; future: T[]; group: string | null; at: number }

const LIMIT = 200;
const COALESCE_MS = 900;

export const createHistory = <T,>(present: T): History<T> => ({ past: [], present, future: [], group: null, at: 0 });

export function record<T>(h: History<T>, next: T, group: string | null = null, now = Date.now()): History<T> {
  if (Object.is(next, h.present)) return h;
  if (group && group === h.group && now - h.at < COALESCE_MS) return { ...h, present: next, future: [], at: now };
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], group, at: now };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future], group: null, at: 0 };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), group: null, at: 0 };
}

/** Replaces the whole history (a document loaded from the server or a recovered draft is a new starting point). */
export const reset = createHistory;
