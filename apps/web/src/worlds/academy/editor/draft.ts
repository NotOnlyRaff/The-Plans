import type { AcademyDocument } from "@the-plan/contracts/world-academy";

/**
 * Sprint 07 · local drafts of the knowledge editor. Every change is copied to this browser immediately; the copy is removed
 * only after the server confirmed the save. A draft is never shown as saved: it is offered back when the page is reopened.
 */
export interface PageDraft { baseVersion: number; title: string; kind: string; document: AcademyDocument; at: number }

const key = (pageId: string) => `the-plan.academy.draft.page.${pageId}`;

export function readDraft(pageId: string): PageDraft | null {
  try {
    const raw = localStorage.getItem(key(pageId));
    if (!raw) return null;
    const draft = JSON.parse(raw) as PageDraft;
    return draft && typeof draft.baseVersion === "number" && draft.document?.format === "academy-blocks/1" ? draft : null;
  } catch { return null; }
}

/** Returns false when the browser refused to store the copy (quota, private mode): the editor says so. */
export function writeDraft(pageId: string, draft: Omit<PageDraft, "at">) {
  try { localStorage.setItem(key(pageId), JSON.stringify({ ...draft, at: Date.now() })); return true; } catch { return false; }
}

export function clearDraft(pageId: string) {
  try { localStorage.removeItem(key(pageId)); } catch { /* nothing to clear */ }
}

export const sameDocument = (a: AcademyDocument, b: AcademyDocument) => JSON.stringify(a.blocks) === JSON.stringify(b.blocks);
