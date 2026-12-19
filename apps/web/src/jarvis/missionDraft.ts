import type { RecurrencePreview, RecurrenceRule } from "@the-plan/contracts";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionDraftChange, MissionOperation, ProposedMissionFields } from "@the-plan/contracts/proposals";
import { sectors } from "../cosmic/sectors";
import { computeRecurrencePreview } from "../missions/recurrencePreview";
import { worldForArea, worldHref } from "../worlds/registry";

/**
 * Sprint 08.4 · lettura di una bozza di missioni proposta in chat: dalle operazioni validate dal server all'albero mostrato.
 * Funzioni pure: nessun dato viene inventato, un valore assente resta assente.
 */
export interface DraftNode {
  ref: string;
  title: string;
  description: string | null;
  priority: NonNullable<ProposedMissionFields["priority"]> | null;
  estimatedMinutes: number | null;
  scheduledOn: string | null;
  dueOn: string | null;
  areaId: string | null;
  areaAssumed: boolean;
  /** Dentro una missione già esistente (ID reale), non in una creata da questa bozza. */
  existingParent: boolean;
  checklist: string[];
  /** Titoli delle missioni che bloccano questa (o «una missione esistente»). */
  after: string[];
  recurrence: { rule: Partial<RecurrenceRule>; preview: RecurrencePreview | null; effectiveFrom: string | null } | null;
  children: DraftNode[];
}

export interface DraftTree {
  roots: DraftNode[];
  /** Missioni create in tutto (padri e sotto-missioni). */
  count: number;
  /** Modifiche a missioni già esistenti (aggiornamenti, ricorrenze, sedute, checklist o dipendenze su ID reali). */
  edits: DraftEdit[];
}

/** Sprint 09.4 · una modifica a una missione esistente, con il prima → dopo calcolato dal server. */
export interface DraftEdit {
  key: string;
  targetId: string;
  /** Missione toccata, letta dal testo dell'anteprima («Modifica «Esame» · …»). */
  target: string | null;
  kind: "task" | "recurrence" | "occurrence" | "other";
  text: string;
  changes: { field: string; label: string; before: string | null; after: string | null }[];
}

const editKinds = new Set(["task", "recurrence", "occurrence"]);
const editLabels: Record<DraftEdit["kind"], string> = { task: "Modifica", recurrence: "Ricorrenza", occurrence: "Singola seduta", other: "Modifica" };

export function editLabel(edit: DraftEdit) {
  return editLabels[edit.kind];
}

function draftEdits(preview: JarvisProposal["preview"]): DraftEdit[] {
  return preview.filter((line) => line.targetId !== null).map((line, index) => ({
    key: `${line.targetId}-${index}`,
    targetId: line.targetId!,
    target: /«([^»]+)»/u.exec(line.text)?.[1] ?? null,
    kind: (editKinds.has(line.entity) ? line.entity : "other") as DraftEdit["kind"],
    text: line.text,
    changes: line.changes ?? [],
  }));
}

