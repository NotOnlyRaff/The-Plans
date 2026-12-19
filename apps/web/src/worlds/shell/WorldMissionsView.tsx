import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TaskPriority, TaskStatus, TaskSummary, WorldProject } from "@the-plan/contracts";
import type { SavingsOverview } from "@the-plan/contracts/savings";
import type { Sector } from "../../cosmic/sectors";
import {
  buildMissionHierarchy, activeBranches, progressOf,
  foldMissionText,
  isTaskActive,
  loadClosedBranches,
  MISSION_PRIORITY_LABELS,
  MISSION_STATUS_LABELS,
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
import { projectionHref } from "../../missions/navigationContext";
import { savedLabel } from "../../savings/format";
import { worldHref, type WorldManifest } from "../registry";
import { WorldMissionSheet } from "./WorldMissionSheet";
import "./world-missions.css";

interface TreeBranchItem {
  id: string;
  parentId: string | null;
  status: TaskStatus;
  title: string;
}

export function worldMissionHref(worldId: string, taskParam?: string, parentId?: string | null) {
  const query: Record<string, string | undefined> = {};
  if (taskParam) query.task = taskParam;
  if (taskParam === "new" && parentId) query.parent = parentId;
  return worldHref(worldId, "missioni", Object.keys(query).length ? query : undefined);
}

/**
 * Sprint 07.11 / 07.11.1 / 08.1 · In-world Missioni view shared across all 6 Personal Worlds.
 * Displays an expandable Parent → Children hierarchy with inline quick controls (Complete, Status, Priority, + Figlia),
 * while opening the editorial overlay `WorldMissionSheet` on `?task=<id>` or `?task=new`.
 */
export function WorldMissionsView({
  world,
  sector,
  activeTask = null,
  initialTitle = "",
  initialProjectId = null,
  initialParentId = null,
}: {
  world: WorldManifest;
  sector?: Sector;
  activeTask?: string | null;
  initialTitle?: string;
  initialProjectId?: string | null;
  initialParentId?: string | null;
}) {
  const { data: tasks, loading, error: loadError } = usePagedMissions<TaskSummary>(
    `/tasks?areaId=${encodeURIComponent(world.areaId)}&order=importanza`,
  );
  // Sprint 09.5.B · la cifra raccolta accanto al titolo: se la lettura non riesce, la lista resta utilizzabile.
  const savingsOverview = useMissionData<SavingsOverview>("/savings").data;
  const savings = useMemo(() => new Map((savingsOverview?.items ?? []).flatMap((item) =>
    item.mission && item.targetCents !== null ? [[item.mission.id, { savedCents: item.savedCents, targetCents: item.targetCents }] as const] : [])), [savingsOverview]);
  const projects = useMissionData<WorldProject[]>(`/worlds/${encodeURIComponent(world.areaId)}/projects`);
  const projectTitles = useMemo(() => new Map((projects.data ?? []).map((project) => [project.id, project.title])), [projects.data]);
  const storageKey = `the-plan.world-missions.closed.${world.id}`;

  const [title, setTitle] = useState(initialTitle);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [query, setQuery] = useState("");
  const [closedBranches, setClosedBranches] = useState<Set<string>>(() => loadClosedBranches(storageKey));
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [addingChildForId, setAddingChildForId] = useState<string | null>(null);
  const [addingChildBusy, setAddingChildBusy] = useState(false);
  const [pendingComplete, setPendingComplete] = useState<{ task: TaskSummary; activeDescendantIds: string[] } | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, { message: string; needsSheet?: boolean }>>({});
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const prevActiveTask = useRef<string | null>(activeTask);

  useEffect(() => {
    saveClosedBranches(storageKey, closedBranches);
  }, [storageKey, closedBranches]);

  useEffect(() => {
    if (prevActiveTask.current && !activeTask && returnFocusRef.current) {
      returnFocusRef.current.focus({ preventScroll: true });
      returnFocusRef.current = null;
    }
    prevActiveTask.current = activeTask;
  }, [activeTask]);

  const openSheet = useCallback((taskParam: string, trigger?: HTMLElement | null) => {
    if (trigger) returnFocusRef.current = trigger;
    window.location.hash = worldMissionHref(world.id, taskParam);
  }, [world.id]);

  const closeSheet = useCallback(() => {
    window.location.hash = worldMissionHref(world.id);
  }, [world.id]);

  const counts = useMemo(() => {
    const list = tasks ?? [];
    let active = 0;
    let completed = 0;
    for (const task of list) {
      if (isTaskActive(task.status)) active += 1;
      else if (task.status === "COMPLETED") completed += 1;
    }
    return { active, completed, total: list.length };
  }, [tasks]);

  const poolTasks = useMemo(() => {
    if (filter === "active") return activeBranches(tasks ?? []);
    return (tasks ?? []).filter((task) => {
      if (filter === "completed") return task.status === "COMPLETED";
      return true;
    });
  }, [tasks, filter]);

  const visibleTasks = useMemo(() => {
    const phrase = foldMissionText(query.trim());
    if (!phrase) return poolTasks;
    return poolTasks.filter((task) => foldMissionText(`${task.title} ${task.description} ${task.notes}`).includes(phrase));
  }, [poolTasks, query]);

  const hierarchy = useMemo(
    () => buildMissionHierarchy({ visibleTasks, poolTasks, allTasks: tasks ?? [], searchQuery: query }),
    [visibleTasks, poolTasks, tasks, query],
  );

  function markBusy(id: string, busy: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function setRowError(id: string, reason: unknown, fallback: string) {
    const needsSheet = reason instanceof RequestError && reason.status === 409 && reason.details.code === "OPEN_DEPENDENCIES";
    const message = reason instanceof Error ? reason.message : fallback;
    setRowErrors((prev) => ({ ...prev, [id]: { message, needsSheet } }));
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

  async function handleQuickCreate(event: React.FormEvent) {
    event.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    setCreating(true);
    setActionError("");
    setNotice("");
    try {
      const created = await mutateMission<TaskSummary>("/tasks", "POST", {
        title: clean,
        areaId: world.areaId,
        ...(projectId ? { projectId } : {}),
      });
      setTitle("");
      setProjectId(null);
      setNotice(`Missione creata: «${created.title}».`);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Creazione della missione non riuscita.");
    } finally {
      setCreating(false);
    }
  }

  async function handleStatusChange(task: TaskSummary, nextStatus: TaskStatus) {
    markBusy(task.id, true);
    clearRowError(task.id);
    setActionError("");
    setNotice("");
    try {
      await mutateMission(`/tasks/${task.id}`, "PATCH", {
        status: nextStatus,
        version: task.version,
      });
      setNotice(`Stato aggiornato (${MISSION_STATUS_LABELS[nextStatus]}): «${task.title}».`);
    } catch (reason) {
      setRowError(task.id, reason, "Aggiornamento stato non riuscito.");
    } finally {
      markBusy(task.id, false);
    }
  }

  async function handlePriorityChange(task: TaskSummary, nextPriority: TaskPriority) {
    markBusy(task.id, true);
    clearRowError(task.id);
    setActionError("");
    setNotice("");
    try {
      await mutateMission(`/tasks/${task.id}`, "PATCH", {
        priority: nextPriority,
        version: task.version,
      });
      setNotice(`Priorità aggiornata (${MISSION_PRIORITY_LABELS[nextPriority]}): «${task.title}».`);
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
    setActionError("");
    setNotice("");
    try {
      if (task.status === "COMPLETED") {
        await mutateMission(`/tasks/${task.id}`, "PATCH", {
          status: "TODO",
          version: task.version,
        });
        setNotice(`Riaperta: «${task.title}».`);
        return;
      }

      const mayHaveActiveChildren = task.childCount > 0;
      if (mayHaveActiveChildren) {
        const branch = await readPages<TreeBranchItem>(`/tasks/${task.id}/tree`);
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
      setNotice(`Completata: «${task.title}».`);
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
    setActionError("");
    setNotice("");
    try {
      const descendantIds = includeChildren ? activeDescendantIds : [];
      await mutateMission(`/tasks/${task.id}/complete`, "POST", {
        descendantIds,
        version: task.version,
      });
      setPendingComplete(null);
      setNotice(
        includeChildren
          ? `Completata «${task.title}» con ${activeDescendantIds.length} missioni figlie.`
          : `Completata solo la missione padre: «${task.title}».`,
      );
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
    setActionError("");
    setNotice("");
    try {
      const created = await mutateMission<TaskSummary>("/tasks", "POST", {
        title: childTitle,
        parentId: parent.id,
        areaId: parent.areaId ?? world.areaId,
        ...(parent.projectId ? { projectId: parent.projectId } : {}),
      });
      ensureExpanded(parent.id);
      setAddingChildForId(null);
      setNotice(`Missione figlia aggiunta a «${parent.title}»: «${created.title}».`);
    } catch (reason) {
      setRowError(parent.id, reason, "Creazione della missione figlia non riuscita.");
    } finally {
      setAddingChildBusy(false);
    }
  }

  const searchActive = Boolean(query.trim());

  function renderNode(node: MissionTreeNode) {
    const { task } = node;
    const done = task.status === "COMPLETED";
    const rowBusy = busyIds.has(task.id);
    const hasVisibleChildren = node.children.length > 0;
    const expanded = searchActive || !closedBranches.has(task.id);
    const sheetHref = worldMissionHref(world.id, task.id);
    const rowError = rowErrors[task.id];
    const showCompletePrompt = pendingComplete?.task.id === task.id;
    const showChildComposer = addingChildForId === task.id;
    const visualDepth = Math.min(node.depth, 3);

    return (
      <li
        key={task.id}
        className={`world-missions__branch ${node.depth > 0 ? "world-missions__branch--child" : ""}`}
        data-depth={visualDepth}
      >
        <div
          className={`world-missions__item ${done ? "world-missions__item--done" : ""} ${node.contextOnly ? "world-missions__item--context" : ""}`}
        >
          <div className="world-missions__lead">
            {hasVisibleChildren ? (
              <button
                type="button"
                className="world-missions__expand"
                aria-expanded={expanded}
                aria-label={`${expanded ? "Richiudi" : "Espandi"} le figlie di ${task.title}`}
                onClick={() => toggleBranch(task.id)}
              >
                {expanded ? "▾" : "▸"}
              </button>
            ) : (
              <span className="world-missions__expand-spacer" aria-hidden="true" />
            )}
            <button
              type="button"
              className={`world-missions__check ${done ? "world-missions__check--done" : ""}`}
              disabled={rowBusy}
              aria-label={done ? `Riapri ${task.title}` : `Completa ${task.title}`}
              aria-pressed={done}
              onClick={() => void handleToggleCheck(node)}
            >
              {done ? "✓" : ""}
            </button>
          </div>

          <div className="world-missions__content">
            <div className="world-missions__title-line">
              <a
                className="world-missions__title"
                href={sheetHref}
                onClick={(event) => {
                  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  openSheet(task.id, event.currentTarget);
                }}
              >
                {task.title}
              </a>
              {task.childCount > 0 && (
                <span className="world-missions__progress-pill" title={`${task.completedChildren} completate su ${task.childCount} sotto-missioni`}>
                  {progressOf(task)?.label}
                </span>
              )}
              {savings.has(task.id) && <span className="world-missions__progress-pill" title="Cifra raccolta">{savedLabel(savings.get(task.id)!)}</span>}
              {node.orphanedParent && (
                <span className="world-missions__parent-hint" title={node.parentTitle ? `Figlia di «${node.parentTitle}»` : "Missione figlia"}>
                  ↳ {node.parentTitle ?? "Sotto-missione"}
                </span>
              )}
            </div>

            <div className="world-missions__meta">
              <InlineStatusPill
                status={task.status}
                taskTitle={task.title}
                disabled={rowBusy}
                onChange={(next) => void handleStatusChange(task, next)}
              />
              <InlinePriorityPill
                priority={task.priority}
                taskTitle={task.title}
                disabled={rowBusy}
                onChange={(next) => void handlePriorityChange(task, next)}
              />
              {task.dueOn && (
                <span className={`world-missions__badge ${task.overdue ? "world-missions__badge--overdue" : ""}`}>
                  Scadenza {task.dueOn}
                </span>
              )}
              {task.projectId && projectTitles.has(task.projectId) && (
                <span className="world-missions__badge">{projectTitles.get(task.projectId)}</span>
              )}
            </div>
          </div>

          <div className="world-missions__row-actions">
            <button
              type="button"
              className={`world-missions__add-child ${showChildComposer ? "is-active" : ""}`}
              aria-label={`Aggiungi missione figlia a ${task.title}`}
              aria-expanded={showChildComposer}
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
            <a
              className="world-missions__open-detail"
              href={sheetHref}
              aria-label={`Apri scheda di ${task.title}`}
              onClick={(event) => {
                if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openSheet(task.id, event.currentTarget);
              }}
            >
              Dettagli
            </a>
            <a
              className="world-missions__project"
              href={projectionHref(task.id)}
              title="Apri come proiezione nel Reattore"
              aria-label={`Apri ${task.title} come proiezione nel Reattore`}
            >
              ◈
            </a>
          </div>
        </div>

        {rowError && (
          <div className="world-missions__row-error" role="alert">
            <span>{rowError.message}</span>
            {rowError.needsSheet && (
              <button
                type="button"
                className="world-missions__row-error-btn"
                onClick={(event) => openSheet(task.id, event.currentTarget)}
              >
                Apri scheda
              </button>
            )}
          </div>
        )}

        {showCompletePrompt && pendingComplete && (
          <ParentCompletePrompt
            taskTitle={task.title}
            activeCount={pendingComplete.activeDescendantIds.length}
            busy={rowBusy}
            onCompleteParentOnly={() => void handleConfirmParentComplete(false)}
            onCompleteWithChildren={() => void handleConfirmParentComplete(true)}
            onCancel={() => setPendingComplete(null)}
          />
        )}

        {showChildComposer && (
          <div className="world-missions__child-composer-wrap">
            <InlineChildComposer
              parentTitle={task.title}
              busy={addingChildBusy}
              onSubmit={(childTitle) => void handleAddChild(task, childTitle)}
              onCancel={() => setAddingChildForId(null)}
            />
          </div>
        )}

        {hasVisibleChildren && expanded && (
          <ul className="world-missions__children">
            {node.children.map((child) => renderNode(child))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <main className="world-missions" data-world-missions={world.id}>
      <header className="world-missions__header">
        <div>
          <p className="world-missions__eyebrow">
            {world.title}{sector ? ` · ${sector.title}` : ""}
          </p>
          <h1 id="page-title" tabIndex={-1}>Missioni</h1>
        </div>
        <div className="world-missions__head-links">
          <a
            className="world-missions__link"
            href={worldMissionHref(world.id, "new")}
            onClick={(event) => {
              if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              openSheet("new", event.currentTarget);
            }}
          >
            + Nuova con dettagli
          </a>
        </div>
      </header>

      <form className="world-missions__quick" onSubmit={(event) => void handleQuickCreate(event)} aria-label="Crea missione rapida">
        <label className="world-missions__quick-input">
          <span className="sr-only">Titolo della nuova missione</span>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            placeholder={`Nuova missione in ${world.title}…`}
            autoFocus={Boolean(initialTitle)}
            disabled={creating}
            required
          />
        </label>
        <button type="submit" className="world-missions__submit" disabled={creating || !title.trim()}>
          {creating ? "Creazione…" : "Aggiungi missione"}
        </button>
        {projectId && projectTitles.has(projectId) && (
          <p className="world-missions__context">
            Nel progetto «{projectTitles.get(projectId)}»
            <button type="button" onClick={() => setProjectId(null)}>Togli</button>
          </p>
        )}
      </form>

      <div className="world-missions__bar">
        <div className="world-missions__tabs" role="group" aria-label="Filtro stato missioni">
          <button type="button" aria-pressed={filter === "active"} onClick={() => setFilter("active")}>
            Attive <span>{counts.active}</span>
          </button>
          <button type="button" aria-pressed={filter === "completed"} onClick={() => setFilter("completed")}>
            Completate <span>{counts.completed}</span>
          </button>
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            Tutte <span>{counts.total}</span>
          </button>
        </div>

        <label className="world-missions__search">
          <span className="sr-only">Cerca tra le missioni</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtra per titolo o note…"
          />
        </label>
      </div>

      {notice && <p className="world-missions__notice" role="status">{notice}</p>}
      {(loadError || actionError) && <p className="world-missions__error" role="alert">{loadError || actionError}</p>}
      {loading && !tasks && <p className="world-missions__status" role="status">Caricamento missioni…</p>}

      {!loading && hierarchy.length === 0 ? (
        <div className="world-missions__empty">
          <h3>
            {query
              ? "Nessuna missione corrisponde alla ricerca."
              : filter === "completed"
                ? "Nessuna missione completata in questo mondo."
                : "Nessuna missione attiva in questo mondo."}
          </h3>
          <p>
            {query
              ? "Prova a svuotare il filtro di ricerca."
              : filter === "completed"
                ? "Le missioni che completi compariranno qui e potrai sempre riaprirle."
                : "Aggiungi subito la prima missione dal campo qui sopra: basta il titolo."}
          </p>
        </div>
      ) : (
        <ul className="world-missions__list">
          {hierarchy.map((node) => renderNode(node))}
        </ul>
      )}

      {activeTask && (
        <WorldMissionSheet
          world={world}
          taskParam={activeTask}
          initialTitle={initialTitle}
          initialProjectId={projectId}
          initialParentId={initialParentId}
          candidateTasks={tasks ?? []}
          onClose={closeSheet}
          onOpenTask={(nextId) => openSheet(nextId)}
          onNotice={setNotice}
        />
      )}
    </main>
  );
}
