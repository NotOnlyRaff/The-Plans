import { Calendar } from "../../temporal/Calendar";
import { lazy, Suspense, useEffect, useMemo, useState, type KeyboardEventHandler, type PointerEventHandler, type ReactNode } from "react";
import { missionTaskId, type StrategicProjectionId, type ProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";
import type { AreaTaskStats, GlobalTaskStats, TaskPriority, TaskStatus, TaskSummary } from "@the-plan/contracts";
import { sectors } from "../sectors";
import {
  buildMissionHierarchy,
  foldMissionText,
  isTaskActive,
  loadClosedBranches,
  saveClosedBranches,
  type MissionTreeNode,
} from "../../missions/missionHierarchy";
import {
  InlineChildComposer,
  InlinePriorityPill,
  InlineStatusPill,
  ParentCompletePrompt,
} from "../../missions/MissionInlineControls";
import { mutateMission, readPages, RequestError, useMissionData, usePagedMissions } from "../../missions/missionClient";
import { originLabel } from "../../missions/navigationContext";
import { MissionProjection } from "./MissionProjection";
import "./projection-content.css";

const StrategicProjection = lazy(() => import("./StrategicProjection").then((module) => ({ default: module.StrategicProjection })));
const JarvisAiPanel = lazy(() => import("../../jarvis/JarvisAiPanel").then((module) => ({ default: module.JarvisAiPanel })));

export type TimePeriod = "day" | "week" | "month";

export const projectionTitles = {
  priorities: "Mission Control",
  timeline: "Time Navigation",
  modules: "System Modules",
  jarvis: "Console Jarvis",
  horizon: "Life Horizon e Obiettivi",
  indicators: "Indicatori",
  seasons: "Stagioni strategiche",
  reviews: "Revisioni strategiche",
  scenarios: "Scenario Lab",
  "decision-lab": "Decision Lab",
  economic: "Economic Center",
} satisfies Record<SystemProjectionId, string>;

const projectionLabels = {
  priorities: { index: "01 / PRIORITIES", section: "Panoramica operativa", status: "Task Matrix collegata" },
  timeline: { index: "02 / TEMPORAL ARRAY", section: "Orizzonte temporale", status: "Pianificazione locale · Europe/Rome" },
  modules: { index: "03 / SYSTEM MODULES", section: "Directory di sistema" },
  jarvis: { index: "04 / JARVIS", section: "Interfaccia di comando", status: "Comandi locali sempre attivi · AI facoltativa" },
  horizon: { index: "S1 / HORIZON", section: "Visione e obiettivi", status: "Dati canonici · stessa fonte della Strategic Room" },
  indicators: { index: "S2 / INDICATORS", section: "Misure di avanzamento e risultato", status: "Nessun punteggio universale" },
  seasons: { index: "S3 / SEASONS", section: "Come vuoi vivere il periodo", status: "Attivare una stagione non modifica il piano" },
  reviews: { index: "S4 / REVIEWS", section: "Revisione e segnali", status: "Condizioni valutate in locale · nulla si applica da solo" },
  scenarios: { index: "S5 / SCENARIO LAB", section: "Simulazioni isolate", status: "Il piano reale non cambia" },
  "decision-lab": { index: "S6 / DECISION LAB", section: "Dossier decisionali", status: "Decisioni e diario collegati" },
  economic: { index: "S7 / ECONOMY", section: "Quadro economico", status: "Calcolo locale" },
} satisfies Record<SystemProjectionId, { index: string; section: string; status?: string }>;

export type ProjectionMeta = { title: string; index: string; section: string; status?: string; closeLabel?: string };

/** Titles and labels of a projection; a mission takes them from its window (Sprint 03.4.4). */
export function projectionMeta(layout: WorkspaceLayout, id: ProjectionId): ProjectionMeta {
  const taskId = missionTaskId(id);
  if (taskId === null) return { title: projectionTitles[id as SystemProjectionId], ...projectionLabels[id as SystemProjectionId] };
  const window = layout.missions[taskId];
  const title = window?.title || "Missione";
  const origin = window?.origin;
  const from = !origin ? undefined : origin.kind === "route" ? originLabel(origin.route)
    : missionTaskId(origin.id) !== null ? layout.missions[missionTaskId(origin.id)!]?.title || "Missione" : projectionTitles[origin.id as SystemProjectionId];
  return {
    title,
    index: "ARCHITECT",
    section: "Proiezione missione",
    status: from ? `Aperta da ${from}` : "Proiezione indipendente",
    closeLabel: from ? `Chiudi ${title} e torna a ${from}` : undefined,
  };
}

type FrameProps = {
  id: ProjectionId;
  meta: ProjectionMeta;
  active: boolean;
  maximized: boolean;
  movable: boolean;
  onMoveStart: PointerEventHandler<HTMLButtonElement>;
  onResizeStart: PointerEventHandler<HTMLButtonElement>;
  onMoveKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  onResizeKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  onMinimize: () => void;
  onClose: () => void;
  onToggleMaximize: () => void;
  children: ReactNode;
};

const arrowKeys = "ArrowLeft ArrowRight ArrowUp ArrowDown";

export function ProjectionFrame({
  id,
  meta,
  active,
  maximized,
  movable,
  onMoveStart,
  onResizeStart,
  onMoveKeyDown,
  onResizeKeyDown,
  onMinimize,
  onClose,
  onToggleMaximize,
  children,
}: FrameProps) {
  const { title } = meta;
  const labels = meta;

  return (
    <>
      <div className="cc-projection__edge" aria-hidden="true" />
      <div className="cc-projection__inner">
        <div className="cc-projection__overline cc-projection__chrome">
          {movable ? (
            <button
              type="button"
              className="cc-projection__grip"
              aria-label={`Sposta ${title}`}
              aria-keyshortcuts={arrowKeys}
              title="Trascina o usa i tasti freccia"
              data-window-control="move"
              onPointerDown={onMoveStart}
              onKeyDown={onMoveKeyDown}
            >
              <WindowGlyph name="move" />
              <span>{labels.index}</span>
            </button>
          ) : <span className="cc-projection__index">{labels.index}</span>}
          <div className="cc-projection__controls" role="group" aria-label={`Controlli ${title}`}>
            <button type="button" aria-label={`Minimizza ${title}`} title="Minimizza" onClick={onMinimize}>
              <WindowGlyph name="minimize" />
            </button>
            <button
              type="button"
              className="cc-projection__focus"
              aria-label={maximized ? "Torna alla panoramica" : `Espandi ${title}`}
              title={maximized ? "Torna alla panoramica" : "Modalità Focus"}
              onClick={onToggleMaximize}
            >
              <WindowGlyph name={maximized ? "restore" : "maximize"} />
            </button>
            <button type="button" aria-label={meta.closeLabel ?? `Chiudi ${title}`} title={meta.closeLabel ?? "Chiudi"} onClick={onClose}>
              <WindowGlyph name="close" />
            </button>
          </div>
        </div>
        <div className="cc-projection__heading">
          <div>
            <p>{labels.section}</p>
            <h2 id={`cc-${id}-title`} tabIndex={-1}>{title}</h2>
          </div>
        </div>
        <div className="cc-projection__rule" aria-hidden="true"><span /></div>
        <div className="cc-projection__body">
          {children}
        </div>
        {labels.status && (
          <div className="cc-projection__footer">
            <span>{labels.status}</span>
            <span className="cc-projection__signal" data-active={active} aria-hidden="true">◈</span>
          </div>
        )}
      </div>
      {movable && (
        <button
          type="button"
          className="cc-projection__resize"
          aria-label={`Ridimensiona ${title}`}
          aria-keyshortcuts={arrowKeys}
          title="Trascina o usa i tasti freccia"
          data-window-control="resize"
          onPointerDown={onResizeStart}
          onKeyDown={onResizeKeyDown}
        >
          <WindowGlyph name="resize" />
        </button>
      )}
    </>
  );
}

const glyphPaths = {
  move: "M5 5h1m4 0h1m4 0h1M5 10h1m4 0h1m4 0h1M5 15h1m4 0h1m4 0h1",
  minimize: "M4 13h12",
  maximize: "M6 5H5v10h10V5Z",
  restore: "M4 8h9v8H4Zm3-3h9v8h-2",
  close: "m5 5 10 10M15 5 5 15",
  resize: "M6 15h9V6m-5 9 5-5m-8 2 5-5",
};

function WindowGlyph({ name }: { name: keyof typeof glyphPaths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
      <path d={glyphPaths[name]} />
    </svg>
  );
}

type ProjectionContentProps = {
  focused?: boolean;
  id: ProjectionId;
  period: TimePeriod;
  onPeriod: (period: TimePeriod) => void;
  onOpen: (id: SystemProjectionId) => void;
  onCommand: () => void;
  /** Opens a mission as a projection; the projection showing the link is its origin. */
  onOpenMission: (taskId: string) => void;
  onMissionTitle: (taskId: string, title: string) => void;
};

export function ProjectionContent({ id, focused, onOpen, onCommand, onOpenMission, onMissionTitle }: ProjectionContentProps) {
  const taskId = missionTaskId(id);
  if (taskId !== null) return <MissionProjection taskId={taskId} onOpenMission={onOpenMission} onTitle={onMissionTitle} />;
  switch (id as SystemProjectionId) {
    case "priorities": return <MissionContent onOpenMission={onOpenMission} />;
    case "timeline": return <Calendar compact={!focused} onOpenMission={onOpenMission} />;
    case "modules": return <SystemModules onOpen={onOpen} />;
    case "jarvis": return <JarvisSurface onCommand={onCommand} onOpenMission={onOpenMission} />;
    default: return <Suspense fallback={<p role="status">Apertura…</p>}><StrategicProjection id={id as StrategicProjectionId} onOpen={onOpen} /></Suspense>;
  }
}

const worldAreaMeta: Record<string, { world: string; short: string; accent: string }> = {
  universita: { world: "THE ACADEMY", short: "Academy · Università", accent: "#439eff" },
  lavoro: { world: "THE BRIEFCASE", short: "Briefcase · Lavoro", accent: "#f3b35d" },
  musica: { world: "THE BREAK", short: "Break · Musica", accent: "#dfb860" },
  rap: { world: "THE CYPHER", short: "Cypher · Rap", accent: "#eb64c2" },
  "allenamento-fisico": { world: "THE BODY", short: "Body · Fisico", accent: "#61dcbc" },
  "lavoro-mentale": { world: "THE MIND", short: "Mind · Equilibrio", accent: "#93e6fa" },
};

const pageStep = 15;

interface McTreeBranchItem {
  id: string;
  parentId: string | null;
  status: TaskStatus;
  title: string;
}

function MissionContent({ onOpenMission }: { onOpenMission: (taskId: string) => void }) {
  const [scope, setScope] = useState<string>("all");
  const [statusMode, setStatusMode] = useState<"active" | "completed">("active");
  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(pageStep);
  const storageKey = `the-plan.mc-missions.closed.${scope}.${statusMode}`;
  const [closedBranches, setClosedBranches] = useState<Set<string>>(() => loadClosedBranches(storageKey));
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [addingChildForId, setAddingChildForId] = useState<string | null>(null);
  const [addingChildBusy, setAddingChildBusy] = useState(false);
  const [pendingComplete, setPendingComplete] = useState<{ task: TaskSummary; activeDescendantIds: string[] } | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, { message: string; needsDetail?: boolean }>>({});

  useEffect(() => {
    saveClosedBranches(storageKey, closedBranches);
  }, [storageKey, closedBranches]);

  const stats = useMissionData<GlobalTaskStats>("/tasks/stats");
  const areaStats = useMissionData<Record<string, AreaTaskStats>>("/areas/stats");

  const tasksPath = useMemo(() => {
    const params = new URLSearchParams({ order: "importanza" });
    if (statusMode === "active") params.set("active", "true");
    else params.set("completed", "true");
    if (scope !== "all") params.set("areaId", scope);
    return `/tasks?${params}`;
  }, [scope, statusMode]);

  const tasks = usePagedMissions<TaskSummary>(tasksPath);

  const filtered = useMemo(() => {
    const list = tasks.data ?? [];
    const term = foldMissionText(query.trim());
    if (!term) return list;
    return list.filter((task) => foldMissionText(`${task.title} ${task.description} ${task.notes}`).includes(term));
  }, [tasks.data, query]);

  const hierarchy = useMemo(
    () => buildMissionHierarchy({
      visibleTasks: filtered,
      poolTasks: tasks.data ?? [],
      allTasks: tasks.data ?? [],
      searchQuery: query,
    }),
    [filtered, tasks.data, query],
  );

  // Paginate on visible roots so expanding a parent always displays all its children cleanly.
  const shownRoots = hierarchy.slice(0, visibleLimit);
  const remaining = Math.max(0, hierarchy.length - shownRoots.length);

  function selectScope(next: string) {
    setScope(next);
    setVisibleLimit(pageStep);
    setClosedBranches(loadClosedBranches(`the-plan.mc-missions.closed.${next}.${statusMode}`));
    setPendingComplete(null);
    setAddingChildForId(null);
  }

  function selectStatus(next: "active" | "completed") {
    setStatusMode(next);
    setVisibleLimit(pageStep);
    setClosedBranches(loadClosedBranches(`the-plan.mc-missions.closed.${scope}.${next}`));
    setPendingComplete(null);
    setAddingChildForId(null);
  }

  function markBusy(id: string, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function setRowError(id: string, reason: unknown, fallback: string) {
    const needsDetail = reason instanceof RequestError && reason.status === 409 && reason.details.code === "OPEN_DEPENDENCIES";
    const message = reason instanceof Error ? reason.message : fallback;
    setRowErrors((prev) => ({ ...prev, [id]: { message, needsDetail } }));
  }

  function clearRowError(id: string) {
    setRowErrors((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function toggleBranch(id: string) {
    setClosedBranches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function ensureExpanded(id: string) {
    setClosedBranches((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }

  async function handleStatusChange(task: TaskSummary, nextStatus: TaskStatus) {
    markBusy(task.id, true);
    clearRowError(task.id);
    try {
      await mutateMission(`/tasks/${task.id}`, "PATCH", {
        status: nextStatus,
        version: task.version,
      });
    } catch (reason) {
      setRowError(task.id, reason, "Aggiornamento stato non riuscito.");
    } finally {
      markBusy(task.id, false);
    }
  }

  async function handlePriorityChange(task: TaskSummary, nextPriority: TaskPriority) {
    markBusy(task.id, true);
    clearRowError(task.id);
    try {
      await mutateMission(`/tasks/${task.id}`, "PATCH", {
        priority: nextPriority,
        version: task.version,
      });
    } catch (reason) {
      setRowError(task.id, reason, "Aggiornamento priorità non riuscito.");
    } finally {
      markBusy(task.id, false);
    }
  }

  async function handleToggleCheck(node: MissionTreeNode) {
    const { task } = node;
    markBusy(task.id, true);
    clearRowError(task.id);
    try {
      if (task.status === "COMPLETED") {
        await mutateMission(`/tasks/${task.id}`, "PATCH", {
          status: "TODO",
          version: task.version,
        });
        return;
      }
      const mayHaveActiveChildren = task.childCount > task.completedChildren || node.children.some((child) => isTaskActive(child.task.status));
      if (mayHaveActiveChildren) {
        const branch = await readPages<McTreeBranchItem>(`/tasks/${task.id}/tree`);
        const activeDescendantIds = branch
          .filter((item) => item.id !== task.id && isTaskActive(item.status))
          .map((item) => item.id);
        if (activeDescendantIds.length > 0) {
          ensureExpanded(task.id);
          setPendingComplete({ task, activeDescendantIds });
          return;
        }
        await mutateMission(`/tasks/${task.id}/complete`, "POST", {
          descendantIds: [],
          version: task.version,
        });
      } else {
        await mutateMission(`/tasks/${task.id}`, "PATCH", {
          status: "COMPLETED",
          version: task.version,
        });
      }
    } catch (reason) {
      setRowError(task.id, reason, "Aggiornamento stato non riuscito.");
    } finally {
      markBusy(task.id, false);
    }
  }

  async function handleConfirmParentComplete(includeChildren: boolean) {
    if (!pendingComplete) return;
    const { task, activeDescendantIds } = pendingComplete;
    markBusy(task.id, true);
    clearRowError(task.id);
    try {
      await mutateMission(`/tasks/${task.id}/complete`, "POST", {
        descendantIds: includeChildren ? activeDescendantIds : [],
        version: task.version,
      });
      setPendingComplete(null);
    } catch (reason) {
      setRowError(task.id, reason, "Completamento non riuscito.");
      setPendingComplete(null);
    } finally {
      markBusy(task.id, false);
    }
  }

  async function handleAddChild(parent: TaskSummary, childTitle: string) {
    setAddingChildBusy(true);
    clearRowError(parent.id);
    try {
      const targetAreaId = parent.areaId ?? (scope !== "all" && scope !== "none" ? scope : null);
      await mutateMission<TaskSummary>("/tasks", "POST", {
        title: childTitle,
        parentId: parent.id,
        areaId: targetAreaId,
        ...(parent.projectId ? { projectId: parent.projectId } : {}),
      });
      ensureExpanded(parent.id);
      setAddingChildForId(null);
    } catch (reason) {
      setRowError(parent.id, reason, "Creazione della missione figlia non riuscita.");
    } finally {
      setAddingChildBusy(false);
    }
  }

  const countForArea = (areaId: string) => {
    const entry = areaStats.data?.[areaId];
    if (!entry) return 0;
    return statusMode === "active" ? entry.pendingTasks : entry.completedTasks;
  };

  const totalCount = statusMode === "active" ? stats.data?.totalActive : stats.data?.totalCompleted;
  const unassignedCount = statusMode === "active" ? stats.data?.totalUnassigned : stats.data?.totalUnassignedCompleted;
  const searchActive = Boolean(query.trim());

  function renderMcNode(node: MissionTreeNode) {
    const { task } = node;
    const done = task.status === "COMPLETED";
    const meta = task.areaId ? worldAreaMeta[task.areaId] : undefined;
    const hasVisibleChildren = node.children.length > 0;
    const expanded = searchActive || !closedBranches.has(task.id);
    const rowBusy = busyIds.has(task.id);
    const rowError = rowErrors[task.id];
    const showCompletePrompt = pendingComplete?.task.id === task.id;
    const showChildComposer = addingChildForId === task.id;
    const visualDepth = Math.min(node.depth, 2);

    return (
      <li
        key={task.id}
        className={`cc-mission__branch ${node.depth > 0 ? "cc-mission__branch--child" : ""}`}
        data-depth={visualDepth}
      >
        <div className={`cc-mission__task-card ${done ? "cc-mission__task-card--done" : ""} ${node.contextOnly ? "cc-mission__task-card--context" : ""}`}>
          <div className="cc-mission__task-head">
            <div className="cc-mission__task-lead">
              {hasVisibleChildren ? (
                <button
                  type="button"
                  className="cc-mission__expand"
                  aria-expanded={expanded}
                  aria-label={`${expanded ? "Richiudi" : "Espandi"} le figlie di ${task.title}`}
                  onClick={() => toggleBranch(task.id)}
                >
                  {expanded ? "▾" : "▸"}
                </button>
              ) : (
                <span className="cc-mission__expand-spacer" aria-hidden="true" />
              )}
              <button
                type="button"
                className={`cc-mission__check ${done ? "cc-mission__check--done" : ""}`}
                disabled={rowBusy}
                aria-label={done ? `Riapri ${task.title}` : `Completa ${task.title}`}
                aria-pressed={done}
                onClick={() => void handleToggleCheck(node)}
              >
                {done ? "✓" : ""}
              </button>
            </div>

            <a
              className="cc-mission__task-title"
              href={`#/task/${task.id}`}
              aria-label={`Apri ${task.title} come proiezione`}
              onClick={(event) => {
                if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onOpenMission(task.id);
              }}
            >
              {task.title}
            </a>

            <button
              type="button"
              className={`cc-mission__add-child ${showChildComposer ? "is-active" : ""}`}
              aria-label={`Aggiungi missione figlia a ${task.title}`}
              aria-expanded={showChildComposer}
              title="Aggiungi missione figlia"
              onClick={() => {
                if (showChildComposer) {
                  setAddingChildForId(null);
                } else {
                  ensureExpanded(task.id);
                  setPendingComplete(null);
                  setAddingChildForId(task.id);
                }
              }}
            >
              + Figlia
            </button>
          </div>

          <div className="cc-mission__task-meta">
            {node.depth === 0 && (
              <span className="cc-mission__task-world">
                <i style={{ background: meta?.accent ?? "#78b9c9" }} aria-hidden="true" />
                {meta ? meta.short : "Senza area"}
              </span>
            )}
            {node.orphanedParent && (
              <span className="cc-mission__parent-hint" title={node.parentTitle ? `Figlia di «${node.parentTitle}»` : "Sotto-missione"}>
                ↳ {node.parentTitle ?? "Sotto-missione"}
              </span>
            )}
            {task.childCount > 0 && (
              <span className="cc-mission__progress-pill" title={`${task.completedChildren} completate su ${task.childCount}`}>
                {task.completedChildren}/{task.childCount}
              </span>
            )}
            <InlineStatusPill
              status={task.status}
              taskTitle={task.title}
              disabled={rowBusy}
              compact
              onChange={(next) => void handleStatusChange(task, next)}
            />
            <InlinePriorityPill
              priority={task.priority}
              taskTitle={task.title}
              disabled={rowBusy}
              compact
              onChange={(next) => void handlePriorityChange(task, next)}
            />
            {task.dueOn && (
              <span className={`cc-mission__task-tag ${task.overdue ? "cc-mission__task-tag--overdue" : ""}`}>
                {task.dueOn}
              </span>
            )}
          </div>
        </div>

        {rowError && (
          <div className="cc-mission__row-error" role="alert">
            <span>{rowError.message}</span>
            {rowError.needsDetail && (
              <button type="button" onClick={() => onOpenMission(task.id)}>Apri</button>
            )}
          </div>
        )}

        {showCompletePrompt && pendingComplete && (
          <ParentCompletePrompt
            taskTitle={task.title}
            activeCount={pendingComplete.activeDescendantIds.length}
            busy={rowBusy}
            compact
            onCompleteParentOnly={() => void handleConfirmParentComplete(false)}
            onCompleteWithChildren={() => void handleConfirmParentComplete(true)}
            onCancel={() => setPendingComplete(null)}
          />
        )}

        {showChildComposer && (
          <div className="cc-mission__child-composer-wrap">
            <InlineChildComposer
              parentTitle={task.title}
              busy={addingChildBusy}
              compact
              onSubmit={(childTitle) => void handleAddChild(task, childTitle)}
              onCancel={() => setAddingChildForId(null)}
            />
          </div>
        )}

        {hasVisibleChildren && expanded && (
          <ul className="cc-mission__children">
            {node.children.map((child) => renderMcNode(child))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <div className="cc-mission">
      <div className="cc-mission__top">
        <p className="cc-mission__status"><span aria-hidden="true" /> Missioni canoniche</p>
        <div className="cc-mission__mode" role="group" aria-label="Stato missioni">
          <button type="button" aria-pressed={statusMode === "active"} onClick={() => selectStatus("active")}>
            Attive <span>{stats.data?.totalActive ?? "—"}</span>
          </button>
          <button type="button" aria-pressed={statusMode === "completed"} onClick={() => selectStatus("completed")}>
            Completate <span>{stats.data?.totalCompleted ?? "—"}</span>
          </button>
        </div>
      </div>

      {stats.error && <p role="alert">{stats.error}</p>}
      {stats.loading && !stats.data && <p role="status">Caricamento…</p>}

      <dl className="cc-mission__summary" aria-label="Riepilogo globale">
        <div><dt>Attive</dt><dd>{stats.data?.totalActive ?? "—"}</dd></div>
        <div><dt>In corso</dt><dd>{stats.data?.totalInProgress ?? "—"}</dd></div>
        <div><dt>Priorità alta</dt><dd>{stats.data?.totalHighPriority ?? "—"}</dd></div>
        <div><dt>Scadute</dt><dd>{stats.data?.totalOverdue ?? "—"}</dd></div>
        <div><dt>Completate</dt><dd>{stats.data?.totalCompleted ?? "—"}</dd></div>
      </dl>

      <div className="cc-mission__filters" role="group" aria-label="Filtra per mondo">
        <button type="button" className="cc-mission__chip" aria-pressed={scope === "all"} onClick={() => selectScope("all")}>
          Tutte <span>{totalCount ?? "—"}</span>
        </button>
        {sectors.map((sector) => {
          const meta = worldAreaMeta[sector.id];
          return (
            <button
              key={sector.id}
              type="button"
              className="cc-mission__chip"
              aria-pressed={scope === sector.id}
              onClick={() => selectScope(sector.id)}
              title={`${meta?.world ?? sector.title} (${sector.title})`}
            >
              <i style={{ background: meta?.accent ?? sector.accent }} aria-hidden="true" />
              {meta?.short ?? sector.title} <span>{areaStats.data ? countForArea(sector.id) : "—"}</span>
            </button>
          );
        })}
        <button type="button" className="cc-mission__chip" aria-pressed={scope === "none"} onClick={() => selectScope("none")}>
          Senza area <span>{unassignedCount ?? "—"}</span>
        </button>
      </div>

      <label className="cc-mission__search">
        <span className="sr-only">Cerca missione</span>
        <input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setVisibleLimit(pageStep); }}
          placeholder="Cerca missione per titolo…"
        />
      </label>

      {tasks.error && <p role="alert">{tasks.error}</p>}
      {tasks.loading && !tasks.data && <p role="status">Caricamento elenco…</p>}

      {!tasks.loading && hierarchy.length === 0 ? (
        <p className="cc-mission__empty">
          {query ? "Nessuna missione corrisponde alla ricerca." : statusMode === "completed" ? "Nessuna missione completata in questo filtro." : "Nessuna missione attiva in questo filtro."}
        </p>
      ) : (
        <ul className="cc-mission__task-list">
          {shownRoots.map((node) => renderMcNode(node))}
        </ul>
      )}

      {remaining > 0 && (
        <div className="cc-mission__pager">
          <button type="button" onClick={() => setVisibleLimit((prev) => prev + pageStep)}>
            Mostra altre ({remaining} rimanenti)
          </button>
          <button type="button" onClick={() => setVisibleLimit(hierarchy.length)}>
            Mostra tutte
          </button>
        </div>
      )}

      <a className="cc-mission__note" href="#/tasks">Apri Task Matrix ↗</a>
    </div>
  );
}

const availableModules = ["priorities", "timeline", "jarvis", "horizon", "indicators", "seasons", "reviews", "scenarios", "decision-lab", "economic"] as const;

function SystemModules({ onOpen }: { onOpen: ProjectionContentProps["onOpen"] }) {
  return (
    <ul className="cc-module-list" aria-label="Proiezioni disponibili">
      {availableModules.map((id) => (
        <li key={id}>
          <button type="button" className="cc-module-list__entry" onClick={() => onOpen(id)}>
            <span>{projectionTitles[id]}</span>
            <span className="cc-module-list__action">Apri <span aria-hidden="true">↗</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Sprint 05.1 · la proiezione ospita JARVIS AI; la console circolare resta il campo dei comandi locali. */
function JarvisSurface({ onCommand, onOpenMission }: { onCommand: ProjectionContentProps["onCommand"]; onOpenMission: ProjectionContentProps["onOpenMission"] }) {
  return <Suspense fallback={<p role="status">Apertura console JARVIS…</p>}><JarvisAiPanel onCommand={onCommand} onOpenMission={onOpenMission} /></Suspense>;
}
