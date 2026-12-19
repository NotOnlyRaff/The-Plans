import type {
  FocusBranch, FocusCounts, FocusLead, FocusMission, FocusProgress, FocusReason, FocusReasonKind, TaskPriority, TaskStatus,
} from "@the-plan/contracts";

/**
 * Sprint 09.2 · regola canonica delle missioni in primo piano. Pura e deterministica: nessun orologio, nessun database.
 *
 * Ordine: fascia di oggi → priorità del candidato → In corso → data più vecchia → scadenza prima di seduta prima di
 * pianificazione → orario → creazione della principale → id. Le ultime due chiavi rendono l'ordine totale.
 *
 * Una missione pianificata per un giorno passato, aperta e senza scadenza né altre date future, è un arretrato di oggi
 * distinto da «scaduta» ("planned-past"). Non vale per le serie e i loro passi: una seduta passata torna operativa
 * soltanto con Ripianifica.
 */
export interface FocusTask {
  id: string;
  parentId: string | null;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  sortOrder: number;
  version: number;
  /** ISO: confrontabile come testo. */
  createdAt: string;
  dueDate: string | null;
  dueTime: string | null;
  areaIds: readonly string[];
  /** Presente soltanto quando c'è una ricerca. */
  text?: string;
}

export interface FocusSession {
  taskId: string;
  key: string;
  originalDate: string | null;
  date: string;
  time: string | null;
  rescheduled: boolean;
  version: number;
  steps: readonly { id: string; title: string; completed: boolean }[];
}

/** Blocco pianificato e non concluso, non legato a una seduta di serie. */
export interface FocusPlan { taskId: string; date: string; endDate: string | null; time: string | null }

export interface FocusInput {
  today: string;
  tasks: readonly FocusTask[];
  plans?: readonly FocusPlan[];
  seriesIds?: readonly string[];
  /** Soltanto sedute ancora da svolgere con data effettiva oggi. */
  sessionsToday?: readonly FocusSession[];
  nextSessions?: readonly Omit<FocusSession, "steps" | "version">[];
}

export interface FocusScope { areaId?: string | null; q?: string }

const priorityRank: Record<TaskPriority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const reasonRank: Record<FocusReasonKind, number> = {
  overdue: 0, "due-today": 1, "rescheduled-today": 2, "session-today": 3, "planned-today": 4, "planned-past": 5,
  "due-later": 6, "session-later": 7, "planned-later": 8, undated: 9,
};
const todayKinds = new Set<FocusReasonKind>(["overdue", "due-today", "rescheduled-today", "session-today", "planned-today", "planned-past"]);

const isOpen = (task: FocusTask) => task.status !== "COMPLETED" && task.status !== "CANCELLED";
const text = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** I valori assenti seguono quelli presenti. */
const nullable = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : text(a, b));
const siblings = (a: FocusTask, b: FocusTask) => a.sortOrder - b.sortOrder || text(a.createdAt, b.createdAt) || text(a.id, b.id);

export function foldFocusText(value: string) {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

interface Candidate { task: FocusTask; reason: FocusReason; inProgress: boolean; position: number; session?: FocusSession }
interface Node { task: FocusTask; position: number; ancestors: FocusTask[]; template: boolean }
interface Branch { root: FocusTask; nodes: Node[] }
interface RankedBranch { mission: FocusMission; createdAt: string }

function compareReason(a: FocusReason, b: FocusReason) {
  return nullable(a.date, b.date) || reasonRank[a.kind] - reasonRank[b.kind] || nullable(a.time, b.time);
}

type Comparable = { reason: FocusReason; priority: TaskPriority; inProgress: boolean };
function compareRelevance(a: Comparable, b: Comparable) {
  return Number(todayKinds.has(b.reason.kind)) - Number(todayKinds.has(a.reason.kind))
    || priorityRank[a.priority] - priorityRank[b.priority]
    || Number(b.inProgress) - Number(a.inProgress)
    || compareReason(a.reason, b.reason);
}

function groupBy<T>(items: readonly T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(key(item));
    if (group) group.push(item);
    else groups.set(key(item), [item]);
  }
  return groups;
}

