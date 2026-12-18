import type { TaskPriority, TaskStatus, TaskSummary } from "@the-plan/contracts";

export const MISSION_STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "Da fare",
  IN_PROGRESS: "In corso",
  WAITING: "In attesa",
  BLOCKED: "Bloccata",
  COMPLETED: "Completata",
  CANCELLED: "Annullata",
};

export const MISSION_PRIORITY_LABELS: Record<TaskPriority, string> = {
  CRITICAL: "Critica",
  HIGH: "Alta",
  MEDIUM: "Normale",
  LOW: "Bassa",
};

export const INLINE_STATUS_OPTIONS: readonly { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "Da fare" },
  { value: "IN_PROGRESS", label: "In corso" },
  { value: "WAITING", label: "In attesa" },
  { value: "BLOCKED", label: "Bloccata" },
];

export const INLINE_PRIORITY_OPTIONS: readonly { value: TaskPriority; label: string }[] = [
  { value: "LOW", label: "Bassa" },
  { value: "MEDIUM", label: "Normale" },
  { value: "HIGH", label: "Alta" },
  { value: "CRITICAL", label: "Critica" },
];

export function isTaskActive(status: TaskStatus): boolean {
  return status !== "COMPLETED" && status !== "CANCELLED";
}

export function foldMissionText(value: string): string {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export interface MissionTreeNode {
  task: TaskSummary;
  depth: number;
  children: MissionTreeNode[];
  /** True when the task has a parentId that is not present in the rendered visible hierarchy. */
  orphanedParent: boolean;
  /** Parent title if known from `allTasks` when the parent is outside the visible subset. */
  parentTitle: string | null;
  /** True when pulled in solely as an ancestor context for a matching child during search. */
  contextOnly: boolean;
}

export interface BuildMissionHierarchyOptions {
  /** Tasks matching the active filter and search query. */
  visibleTasks: readonly TaskSummary[];
  /** Tasks matching the status/area filter before text search (used to keep ancestor context during search). */
  poolTasks?: readonly TaskSummary[];
  /** Full unfiltered task list when available (used to resolve parent titles for orphaned children). */
  allTasks?: readonly TaskSummary[];
  /** Non-empty when a text search filter is active. */
  searchQuery?: string;
}

/**
 * Sprint 08.1 · Builds a cycle-safe, deterministic parent → children hierarchy from canonical TaskSummary lists.
 * Guarantees no visible mission disappears under filters or search:
 * - If a child is visible while its parent is completed / in another area / absent, it is promoted to root with `orphanedParent: true`.
 * - During text search, matching children pull in their ancestors from `poolTasks` (if loaded) as `contextOnly` branches.
 */
export function buildMissionHierarchy({
  visibleTasks,
  poolTasks,
  allTasks,
  searchQuery = "",
}: BuildMissionHierarchyOptions): MissionTreeNode[] {
  const pool = poolTasks ?? visibleTasks;
  const all = allTasks ?? pool;

  const poolMap = new Map<string, TaskSummary>(pool.map((task) => [task.id, task]));
  const allMap = new Map<string, TaskSummary>(all.map((task) => [task.id, task]));
  const orderIndex = new Map<string, number>();
  pool.forEach((task, idx) => orderIndex.set(task.id, idx));
  visibleTasks.forEach((task, idx) => {
    if (!orderIndex.has(task.id)) orderIndex.set(task.id, pool.length + idx);
  });

  const effectiveMap = new Map<string, TaskSummary>();
  const contextOnlyIds = new Set<string>();

  for (const task of visibleTasks) {
    effectiveMap.set(task.id, task);
  }

  if (searchQuery.trim()) {
    for (const task of visibleTasks) {
      const seen = new Set<string>([task.id]);
      let cursor = task.parentId;
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor);
        const parent = poolMap.get(cursor);
        if (!parent) break;
        if (!effectiveMap.has(parent.id)) {
          effectiveMap.set(parent.id, parent);
          contextOnlyIds.add(parent.id);
        }
        cursor = parent.parentId;
      }
    }
  }

  const effectiveList = [...effectiveMap.values()];
  const childrenByParent = new Map<string, TaskSummary[]>();
  const rootCandidates: TaskSummary[] = [];

  for (const task of effectiveList) {
    if (task.parentId && effectiveMap.has(task.parentId) && task.parentId !== task.id) {
      const siblings = childrenByParent.get(task.parentId) ?? [];
      siblings.push(task);
      childrenByParent.set(task.parentId, siblings);
    } else {
      rootCandidates.push(task);
    }
  }

  // Sort roots in their original query order so importance/filter ordering is preserved.
  rootCandidates.sort((a, b) => (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));

  // Sort children deterministically: sortOrder → original query order → createdAt → title.
  for (const siblings of childrenByParent.values()) {
    siblings.sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      const idxDiff = (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
      if (idxDiff !== 0) return idxDiff;
      const dateDiff = a.createdAt.localeCompare(b.createdAt);
      if (dateDiff !== 0) return dateDiff;
      return a.title.localeCompare(b.title, "it-IT");
    });
  }

  const placed = new Set<string>();

  function buildNode(task: TaskSummary, depth: number, ancestry: Set<string>): MissionTreeNode {
    placed.add(task.id);
    const nextAncestry = new Set(ancestry);
    nextAncestry.add(task.id);
    const rawChildren = childrenByParent.get(task.id) ?? [];
    const children: MissionTreeNode[] = [];
    for (const child of rawChildren) {
      if (nextAncestry.has(child.id)) continue;
      children.push(buildNode(child, depth + 1, nextAncestry));
    }
    const orphanedParent = Boolean(task.parentId && !effectiveMap.has(task.parentId));
    const parentTitle = orphanedParent && task.parentId ? (allMap.get(task.parentId)?.title ?? task.parentTitle ?? null) : null;
    return {
      task,
      depth,
      children,
      orphanedParent,
      parentTitle,
      contextOnly: contextOnlyIds.has(task.id),
    };
  }

  const roots = rootCandidates.map((task) => buildNode(task, 0, new Set()));

  // Pure-cycle safety net: if corrupted data forms a closed parent loop with no external root,
  // promote the first unplaced member to root so zero missions are ever silently dropped.
  for (const task of effectiveList) {
    if (!placed.has(task.id)) {
      roots.push(buildNode(task, 0, new Set()));
    }
  }

  return roots;
}