export function draftTree(proposal: Pick<JarvisProposal, "operations" | "preview">): DraftTree {
  const operations: MissionOperation[] = proposal.operations ?? [];
  const nodes = new Map<string, DraftNode>();
  const order: { node: DraftNode; parentRef: string | null }[] = [];
  for (const operation of operations) {
    if (operation.op !== "create") continue;
    const fields = operation.fields;
    const node: DraftNode = {
      ref: operation.ref, title: fields.title, description: fields.description?.trim() || null, priority: fields.priority ?? null,
      estimatedMinutes: typeof fields.estimatedMinutes === "number" && fields.estimatedMinutes > 0 ? fields.estimatedMinutes : null,
      scheduledOn: fields.scheduledOn ?? null,
      dueOn: fields.dueOn ?? null, areaId: fields.areaId ?? null, areaAssumed: operation.areaAssumed === true,
      existingParent: Boolean(operation.parentId), checklist: [...(operation.checklist ?? [])], after: [], recurrence: null, children: [],
    };
    nodes.set(operation.ref, node);
    order.push({ node, parentRef: operation.parentRef ?? null });
  }
  const roots: DraftNode[] = [];
  for (const { node, parentRef } of order) {
    const parent = parentRef ? nodes.get(parentRef) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  let existing = false;
  for (const operation of operations) {
    if (operation.op === "update" || operation.op === "patchOccurrence") { existing = true; continue; }
    if (operation.op === "setRecurrence") {
      const node = nodes.get(operation.task);
      if (node) {
        node.recurrence = {
          rule: operation.rule,
          preview: computeRecurrencePreview(operation.rule, 16),
          effectiveFrom: operation.effectiveFrom ?? null,
        };
      } else {
        existing = true;
      }
      continue;
    }
    if (operation.op === "addChecklist") {
      const node = nodes.get(operation.task);
      if (node) node.checklist.push(...operation.items); else existing = true;
    } else if (operation.op === "addDependency") {
      const node = nodes.get(operation.task);
      if (!node) { existing = true; continue; }
      const target = nodes.get(operation.dependsOn);
      node.after.push(target ? target.title : "una missione esistente");
    }
  }
  return { roots, count: nodes.size, edits: existing ? draftEdits(proposal.preview) : [] };
}

/** Tutti i nodi in ordine di lettura (padre prima dei figli). */
export function walk(nodes: DraftNode[]): DraftNode[] {
  return nodes.flatMap((node) => [node, ...walk(node.children)]);
}

/** «Crea missione con 3 sotto-missioni»: l'azione dice esattamente che cosa verrà salvato. */
export function createLabel(tree: DraftTree) {
  const roots = tree.roots.length;
  const subs = tree.count - roots;
  if (!roots) return "Applica le modifiche";
  const sub = (n: number) => `${n} ${n === 1 ? "sotto-missione" : "sotto-missioni"}`;
  if (roots === 1) return subs ? `Crea missione con ${sub(subs)}` : "Crea missione";
  return subs ? `Crea ${roots} missioni e ${sub(subs)}` : `Crea ${roots} missioni`;
}

export const priorityLabels: Record<NonNullable<ProposedMissionFields["priority"]>, string> = {
  CRITICAL: "Critica", HIGH: "Alta", MEDIUM: "Media", LOW: "Bassa",
};

/** Durata stimata leggibile: «45 min», «3 h», «1 h 30 min». */
export function formatMinutes(minutes: number | null | undefined) {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/**
 * Stima complessiva: la somma delle foglie (una missione padre con sotto-missioni stimate non si conta due volte).
 * `missing` conta le missioni senza stima che rendono la somma un minimo.
 */
export function totalEstimate(nodes: DraftNode[]): { minutes: number; missing: number } {
  let minutes = 0;
  let missing = 0;
  for (const node of nodes) {
    const below = node.children.length ? totalEstimate(node.children) : null;
    if (below && below.minutes > 0) { minutes += below.minutes; missing += below.missing; }
    else if (node.estimatedMinutes) minutes += node.estimatedMinutes;
    else missing += below ? below.missing || 1 : 1;
  }
  return { minutes, missing };
}

/** Scadenza («dueOn», giorno di calendario): «20 dic», con l'anno solo se diverso da quello corrente. */
export function formatDueOn(dueOn: string | null, today = new Date()) {
  if (!dueOn || !/^\d{4}-\d{2}-\d{2}$/u.test(dueOn)) return null;
  const [year, month, day] = dueOn.split("-").map(Number) as [number, number, number];
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "short", ...(year !== today.getFullYear() ? { year: "numeric" } : {}) });
}

export interface DraftWorld {
  areaId: string;
  title: string;
  accent: string;
  /** Mondo personale che mostra le missioni di quest'area, se esiste. */
  worldId: string | null;
  worldTitle: string | null;
}

export function draftWorld(areaId: string | null): DraftWorld | null {
  if (!areaId) return null;
  const sector = sectors.find((item) => item.id === areaId);
  const world = worldForArea(areaId);
  return { areaId, title: sector?.title ?? areaId, accent: sector?.accent ?? "#8de0f0", worldId: world?.id ?? null, worldTitle: world?.title ?? null };
}

/** Collegamento alla missione creata nella tab Missioni del suo mondo (stesso ID salvato dal server). */
export function missionWorldHref(world: DraftWorld | null, taskId: string) {
  return world?.worldId ? worldHref(world.worldId, "missioni", { task: taskId }) : null;
}

/** Segno accanto a una riga cambiata nell'ultima revisione. */
const folded = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("it-IT");

export function changeMark(change: MissionDraftChange | null | undefined, title: string): "added" | "merged" | "renamed" | "changed" | null {
  if (!change) return null;
  if (change.added.includes(title)) return "added";
  const renamed = change.renamed.find((item) => item.to === title);
  // stessa regola del server: il nuovo titolo contiene quello originale e quello di una sotto-missione tolta
  if (renamed && change.removed.some((other) => folded(title).includes(folded(renamed.from)) && folded(title).includes(folded(other)))) return "merged";
  if (renamed) return "renamed";
  if (change.changed.includes(title)) return "changed";
  return null;
}

export const markLabels = { added: "nuova", merged: "unita", renamed: "rinominata", changed: "modificata" } as const;

/** Bozze mostrate in una conversazione da inviare con il messaggio successivo (al massimo 5, la più recente per prima). */
export function shownDrafts(proposals: JarvisProposal[]) {
  return proposals
    .filter((proposal) => proposal.kind === "missions" && proposal.status === "awaiting_confirmation")
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5)
    .map(({ id, revision, hash }) => ({ proposalId: id, revision, hash }));
}

export const draftStatusLabels: Record<JarvisProposal["status"], string> = {
  draft: "Bozza", awaiting_confirmation: "Bozza", applied: "Creata", rejected: "Scartata", expired: "Scaduta", failed: "Non creata",
};