/** Costruisce una volta i rami; ogni ambito (Home, mondo, ricerca) legge lo stesso indice. */
export function createFocus(input: FocusInput) {
  const { today } = input;
  const byId = new Map(input.tasks.map((task) => [task.id, task]));
  const children = groupBy(input.tasks.filter((task) => task.parentId && byId.has(task.parentId)), (task) => task.parentId!);
  for (const list of children.values()) list.sort(siblings);
  const series = new Set(input.seriesIds ?? []);
  const plans = groupBy(input.plans ?? [], (plan) => plan.taskId);
  const nextSessions = new Map((input.nextSessions ?? []).map((session) => [session.taskId, session]));
  // Due sedute nello stesso giorno restano una sola voce: vale la prima ancora da svolgere.
  const sessions = new Map<string, FocusSession>();
  for (const session of [...(input.sessionsToday ?? [])].sort((a, b) => nullable(a.time, b.time) || text(a.key, b.key))) {
    if (!sessions.has(session.taskId)) sessions.set(session.taskId, session);
  }

  function reasonOf(task: FocusTask, inSeries: boolean): { reason: FocusReason; session?: FocusSession } {
    const found: { reason: FocusReason; session?: FocusSession }[] = [];
    if (task.dueDate) {
      const kind = task.dueDate < today ? "overdue" : task.dueDate === today ? "due-today" : "due-later";
      found.push({ reason: { kind, date: task.dueDate, time: task.dueTime } });
    }
    const session = sessions.get(task.id);
    if (session) {
      found.push({ session, reason: {
        kind: session.rescheduled ? "rescheduled-today" : "session-today",
        date: today, time: session.time, occurrenceKey: session.key, originalDate: session.originalDate,
      } });
    }
    const next = nextSessions.get(task.id);
    if (next) found.push({ reason: { kind: "session-later", date: next.date, time: next.time, occurrenceKey: next.key, originalDate: next.originalDate } });
    for (const plan of plans.get(task.id) ?? []) {
      if (plan.date <= today && (plan.endDate ?? plan.date) >= today) found.push({ reason: { kind: "planned-today", date: today, time: plan.date === today ? plan.time : null } });
      else if (plan.date > today) found.push({ reason: { kind: "planned-later", date: plan.date, time: plan.time } });
      else if (!inSeries) found.push({ reason: { kind: "planned-past", date: plan.date, time: plan.time } });
    }
    // La pianificazione passata spiega la missione solo se non esiste altro: una scadenza o una nuova data prevalgono.
    const rank = (kind: FocusReasonKind) => (kind === "planned-past" ? 2 : todayKinds.has(kind) ? 0 : 1);
    found.sort((a, b) => rank(a.reason.kind) - rank(b.reason.kind) || compareReason(a.reason, b.reason));
    return found[0] ?? { reason: { kind: "undated", date: null, time: null } };
  }

  const branches: Branch[] = [];
  const placed = new Set<string>();
  function addBranch(root: FocusTask) {
    const nodes: Node[] = [];
    const visit = (task: FocusTask, ancestors: FocusTask[]) => {
      if (placed.has(task.id)) return;
      placed.add(task.id);
      nodes.push({ task, position: nodes.length, ancestors, template: ancestors.some((ancestor) => series.has(ancestor.id)) });
      for (const child of children.get(task.id) ?? []) visit(child, [...ancestors, task]);
    };
    visit(root, []);
    if (nodes.some((node) => isOpen(node.task))) branches.push({ root, nodes });
  }
  for (const task of input.tasks) if (!task.parentId || !byId.has(task.parentId)) addBranch(task);
  // Dati corrotti con un ciclo: il ramo resta raggiungibile a partire dall'id minore.
  for (const task of [...input.tasks].sort((a, b) => text(a.id, b.id))) if (!placed.has(task.id)) addBranch(task);

  function progressOf(task: FocusTask): FocusProgress | null {
    if (series.has(task.id)) {
      const steps = sessions.get(task.id)?.steps ?? [];
      return steps.length ? { done: steps.filter((step) => step.completed).length, total: steps.length, of: "session" } : null;
    }
    const steps = (children.get(task.id) ?? []).filter((child) => child.status !== "CANCELLED");
    return steps.length ? { done: steps.filter((step) => step.status === "COMPLETED").length, total: steps.length, of: "steps" } : null;
  }

  function rankBranch({ root, nodes }: Branch, areaId: string | null, phrase: string): RankedBranch | null {
    const lineage = (node: Node) => [...node.ancestors, node.task];
    // Un passo segue il mondo dei suoi antenati: la principale del mondo porta con sé tutto il ramo.
    const inArea = (node: Node) => !areaId
      || (areaId === "none" ? lineage(node).every((task) => !task.areaIds.length) : lineage(node).some((task) => task.areaIds.includes(areaId)));
    const matched = new Set(phrase ? nodes.filter((node) => node.task.status !== "CANCELLED" && foldFocusText(node.task.text ?? node.task.title).includes(phrase)).map((node) => node.task.id) : []);
    const scoped = nodes.filter((node) => inArea(node) && (!phrase || lineage(node).some((task) => matched.has(task.id))));
    if (!scoped.some((node) => isOpen(node.task) || (phrase && matched.has(node.task.id)))) return null;

    const sessionSteps = new Set(nodes.flatMap((node) => (isOpen(node.task) ? sessions.get(node.task.id)?.steps ?? [] : [])
      .filter((step) => !step.completed).map((step) => step.id)));
    const candidates: Candidate[] = [];
    let openSteps = 0;
    for (const node of scoped) {
      if (!isOpen(node.task)) continue;
      const { reason, session } = reasonOf(node.task, node.template || series.has(node.task.id));
      const relevant = todayKinds.has(reason.kind);
      if (node.task !== root && (!node.template || relevant || sessionSteps.has(node.task.id))) openSteps += 1;
      if (node.template && !relevant) continue;
      candidates.push({
        task: node.task, reason, session, position: node.position,
        inProgress: node.task.status === "IN_PROGRESS" || Boolean(session?.steps.some((step) => step.completed)),
      });
    }
    const best = candidates.map((candidate) => ({ ...candidate, priority: candidate.task.priority }))
      .sort((a, b) => compareRelevance(a, b) || a.position - b.position)[0]
      ?? { task: root, priority: root.priority, reason: { kind: "undated", date: null, time: null } satisfies FocusReason, inProgress: false, position: 0 };
    const leadNode = nodes[best.position]!;
    const lead: FocusLead = {
      taskId: best.task.id, title: best.task.title, isStep: best.task !== root, status: best.task.status, priority: best.task.priority,
      inProgress: best.inProgress, reason: best.reason, progress: progressOf(best.task),
      path: leadNode.ancestors.slice(1).map(({ id, title }) => ({ id, title })),
    };
    const firstSessionStep = sessions.get(root.id)?.steps.find((step) => !step.completed);
    const firstChild = series.has(root.id) ? undefined : (children.get(root.id) ?? []).find((child) => isOpen(child) && scoped.some((node) => node.task === child));
    const next = lead.isStep ? null : firstSessionStep ?? firstChild ?? null;
    return {
      createdAt: root.createdAt,
      mission: {
        id: root.id, title: root.title, status: root.status, priority: root.priority, version: root.version, areaIds: [...root.areaIds],
        isSeries: series.has(root.id), band: todayKinds.has(lead.reason.kind) ? "today" : "other", lead,
        nextStep: next && { taskId: next.id, title: next.title }, progress: progressOf(root), openSteps,
        stepCount: sessions.get(root.id)?.steps.length ?? (children.get(root.id) ?? []).filter((child) => child.status !== "CANCELLED").length,
        contextOnly: !inArea(nodes[0]!),
        matches: nodes.filter((node) => matched.has(node.task.id) && inArea(node)).map(({ task }) => ({ taskId: task.id, title: task.title })),
      },
    };
  }

  /** I passi di una principale, nell'ordine manuale. Le date usano lo stesso vocabolario dell'elenco. */
  function branch(id: string): FocusBranch | null {
    const found = branches.find((entry) => entry.root.id === id);
    if (!found) return null;
    const session = sessions.get(id);
    const row = (task: FocusTask, depth: number, inSeries: boolean) => ({
      id: task.id, parentId: task.parentId, depth, title: task.title, status: task.status, priority: task.priority,
      version: task.version, reason: reasonOf(task, inSeries).reason, isSeries: series.has(task.id),
    });
    if (session) {
      return {
        id, of: "session", session: { key: session.key, version: session.version, originalDate: session.originalDate },
        steps: session.steps.map((step) => {
          const task = byId.get(step.id);
          return {
            id: step.id, parentId: id, depth: 1, title: step.title, status: step.completed ? "COMPLETED" : "TODO",
            priority: task?.priority ?? "MEDIUM", version: task?.version ?? 1, isSeries: false,
            reason: task ? reasonOf(task, true).reason : { kind: "undated", date: null, time: null },
          };
        }),
      };
    }
    const template = series.has(id);
    const nodes = found.nodes.slice(1).filter((node) => node.task.status !== "CANCELLED" && (template ? node.ancestors.length === 1 : !node.template));
    return { id, of: template ? "template" : "steps", session: null, steps: nodes.map((node) => row(node.task, node.ancestors.length, template)) };
  }

  /** Tutte le principali dell'ambito, già ordinate: la pagina si taglia soltanto dopo. */
  function read(scope: FocusScope = {}): { counts: FocusCounts; missions: FocusMission[] } {
    const phrase = foldFocusText((scope.q ?? "").trim());
    const ranked = branches.map((branch) => rankBranch(branch, scope.areaId ?? null, phrase)).filter((entry) => entry !== null)
      .sort((a, b) => compareRelevance(a.mission.lead, b.mission.lead) || text(a.createdAt, b.createdAt) || text(a.mission.id, b.mission.id));
    const missions = ranked.map((entry) => entry.mission);
    return {
      missions,
      counts: {
        main: missions.length,
        openSteps: missions.reduce((sum, mission) => sum + mission.openSteps, 0),
        mainToday: missions.filter((mission) => mission.band === "today").length,
      },
    };
  }
  return { read, branch };
}