/** Returns `taskId` plus every descendant id reachable via `parentId` links (cycle-safe). */
export function descendantIdsOf(
  taskId: string,
  tasks: readonly Pick<TaskSummary, "id" | "parentId">[],
): Set<string> {
  const byParent = new Map<string, string[]>();
  for (const task of tasks) {
    if (!task.parentId) continue;
    const list = byParent.get(task.parentId) ?? [];
    list.push(task.id);
    byParent.set(task.parentId, list);
  }
  const found = new Set<string>([taskId]);
  const queue = [taskId];
  for (let i = 0; i < queue.length; i += 1) {
    for (const childId of byParent.get(queue[i]!) ?? []) {
      if (found.has(childId)) continue;
      found.add(childId);
      queue.push(childId);
    }
  }
  return found;
}

export function loadClosedBranches(storageKey: string): Set<string> {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveClosedBranches(storageKey: string, closed: Set<string>): void {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify([...closed]));
  } catch {
    /* Storage optional when unavailable */
  }
}

export function progressOf(task: Pick<TaskSummary, "childCount" | "completedChildren">) {
  const { childCount: total, completedChildren: done } = task;
  if (!total) return null;
  const percent = done === total ? 100 : Math.min(99, Math.round(100 * done / total));
  return { percent, label: `${done} di ${total} · ${percent}%` };
}

/** World lists already contain every status. Keep completed descendants in their existing order. */
export function activeBranches(tasks: readonly TaskSummary[]) {
  const pool = new Map(tasks.map(t => [t.id, t]));
  return tasks.filter(task => {
    let cursor: TaskSummary | undefined = task;
    for (let depth = 0; cursor && depth < 12; depth++) {
      if (cursor.deletedAt || cursor.status === "CANCELLED") return false;
      if (isTaskActive(cursor.status)) return true;
      cursor = cursor.parentId ? pool.get(cursor.parentId) : undefined;
    }
    return false;
  });
}
