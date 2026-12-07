import type { JarvisProposal } from "../../../../packages/contracts/jarvis-experience.js";
import { aiRequest } from "./aiClient";

type Request = <T>(path: string, init?: RequestInit) => Promise<T>;

/** A click authorizes exactly the revision shown, after a fresh server read. */
export async function confirmReviewedProposal(
  reviewed: Pick<JarvisProposal, "id" | "revision" | "hash" | "status">,
  approve: () => boolean,
  request: Request = aiRequest,
  /** Sprint 06.5 · strategic proposals: indexes of the operations to apply (omitted = all). */
  selected?: number[],
): Promise<boolean> {
  const current = await request<JarvisProposal>(`/ai/proposals/${reviewed.id}`);
  if (current.revision !== reviewed.revision || current.hash !== reviewed.hash || current.status !== "awaiting_confirmation") {
    throw new Error("La proposta è cambiata. Rileggi l'anteprima aggiornata prima di confermare.");
  }
  if (!approve()) return false;
  await request(`/ai/proposals/${reviewed.id}/confirm`, {
    method: "POST",
    body: JSON.stringify({ revision: current.revision, hash: current.hash, confirmationKey: crypto.randomUUID(), ...(selected ? { selected } : {}) }),
  });
  return true;
}
