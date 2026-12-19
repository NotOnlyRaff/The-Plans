import { clock, printDay, romeDate } from "../../temporal/dates";
import { QuickMission } from "./QuickMission";

import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type KeyboardEventHandler, type PointerEventHandler, type ReactNode, type RefCallback } from "react";
import {
  Boxes,
  CalendarClock,
  Compass,
  GripHorizontal,
  Hexagon,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  Plus,
  Search,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { missionTaskId, type StrategicProjectionId, type ProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";
import type { AreaTaskStats, GlobalTaskStats, TaskPriority, TaskStatus, TaskSummary } from "@the-plan/contracts";
import {
  buildMissionHierarchy, progressOf,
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
const Modules = lazy(() => import("./Modules"));
const Timeline = lazy(() => import("./Timeline"));
const MissionProjection = lazy(() => import("./MissionProjection").then(m => ({ default: m.MissionProjection })));
import "./projection-content.css";

const StrategicProjection = lazy(() => import("./StrategicProjection").then((module) => ({ default: module.StrategicProjection })));


export const projectionTitles = {
  priorities: "Missioni",
  timeline: "Timeline",
  modules: "Moduli 3D",
  chat: "JARVIS",
  jarvis: "Connessioni",
  horizon: "Life Horizon e Obiettivi",
  indicators: "Indicatori",
  seasons: "Stagioni strategiche",
  reviews: "Revisioni strategiche",
  scenarios: "Scenario Lab",
  "decision-lab": "Decision Lab",
  economic: "Economic Center",
} satisfies Record<SystemProjectionId, string>;

const projectionLabels = {
  priorities: { index: "MISSIONI", section: "Mission Control", status: "Sincronizzato con i 6 Mondi" },
  timeline: { index: "TIMELINE", section: "Orizzonte temporale", status: "Europe/Rome" },
  modules: { index: "MODULI 3D", section: "Mondi", status: "Navigazione" },
  chat: { index: "JARVIS", section: "Conversazione", status: "Superficie permanente" },
  jarvis: { index: "CONNESSIONI", section: "Account JARVIS", status: "Gestione account e modelli" },
  horizon: { index: "HORIZON", section: "Visione e obiettivi" },
  indicators: { index: "INDICATORS", section: "Indicatori" },
  seasons: { index: "SEASONS", section: "Stagioni strategiche" },
  reviews: { index: "REVIEWS", section: "Revisioni" },
  scenarios: { index: "SCENARIOS", section: "Simulazioni isolate" },
  "decision-lab": { index: "DECISION LAB", section: "Dossier decisionali" },
  economic: { index: "ECONOMY", section: "Quadro economico" },
} satisfies Record<SystemProjectionId, { index: string; section: string; status?: string }>;

function ProjectionBadgeIcon({ id }: { id: ProjectionId }) {
  if (missionTaskId(id) !== null) return <Hexagon size={15} strokeWidth={1.6} />;
  switch (id) {
    case "priorities": return <Target size={15} strokeWidth={1.6} />;
    case "timeline": return <CalendarClock size={15} strokeWidth={1.6} />;
    case "jarvis": return <Sparkles size={15} strokeWidth={1.6} />;
    case "chat": return <MessageSquare size={15} strokeWidth={1.6} />;
    case "modules": return <Boxes size={15} strokeWidth={1.6} />;
    default: return <Compass size={15} strokeWidth={1.6} />;
  }
}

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

  return (
    <>
      <div className="cc-projection__edge" aria-hidden="true">
        <div className="cc-projection__specular" />
        <span className="cc-corner cc-corner--tl" />
        <span className="cc-corner cc-corner--tr" />
        <span className="cc-corner cc-corner--bl" />
        <span className="cc-corner cc-corner--br" />
      </div>
      <div className="cc-projection__inner">
        <header className="cc-projection__header">
          {movable ? (
            <button
              type="button"
              className="cc-projection__grip"
              aria-label={`Sposta ${title}`}
              aria-keyshortcuts={arrowKeys}
              title="Trascina o usa i tasti freccia per spostare"
              data-window-control="move"
              onPointerDown={onMoveStart}
              onKeyDown={onMoveKeyDown}
            >
              <GripHorizontal size={14} strokeWidth={1.6} className="cc-projection__grip-dots" aria-hidden="true" />
              <span className="cc-projection__badge-icon" aria-hidden="true">
                <ProjectionBadgeIcon id={id} />
              </span>
              <h2 id={`cc-${id}-title`} tabIndex={-1} className="cc-projection__title">{title}</h2>
              {meta.section && meta.section !== title && (
                <span className="cc-projection__subtitle">{meta.section}</span>
              )}
            </button>
          ) : (
            <div className="cc-projection__grip cc-projection__grip--static">
              <span className="cc-projection__badge-icon" aria-hidden="true">
                <ProjectionBadgeIcon id={id} />
              </span>
              <h2 id={`cc-${id}-title`} tabIndex={-1} className="cc-projection__title">{title}</h2>
              {meta.section && meta.section !== title && (
                <span className="cc-projection__subtitle">{meta.section}</span>
              )}
            </div>
          )}

          <div className="cc-projection__controls" role="group" aria-label={`Controlli ${title}`}>
            <button type="button" aria-label={`Minimizza ${title}`} title="Minimizza" onClick={onMinimize}>
              <Minus size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cc-projection__focus"
              aria-label={maximized ? "Torna alla panoramica" : `Espandi ${title}`}
              title={maximized ? "Esci da Focus" : "Espandi / Focus"}
              onClick={onToggleMaximize}
            >
              {maximized
                ? <Minimize2 size={13} strokeWidth={1.7} aria-hidden="true" />
                : <Maximize2 size={13} strokeWidth={1.7} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="cc-projection__close"
              aria-label={meta.closeLabel ?? `Chiudi ${title}`}
              title={meta.closeLabel ?? "Chiudi"}
              onClick={onClose}
            >
              <X size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="cc-projection__rule" data-active={active} aria-hidden="true" />

        <div className="cc-projection__body">
          {children}
        </div>
      </div>

      {movable && (
        <button
          type="button"
          className="cc-projection__resize"
          aria-label={`Ridimensiona ${title}`}
          aria-keyshortcuts={arrowKeys}
          title="Trascina o usa i tasti freccia per ridimensionare"
          data-window-control="resize"
          onPointerDown={onResizeStart}
          onKeyDown={onResizeKeyDown}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
            <path d="M10.5 4.5 4.5 10.5M10.5 8.5 8.5 10.5" />
          </svg>
        </button>
      )}
    </>
  );
}

/** Dove la sessione JARVIS (una sola) mostra la chat e la gestione delle connessioni. */
export type JarvisSlots = { chat: RefCallback<HTMLDivElement>; connections: RefCallback<HTMLDivElement> };

function JarvisSlot({ slot, slots }: { slot: keyof JarvisSlots; slots: JarvisSlots }) {
  const register = slots[slot];
  return <div className="jv-slot" data-slot={slot} ref={register} />;
}

type ProjectionContentProps = {
  jarvisSlots: JarvisSlots;
  id: ProjectionId;
  areaStats?: Record<string, AreaTaskStats>;
  onOpen: (id: SystemProjectionId) => void;
  /** Opens a mission as a projection; the projection showing the link is its origin. */
  onOpenMission: (taskId: string) => void;
  onDismiss: () => void;
  onMissionTitle: (taskId: string, title: string) => void;
};

export function ProjectionContent({ id, areaStats, onOpen, jarvisSlots, onOpenMission, onMissionTitle, onDismiss }: ProjectionContentProps) {
  const taskId = missionTaskId(id);
  if (taskId !== null) return <Suspense fallback={<p>Apertura dossier…</p>}><MissionProjection taskId={taskId} onOpenMission={onOpenMission} onTitle={onMissionTitle} onDismiss={onDismiss} /></Suspense>;
  switch (id as SystemProjectionId) {
    case "priorities": return <MissionContent onOpenMission={onOpenMission} />;
    case "timeline": return <Suspense fallback={<p role="status">Apertura calendario…</p>}><Timeline onOpenMission={onOpenMission} /></Suspense>;
    case "modules": return <Suspense fallback={<p role="status">Apertura mondi…</p>}><Modules areaStats={areaStats} /></Suspense>;
    case "jarvis": return <JarvisSlot slot="connections" slots={jarvisSlots} />;
    case "chat": return null;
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

const MISSION_CLOSED_STORAGE_KEY = "the-plan.mc-missions.closed.all.active";
const MISSION_LIST_PATH = "/tasks?order=importanza&active=true&includeCompletedSubtasks=true";

function MissionContent({ onOpenMission }: { onOpenMission: (taskId: string) => void }) {
  const [query, setQuery] = useState("");
  const [visibleLimit, setVisibleLimit] = useState(pageStep);
  const [composerOpen, setComposerOpen] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [recentCreatedId, setRecentCreatedId] = useState<string | null>(null);
  const [closedBranches, setClosedBranches] = useState<Set<string>>(() => loadClosedBranches(MISSION_CLOSED_STORAGE_KEY));
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [addingChildForId, setAddingChildForId] = useState<string | null>(null);
  const [addingChildBusy, setAddingChildBusy] = useState(false);
  const [pendingComplete, setPendingComplete] = useState<{ task: TaskSummary; activeDescendantIds: string[] } | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, { message: string; needsDetail?: boolean }>>({});
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const composerId = useId();

  useEffect(() => {
    saveClosedBranches(MISSION_CLOSED_STORAGE_KEY, closedBranches);
  }, [closedBranches]);

  const stats = useMissionData<GlobalTaskStats>("/tasks/stats");
  const tasks = usePagedMissions<TaskSummary>(MISSION_LIST_PATH);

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

  // Paginate on visible roots so expanding a parent always displays all its children cleanly,
  // while ensuring a freshly created mission is immediately reachable in the list.
  const createdRootIndex = recentCreatedId
    ? hierarchy.findIndex((node) => node.task.id === recentCreatedId)
    : -1;
  const effectiveLimit = createdRootIndex >= visibleLimit ? createdRootIndex + 1 : visibleLimit;
  const shownRoots = hierarchy.slice(0, effectiveLimit);
  const remaining = Math.max(0, hierarchy.length - shownRoots.length);

  function closeComposer() {
    setComposerOpen(false);
    requestAnimationFrame(() => newButtonRef.current?.focus({ preventScroll: true }));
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
      const mayHaveActiveChildren = task.childCount > 0;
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
      await mutateMission<TaskSummary>("/tasks", "POST", {
        title: childTitle,
        parentId: parent.id,
        areaId: parent.areaId ?? null,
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

  const totalCount = stats.data?.totalActive;
  const searchActive = Boolean(query.trim());

  function renderMcNode(node: MissionTreeNode) {
    const { task } = node;
    const done = task.status === "COMPLETED";
    const progress = progressOf(task);
    const meta = task.areaId ? worldAreaMeta[task.areaId] : undefined;
    const hasVisibleChildren = node.children.length > 0;
    const expanded = searchActive || !closedBranches.has(task.id);
    const rowBusy = busyIds.has(task.id);
    const rowError = rowErrors[task.id];
    const showCompletePrompt = pendingComplete?.task.id === task.id;
    const showChildComposer = addingChildForId === task.id;
    const visualDepth = Math.min(node.depth, 2);

    const isRecentCreated = recentCreatedId === task.id;

    return (
      <li
        key={task.id}
        className={`cc-mission__branch ${node.depth > 0 ? "cc-mission__branch--child" : ""}`}
        data-depth={visualDepth}
      >
        <div data-task={task.id} data-progress={progress?.percent} style={progress && !done ? { "--lit": `${progress.percent}%`, "--power": 0.18 + progress.percent / 160 } as React.CSSProperties : undefined} className={`cc-mission__task-card ${done ? "cc-mission__task-card--done" : ""} ${node.contextOnly ? "cc-mission__task-card--context" : ""} ${isRecentCreated ? "cc-mission__task-card--recent" : ""}`}>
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
                {progress?.label}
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
            {(task.dueOn || task.dueAt) && (
              <span className={`cc-mission__task-tag ${task.overdue ? "cc-mission__task-tag--overdue" : ""}`}>
                {task.dueAt ? printDay(romeDate(new Date(task.dueAt))) + " · " + clock(task.dueAt) : printDay(task.dueOn!)}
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
      <header className="cc-mission__head">
        <div className="cc-mission__head-meta">
          <h3 className="cc-mission__heading">Missioni attive</h3>
          <span
            className="cc-mission__count"
            aria-label={totalCount !== undefined ? `${totalCount} missioni attive` : "Conteggio missioni attive"}
          >
            {totalCount ?? "—"}
          </span>
        </div>

        <div className="cc-mission__toolbar">
          <div className="cc-mission__search">
            <Search size={15} strokeWidth={1.7} className="cc-mission__search-icon" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setVisibleLimit(pageStep); }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  event.stopPropagation();
                  setQuery("");
                  setVisibleLimit(pageStep);
                }
              }}
              aria-label="Cerca missione"
              placeholder="Cerca missione…"
            />
            {query && (
              <button
                type="button"
                className="cc-mission__search-clear"
                aria-label="Pulisci ricerca"
                onClick={() => { setQuery(""); setVisibleLimit(pageStep); }}
              >
                <X size={14} strokeWidth={1.8} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            ref={newButtonRef}
            type="button"
            className={`cc-new-trigger ${composerOpen ? "is-open" : ""} ${hasDraft && !composerOpen ? "has-draft" : ""}`}
            aria-expanded={composerOpen}
            aria-controls={composerId}
            aria-label={hasDraft && !composerOpen ? "Nuova missione (bozza non salvata)" : undefined}
            onClick={() => setComposerOpen((prev) => !prev)}
          >
            <Plus size={16} strokeWidth={2.1} aria-hidden="true" />
            <span>Nuova missione</span>
            {hasDraft && !composerOpen && (
              <span className="cc-new-trigger__draft" aria-hidden="true">bozza</span>
            )}
          </button>
        </div>

        <QuickMission
          id={composerId}
          open={composerOpen}
          onClose={closeComposer}
          onOpenMission={onOpenMission}
          onCreated={(task) => setRecentCreatedId(task.id)}
          onDraftChange={setHasDraft}
          searchQuery={query}
          onClearSearch={() => { setQuery(""); setVisibleLimit(pageStep); }}
        />
      </header>

      {stats.error && <p role="alert">{stats.error}</p>}
      {tasks.error && <p role="alert">{tasks.error}</p>}
      {tasks.loading && !tasks.data && <p role="status">Caricamento elenco…</p>}

      {!tasks.error && !tasks.loading && hierarchy.length === 0 ? (
        <p className="cc-mission__empty">
          {query ? "Nessuna missione corrisponde alla ricerca." : "Nessuna missione attiva."}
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
