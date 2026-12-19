import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import { projectionHref } from "../missions/navigationContext";
import { worldHref, worlds } from "../worlds/registry";

/**
 * Sprint 09.4 · E3 · lettura di una proposta di un mondo (THE BODY e gli altri) nella chat. Funzioni pure: i collegamenti
 * vengono solo dagli ID scritti davvero (`result.world.records`), mai dalle operazioni proposte.
 */

/** Prefisso con cui THE BODY segna un esercizio chiesto ma assente dal catalogo (vedi `apps/api/src/worlds/body/agent.ts`). */
export const unmatchedPrefix = "Esercizio non trovato nel catalogo: ";
/** Sprint 09.5.A · prefisso di un nome con più esercizi possibili (la scheda lo mostra fra «Da scegliere»). */
export const ambiguousPrefix = "Esercizio da scegliere: ";

/** Sprint 09.5.B · le bozze di risparmio riguardano le missioni di ogni mondo: usano il motore dei mondi senza esserlo. */
export const savingsWorld = "savings";

export function worldTitle(worldId: string | null | undefined) {
  if (!worldId) return "Mondo";
  if (worldId === savingsWorld) return "Risparmi";
  return worlds.find((world) => world.id === worldId)?.title ?? worldId;
}

/** Parti della richiesta fuori dalla bozza: esercizi non trovati (nomi) e altre note del mondo. */
export function leftOut(proposal: Pick<JarvisProposal, "world">) {
  const notFound: string[] = [];
  const other: string[] = [];
  for (const item of proposal.world?.unsupported ?? []) {
    if (item.startsWith(unmatchedPrefix)) notFound.push(item.slice(unmatchedPrefix.length).replace(/^«|»$/gu, ""));
    else other.push(item);
  }
  return { notFound, other };
}

const linkRank = (label: string) => ["Apri la scheda", "Apri la sessione", "Apri la missione", "Apri l'esercizio"].indexOf(label);

export interface WorldRecordLink { id: string; label: string; href: string }

const bodyLinks: Record<string, { label: string; path: (id: string) => string; query?: (id: string) => Record<string, string> }> = {
  createProgram: { label: "Apri la scheda", path: (id) => `schede/${id}` },
  linkMission: { label: "Apri la missione", path: () => "missioni", query: (id) => ({ task: id }) },
  createExercise: { label: "Apri l'esercizio", path: (id) => `esercizi/${id}` },
  planSession: { label: "Apri la sessione", path: (id) => `allenamento/${id}` },
  createSession: { label: "Apri la sessione", path: (id) => `allenamento/${id}` },
};

/** Collegamenti ai record creati, derivati dal router del mondo. Senza un percorso noto resta il collegamento al mondo. */
export function recordLinks(proposal: Pick<JarvisProposal, "result" | "world">): WorldRecordLink[] {
  const written = proposal.result?.world;
  if (!written) return [];
  if (written.worldId === savingsWorld) {
    return written.records.filter((record) => record.op === "mission").map(({ id }) => ({ id, label: "Apri la missione", href: projectionHref(id) }));
  }
  const links: WorldRecordLink[] = [];
  for (const record of written.records) {
    const known = written.worldId === "body" ? bodyLinks[record.op] : undefined;
    if (known) links.push({ id: record.id, label: known.label, href: worldHref(written.worldId, known.path(record.id), known.query?.(record.id)) });
  }
  // Sprint 09.5.A · la scheda (o la sessione) è il collegamento principale; esercizi personali per ultimi.
  if (written.worldId === "body") links.sort((a, b) => linkRank(a.label) - linkRank(b.label));
  if (!links.length && written.records.length) links.push({ id: written.worldId, label: `Apri ${worldTitle(written.worldId)}`, href: worldHref(written.worldId) });
  return links;
}

export const worldStatusLabels: Record<JarvisProposal["status"], string> = {
  draft: "Bozza", awaiting_confirmation: "Bozza", applied: "Salvata", rejected: "Scartata", expired: "Scaduta", failed: "Non salvata",
};
