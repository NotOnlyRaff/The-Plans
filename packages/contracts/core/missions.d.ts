export type TaskStatus = "TODO" | "IN_PROGRESS" | "WAITING" | "BLOCKED" | "COMPLETED" | "CANCELLED";
export type TaskPriority = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type PriorityMode = "MANUAL" | "ASSISTED";

export interface AreaTaskStats {
  pendingTasks: number;
  completedTasks: number;
  highPriorityTasks: number;
  inProgressTasks: number;
}

export interface GlobalTaskStats {
  totalActive: number;
  totalCompleted: number;
  totalInProgress: number;
  totalHighPriority: number;
  totalOverdue: number;
  totalCancelled: number;
  totalUnassigned?: number;
  totalUnassignedCompleted?: number;
}

export interface TaskSummary {
  id: string;
  title: string;
  description: string;
  notes: string;
  label: string;
  areaId: string | null;
  projectId: string | null;
  goalId: string | null;
  topicId: string | null;
  parentId: string | null;
  /** Contextual list only, when an active step can appear without its parent. */
  parentTitle?: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  importance: number | null;
  priorityMode: PriorityMode;
  essential: boolean | null;
  sortOrder: number;
  dueOn: string | null;
  dueAt: string | null;
  scheduledOn: string | null;
  startsAt: string | null;
  endsAt: string | null;
  nextScheduledDate?: string | null;
  plannedSessionCount?: number;
  estimatedMinutes: number | null;
  actualMinutes: number | null;
  autoCompleteChildren: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deletedAt: string | null;
  overdue: boolean;
  tags: string[];
  childCount: number;
  completedChildren: number;
  /** Sprint 09.1 · true quando la missione ha una regola di ricorrenza attiva. */
  hasRecurrence?: boolean;
}

export type TaskInput = Partial<Pick<TaskSummary, "description" | "notes" | "label" | "areaId" | "projectId" |
  "goalId" | "topicId" | "parentId" | "status" | "priority" | "importance" | "priorityMode" | "essential" |
  "sortOrder" | "dueOn" | "dueAt" | "scheduledOn" | "startsAt" | "endsAt" | "estimatedMinutes" |
  "actualMinutes" | "autoCompleteChildren" | "tags" | "version">> & {
  title?: string;
  otherAreaIds?: string[];
  links?: string[];
  resourceIds?: string[];
  overrideReason?: string;
  origin?: "local" | "jarvis";
  /** Sprint 05.7 · con status CANCELLED: annulla anche le sessioni future non completate e non ricorrenti (mai eliminate). */
  cancelFutureSessions?: boolean;
  /** Sprint 05.7 · riaprendo una missione annullata: ripristina le sessioni annullate insieme a lei, se ancora future e senza conflitti. */
  restoreSessions?: boolean;
};

/** Sprint 05.7 · esito delle operazioni sulle sessioni legate all'annullamento o al ripristino di una missione. */
export interface MissionSessionChanges {
  cancelled: string[];
  restored: string[];
  /** Sessioni non ripristinate, con il motivo (già passata, sovrapposizione, occorrenza o sessione legacy già presente). */
  skipped: { id: string; reason: "past" | "overlap" | "occurrence_taken" | "legacy_taken" }[];
  /** Sessioni di ricorrenze lasciate invariate: le serie non vengono mai modificate automaticamente. */
  recurringUntouched: number;
}

export interface ChecklistItem {
  id: string;
  text: string;
  sortOrder: number;
  completedAt: string | null;
  promotedTaskId: string | null;
  /** Sprint 03.4.3 · optimistic version of the item. */
  version: number;
}

export interface TaskAttachment {
  id: string;
  filename: string;
  mime: string;
  size: number;
  createdAt: string;
  deletedAt: string | null;
}

export interface TaskHistory {
  id: string;
  action: string;
  changes: Record<string, unknown>;
  origin: string;
  createdAt: string;
}

export interface TaskDetail extends TaskSummary {
  otherAreaIds: string[];
  links: string[];
  resources: { id: string; title: string; url: string | null }[];
  children: TaskSummary[];
  checklist: ChecklistItem[];
  blocking: (Pick<TaskSummary, "id" | "title" | "status" | "deletedAt"> & {
    /** Sprint 03.4.3 · set when the linked mission is an ancestor or a descendant of this one: no longer allowed. */
    hierarchy?: "ancestor" | "descendant" | null;
  })[];
  dependents: TaskDetail["blocking"];
  attachments: TaskAttachment[];
  history: TaskHistory[];
  /** Sprint 03.4.3 · version token of the dependencies in both directions; sent back when changing them. */
  dependenciesToken: string;
  /** Sprint 09.1 · optimistic order token of direct children for conflict-safe sibling reordering. */
  childrenOrderToken?: string;
}

export interface ChildrenOrderMove {
  taskId: string;
  direction?: "up" | "down";
  beforeId?: string | null;
  afterId?: string | null;
  toIndex?: number;
}

export interface ChildrenOrderRequest {
  orderedIds?: string[];
  move?: ChildrenOrderMove;
  expectedOrderToken?: string;
}

export interface ChildrenOrderResult {
  children: TaskSummary[];
  childrenOrderToken: string;
}

/** Sprint 03.4.3 · response of PATCH /tasks/:id. */
export type TaskUpdateResult = TaskSummary & {
  /** Sprint 05.7 · sessioni annullate o ripristinate insieme alla missione. */
  sessionChanges?: MissionSessionChanges;
  /** True when auto-completion was just switched on and every subtask is already completed: ask before completing. */
  autoCompletionReady?: boolean;
};

export interface DependencyIssue {
  taskId: string;
  taskTitle: string;
  dependencyId: string;
  dependencyTitle: string;
  relation: "dependsOnAncestor" | "dependsOnDescendant";
}
