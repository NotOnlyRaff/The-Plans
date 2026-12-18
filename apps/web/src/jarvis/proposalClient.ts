import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import { aiRequest } from "./aiClient";
import { RequestError } from "../missions/missionClient";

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

/** Sprint 08.4 · esito di una bozza di missioni confermata dal pulsante. */
export interface DraftConfirmation {
  proposal: JarvisProposal;
  operation: { id: string; result: JarvisProposal["result"] };
  /** La bozza era già stata creata (stessa revisione) da un'altra conferma: stesso esito, nessuna seconda copia. */
  already: boolean;
}

/** La bozza mostrata non è più quella sul server: si mostra la revisione corrente, nulla viene applicato. */
export class DraftChanged extends Error {
  constructor(readonly current: JarvisProposal) {
    super(current.status === "awaiting_confirmation"
      ? `La bozza è stata aggiornata (revisione ${current.revision}): controlla la nuova versione prima di crearla.`
      : "La bozza non è più confermabile.");
  }
}

const keyStore = "the-plan:jarvis:draft-confirmations";
const memoryKeys = new Map<string, string>();

/**
 * Chiave stabile per bozza e revisione: lo stesso clic ripetuto (rete persa dopo il commit, ricarica) riusa la stessa chiave e
 * riceve lo stesso esito. Una revisione nuova ha una chiave nuova.
 */
export function draftConfirmationKey(id: string, revision: number, storage: Pick<Storage, "getItem" | "setItem"> | null = sessionStore()) {
  const name = `${id}:${revision}`;
  const known = memoryKeys.get(name) ?? readKeys(storage)[name];
  if (known) { memoryKeys.set(name, known); return known; }
  const created = crypto.randomUUID().replaceAll("-", "");
  memoryKeys.set(name, created);
  try { storage?.setItem(keyStore, JSON.stringify({ ...readKeys(storage), [name]: created })); } catch { /* facoltativo */ }
  return created;
}

function sessionStore() {
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
}
function readKeys(storage: Pick<Storage, "getItem"> | null): Record<string, string> {
  try { return JSON.parse(storage?.getItem(keyStore) ?? "{}") as Record<string, string>; } catch { return {}; }
}

const transient = (error: unknown) => error instanceof RequestError ? [0, 502, 503, 504].includes(error.status) && error.details.code !== "apply_failed" : error instanceof TypeError;

/**
 * Sprint 08.4 · «Crea missione con N sotto-missioni»: applica esattamente la revisione mostrata con lo stesso percorso del server
 * della frase «crea le missioni». Nuovi tentativi solo per errori di rete, con la stessa chiave; poi si rilegge lo stato.
 */
export async function confirmMissionDraft(reviewed: Pick<JarvisProposal, "id" | "revision" | "hash">, request: Request = aiRequest, attempts = 3): Promise<DraftConfirmation> {
  const current = await request<JarvisProposal>(`/ai/proposals/${reviewed.id}`);
  const same = current.revision === reviewed.revision && current.hash === reviewed.hash;
  if (current.status === "applied" && same && current.result) return { proposal: current, operation: { id: current.result.operationId, result: current.result }, already: true };
  if (!same || current.status !== "awaiting_confirmation") throw new DraftChanged(current);
  const body = JSON.stringify({ revision: reviewed.revision, hash: reviewed.hash, confirmationKey: draftConfirmationKey(reviewed.id, reviewed.revision) });
  for (let attempt = 1; ; attempt++) {
    try {
      const outcome = await request<{ proposal: JarvisProposal; operation: { id: string; result: JarvisProposal["result"] }; replayed: boolean }>(`/ai/proposals/${reviewed.id}/confirm`, { method: "POST", body });
      return { proposal: outcome.proposal, operation: outcome.operation, already: false };
    } catch (error) {
      if (error instanceof RequestError && error.status === 409 && error.details.code === "already_applied" && error.details.operation) {
        return { proposal: error.details.proposal as JarvisProposal, operation: error.details.operation as DraftConfirmation["operation"], already: true };
      }
      if (!transient(error) || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}
