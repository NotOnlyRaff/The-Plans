import type { StrategicRunOptions } from "@the-plan/contracts/agent";

/**
 * Sprint 06.5 · opens the one JARVIS console (Command Center projection) from another surface, e.g. a Guided Analysis.
 * It never sends anything by itself: it opens a conversation and prepares the strategic mode and a draft for the owner.
 */
export interface JarvisRequest { conversationId: string | null; strategic: StrategicRunOptions | null; draft: string }
export const jarvisRequestEvent = "the-plan:jarvis-request";
let pending: JarvisRequest | null = null;

export function requestJarvis(request: JarvisRequest) {
  pending = request;
  const event = new CustomEvent(jarvisRequestEvent, { detail: request, cancelable: true });
  // No Command Center on this page: go home, where the workspace opens the console and takes the pending request.
  if (window.dispatchEvent(event)) location.hash = "#/";
}

/** The console takes the request once; the workspace only peeks to know it must open the console. */
export function takeJarvisRequest() { const value = pending; pending = null; return value; }
export function hasJarvisRequest() { return pending !== null; }
