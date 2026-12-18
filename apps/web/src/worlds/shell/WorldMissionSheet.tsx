import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { TaskDetail, TaskInput, TaskPriority, TaskStatus, TaskSummary, TaskUpdateResult } from "@the-plan/contracts";
import { sectors } from "../../cosmic/sectors";
import { descendantIdsOf, isTaskActive } from "../../missions/missionHierarchy";
import { missionRequest, mutateMission, RequestError, useMissionData, usePagedMissions } from "../../missions/missionClient";
import { projectionHref } from "../../missions/navigationContext";
import type { WorldManifest } from "../registry";
import "./world-mission-sheet.css";

const statusOptions: readonly { value: TaskStatus; label: string }[] = [
  { value: "TODO", label: "Da fare" },
  { value: "IN_PROGRESS", label: "In corso" },
  { value: "WAITING", label: "In attesa" },
  { value: "BLOCKED", label: "Bloccata" },
  { value: "COMPLETED", label: "Completata" },
];

const priorityOptions: readonly { value: TaskPriority; label: string }[] = [
  { value: "LOW", label: "Bassa" },
  { value: "MEDIUM", label: "Normale" },
  { value: "HIGH", label: "Alta" },
  { value: "CRITICAL", label: "Critica" },
];

export function normalizeWebLink(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function formatLinkLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "");
    const path = parsed.pathname === "/" ? "" : parsed.pathname.slice(0, 34) + (parsed.pathname.length > 34 ? "…" : "");
    return `${host}${path}`;
  } catch {
    return url;
  }
}

export function buildMissionPatchPayload(
  draft: {
    title: string;
    description: string;
    notes: string;
    status: TaskStatus;
    priority: TaskPriority;
    dueOn: string;
    scheduledOn: string;
    links: string[];
    tags: string[];
    otherAreaIds: string[];
    estimatedMinutes: string;
    parentId?: string | null;
    overrideReason?: string;
  },
  original: TaskDetail | null,
  worldAreaId: string,
  versionOverride?: number,
  initialProjectId?: string | null,
  initialTopicId?: string | null,
): TaskInput {
  const dueOnValue = draft.dueOn.trim() || null;
  const scheduledOnValue = draft.scheduledOn.trim() || null;
  const minutesValue = draft.estimatedMinutes.trim() ? Number(draft.estimatedMinutes.trim()) : null;
  const normalizedParent = draft.parentId === undefined ? undefined : (draft.parentId?.trim() || null);
  const base: TaskInput = {
    title: draft.title.trim(),
    description: draft.description,
    notes: draft.notes,
    status: draft.status,
    priority: draft.priority,
    links: draft.links,
    tags: draft.tags,
    otherAreaIds: draft.otherAreaIds,
    estimatedMinutes: Number.isFinite(minutesValue) ? minutesValue : null,
    ...(draft.overrideReason?.trim() ? { overrideReason: draft.overrideReason.trim() } : {}),
  };

  if (!original) {
    return {
      ...base,
      areaId: worldAreaId,
      ...(normalizedParent ? { parentId: normalizedParent } : {}),
      ...(initialTopicId ? { topicId: initialTopicId } : {}),
      ...(initialProjectId ? { projectId: initialProjectId } : {}),
      ...(dueOnValue ? { dueOn: dueOnValue } : {}),
      ...(scheduledOnValue ? { scheduledOn: scheduledOnValue } : {}),
    };
  }

  const patch: TaskInput = {
    ...base,
    version: versionOverride ?? original.version,
  };
  if (normalizedParent !== undefined && normalizedParent !== (original.parentId ?? null)) {
    patch.parentId = normalizedParent;
  }
  if (dueOnValue !== (original.dueOn ?? null)) {
    patch.dueOn = dueOnValue;
    patch.dueAt = null;
  }
  if (scheduledOnValue !== (original.scheduledOn ?? null)) {
    patch.scheduledOn = scheduledOnValue;
    patch.startsAt = null;
    patch.endsAt = null;
  }
  return patch;
}

interface WorldMissionSheetProps {
  world: WorldManifest;
  taskParam: string;
  initialTitle?: string;
  initialTopicId?: string | null;
  initialProjectId?: string | null;
  initialParentId?: string | null;
  candidateTasks?: readonly TaskSummary[];
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onNotice?: (message: string) => void;
}

export function WorldMissionSheet({
  world,
  taskParam,
  initialTitle = "",
  initialTopicId,
  initialProjectId = null,
  initialParentId = null,
  candidateTasks,
  onClose,
  onOpenTask,
  onNotice,
}: WorldMissionSheetProps) {
  const isNew = taskParam === "new";
  const { data: loadedTask, loading, error: loadError } = useMissionData<TaskDetail>(isNew ? null : `/tasks/${taskParam}`);
  const fallbackCandidates = usePagedMissions<TaskSummary>(
    candidateTasks !== undefined ? null : `/tasks?areaId=${encodeURIComponent(world.areaId)}&order=importanza`,
  );
  const allCandidates = candidateTasks ?? fallbackCandidates.data ?? [];
  const topicId = isNew ? initialTopicId : loadedTask?.topicId;
  const topic = topicId ? world.missionTopic?.(topicId) : undefined;
  const topicInfo = useMissionData<{ title: string }>(topic?.endpoint ?? null);
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const [saveState, setSaveState] = useState("");
  const [lastParam, setLastParam] = useState(taskParam);
  if (taskParam !== lastParam) {
    setLastParam(taskParam);
    setSaveState("");
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.contains(document.activeElement)) return;
      (dialog.querySelector<HTMLElement>(".wms-title-input") ?? dialog).focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [taskParam, loadedTask?.id]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (event.key === "Tab" && dialog) {
        const controls = Array.from(dialog.querySelectorAll<HTMLElement>("button:enabled, input:enabled, textarea:enabled, select:enabled, a[href], summary"))
          .filter((el) => el.getClientRects().length > 0 && el.tabIndex >= 0);
        const first = controls[0];
        const last = controls.at(-1);
        if (!dialog.contains(document.activeElement) || document.activeElement === dialog ||
            document.activeElement === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  return (
    <div
      className="wms-backdrop"
      data-wms-world={world.id}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="wms-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {!isNew && loading && !loadedTask && (
          <div className="wms-loading">
            <header className="wms-top">
              <p className="wms-eyebrow">{world.title} · SCHEDA MISSIONE</p>
              <button type="button" className="wms-close" onClick={onClose} aria-label="Chiudi scheda missione">✕</button>
            </header>
            <p className="wms-status-text" role="status">Caricamento scheda missione…</p>
          </div>
        )}

        {!isNew && loadError && !loadedTask && (
          <div className="wms-loading">
            <header className="wms-top">
              <p className="wms-eyebrow">{world.title} · SCHEDA MISSIONE</p>
              <button type="button" className="wms-close" onClick={onClose} aria-label="Chiudi scheda missione">✕</button>
            </header>
            <p className="wms-error" role="alert">{loadError}</p>
            <button type="button" className="wms-btn wms-btn--ghost" onClick={onClose}>Torna alle missioni</button>
          </div>
        )}

        {(isNew || loadedTask) && (
          <SheetEditor
            key={isNew ? `new:${initialParentId ?? ""}` : `${loadedTask!.id}:${loadedTask!.version}`}
            world={world}
            task={isNew ? null : loadedTask!}
            initialProjectId={initialProjectId}
            initialTopicId={initialTopicId}
            initialParentId={initialParentId}
            initialTitle={initialTitle}
            candidateTasks={allCandidates}
            topicLink={topic && <a className="wms-subtle-link" href={topic.href}>
              Argomento · {topicInfo.data?.title ?? (topicInfo.error ? "Non disponibile" : "Caricamento…")}
            </a>}
            titleId={titleId}
            saveState={saveState}
            onSaveState={setSaveState}
            onClose={onClose}
            onOpenTask={onOpenTask}
            onNotice={onNotice}
          />
        )}
      </section>
    </div>
  );
}

function SheetEditor({
  world,
  task,
  initialProjectId,
  initialTopicId,
  initialParentId,
  initialTitle,
  candidateTasks,
  topicLink,
  titleId,
  saveState,
  onSaveState,
  onClose,
  onOpenTask,
  onNotice,
}: {
  world: WorldManifest;
  task: TaskDetail | null;
  initialProjectId?: string | null;
  initialTopicId?: string | null;
  initialParentId?: string | null;
  initialTitle: string;
  candidateTasks: readonly TaskSummary[];
  topicLink?: React.ReactNode;
  titleId: string;
  saveState: string;
  onSaveState: (value: string) => void;
  onClose: () => void;
  onOpenTask: (taskId: string) => void;
  onNotice?: (message: string) => void;
}) {
  const isNew = !task;
  const [title, setTitle] = useState(task?.title ?? initialTitle);
  const [description, setDescription] = useState(task?.description ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "TODO");
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "MEDIUM");
  const [parentId, setParentId] = useState<string>(task?.parentId ?? initialParentId ?? "");
  const [dueOn, setDueOn] = useState(task?.dueOn ?? "");
  const [scheduledOn, setScheduledOn] = useState(task?.scheduledOn ?? "");
  const [links, setLinks] = useState<string[]>(task?.links ?? []);
  const [linkInput, setLinkInput] = useState("");
  const [linkError, setLinkError] = useState("");
  const [tags, setTags] = useState<string[]>(task?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [otherAreaIds, setOtherAreaIds] = useState<string[]>(task?.otherAreaIds ?? []);
  const [estimatedMinutes, setEstimatedMinutes] = useState(task?.estimatedMinutes ? String(task.estimatedMinutes) : "");
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [subtaskBusy, setSubtaskBusy] = useState(false);
  const [togglingChildId, setTogglingChildId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflictLatest, setConflictLatest] = useState<TaskDetail | null>(null);
  const [overrideReasonRequired, setOverrideReasonRequired] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [trashing, setTrashing] = useState(false);

  const otherSectors = useMemo(
    () => sectors.filter((sector) => sector.id !== (task?.areaId ?? world.areaId)),
    [task?.areaId, world.areaId],
  );

  // Exclude self and all descendants so cycles cannot be created from the UI.
  const eligibleParents = useMemo(() => {
    const forbidden = new Set<string>();
    if (task) {
      for (const id of descendantIdsOf(task.id, candidateTasks)) forbidden.add(id);
      for (const child of task.children ?? []) forbidden.add(child.id);
    }
    return candidateTasks
      .filter((candidate) => !forbidden.has(candidate.id))
      .sort((a, b) => {
        const activeDiff = Number(isTaskActive(b.status)) - Number(isTaskActive(a.status));
        if (activeDiff !== 0) return activeDiff;
        return a.title.localeCompare(b.title, "it-IT");
      });
  }, [task, candidateTasks]);

  const localParent = parentId ? candidateTasks.find((c) => c.id === parentId) ?? null : null;
  const externalParent = useMissionData<TaskDetail>(parentId && !localParent ? `/tasks/${parentId}` : null);
  const resolvedParentTitle = localParent?.title ?? externalParent.data?.title ?? null;
  const parentNotInOptions = Boolean(parentId && !eligibleParents.some((item) => item.id === parentId));

  const isCompleted = status === "COMPLETED";

  async function persist(versionOverride?: number, statusOverride?: TaskStatus) {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Inserisci un titolo per la missione.");
      return;
    }
    setSaving(true);
    setError("");
    onSaveState("");
    const effectiveStatus = statusOverride ?? status;
    const payload = buildMissionPatchPayload(
      {
        title: cleanTitle,
        description,
        notes,
        status: effectiveStatus,
        priority,
        parentId: parentId || null,
        dueOn,
        scheduledOn,
        links,
        tags,
        otherAreaIds,
        estimatedMinutes,
        overrideReason: overrideReasonRequired ? overrideReason : undefined,
      },
      task,
      world.areaId,
      versionOverride,
      initialProjectId,
      initialTopicId,
    );

    try {
      if (isNew) {
        const created = await mutateMission<TaskSummary>("/tasks", "POST", payload);
        onNotice?.(`Missione creata: «${created.title}».`);
        onOpenTask(created.id);
      } else {
        await mutateMission<TaskUpdateResult>(`/tasks/${task.id}`, "PATCH", payload);
        setConflictLatest(null);
        setOverrideReasonRequired(false);
        onSaveState("Salvato");
        onNotice?.(`Missione aggiornata: «${cleanTitle}».`);
      }
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 409 && reason.details.code === "OPEN_DEPENDENCIES") {
        setOverrideReasonRequired(true);
        setError(reason.message);
      } else if (reason instanceof RequestError && reason.status === 409 && task) {
        const latest = await missionRequest<TaskDetail>(`/tasks/${task.id}`).catch(() => null);
        if (latest && latest.version !== (versionOverride ?? task.version)) {
          setConflictLatest(latest);
          setError("La missione è stata modificata altrove. La tua bozza è intatta: puoi sovrascrivere o ricaricare la versione più recente.");
        } else {
          setError(reason.message);
        }
      } else {
        setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function toggleMainCompletion() {
    const nextStatus: TaskStatus = isCompleted ? "TODO" : "COMPLETED";
    setStatus(nextStatus);
    if (!isNew) {
      await persist(conflictLatest?.version, nextStatus);
    }
  }

  function handleAddLink() {
    setLinkError("");
    const normalized = normalizeWebLink(linkInput);
    if (!normalized) {
      setLinkError("Inserisci un indirizzo web valido (es. https://youtube.com/…).");
      return;
    }
    if (!links.includes(normalized)) {
      setLinks((prev) => [...prev, normalized]);
    }
    setLinkInput("");
  }

  function handleAddTag() {
    const clean = tagInput.trim().replace(/^#+/, "");
    if (!clean) return;
    if (!tags.some((t) => t.toLocaleLowerCase("it-IT") === clean.toLocaleLowerCase("it-IT"))) {
      setTags((prev) => [...prev, clean]);
    }
    setTagInput("");
  }

  async function handleAddSubtask(event: React.FormEvent) {
    event.preventDefault();
    if (!task) return;
    const clean = subtaskTitle.trim();
    if (!clean) return;
    setSubtaskBusy(true);
    setError("");
    try {
      await mutateMission<TaskSummary>("/tasks", "POST", {
        title: clean,
        parentId: task.id,
        areaId: task.areaId ?? world.areaId,
        ...(task.projectId ? { projectId: task.projectId } : {}),
      });
      setSubtaskTitle("");
      onSaveState("Passo aggiunto");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiunta del passo non riuscita.");
    } finally {
      setSubtaskBusy(false);
    }
  }

  async function handleToggleSubtask(child: TaskSummary) {
    const nextStatus: TaskStatus = child.status === "COMPLETED" ? "TODO" : "COMPLETED";
    setTogglingChildId(child.id);
    setError("");
    try {
      await mutateMission(`/tasks/${child.id}`, "PATCH", {
        status: nextStatus,
        version: child.version,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiornamento del passo non riuscito.");
    } finally {
      setTogglingChildId(null);
    }
  }

  async function handleTrash() {
    if (!task) return;
    setTrashing(true);
    setError("");
    try {
      await mutateMission(`/tasks/${task.id}`, "DELETE");
      onNotice?.(`Missione spostata nel Cestino: «${task.title}».`);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Spostamento nel Cestino non riuscito.");
      setTrashing(false);
    }
  }

  function toggleOtherArea(areaId: string) {
    setOtherAreaIds((prev) => prev.includes(areaId) ? prev.filter((id) => id !== areaId) : [...prev, areaId]);
  }

  const children = task?.children ?? [];

  return (
    <form
      className="wms-form"
      onSubmit={(event) => {
        event.preventDefault();
        void persist(conflictLatest?.version);
      }}
    >
      {/* 1. Clean Authoritative Header */}
      <header className="wms-header">
        <div className="wms-top">
          <p className="wms-eyebrow" id={titleId}>
            {world.title} · {isNew ? "NUOVA MISSIONE" : "SCHEDA MISSIONE"}
          </p>
          <div className="wms-top-right">
            {saveState && <span className="wms-saved-pill" role="status">{saveState}</span>}
            <button type="button" className="wms-close" onClick={onClose} aria-label="Chiudi scheda missione">✕</button>
          </div>
        </div>

        {parentId && (
          <div className="wms-parent-banner">
            <span>
              ↳ Missione figlia di <strong>{resolvedParentTitle ?? "missione padre"}</strong>
            </span>
            <button
              type="button"
              className="wms-parent-jump"
              onClick={() => onOpenTask(parentId)}
            >
              Apri missione padre ↑
            </button>
          </div>
        )}

        {topicLink}
        <div className="wms-title-row">
          <button
            type="button"
            className={`wms-check ${isCompleted ? "wms-check--done" : ""}`}
            aria-label={isCompleted ? "Segna missione come da fare" : "Segna missione come completata"}
            aria-pressed={isCompleted}
            disabled={saving}
            onClick={() => void toggleMainCompletion()}
          >
            {isCompleted ? "✓" : ""}
          </button>
          <input
            type="text"
            className={`wms-title-input ${isCompleted ? "wms-title-input--done" : ""}`}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Titolo della missione…"
            aria-label="Titolo della missione"
            maxLength={200}
            required
            autoFocus={isNew}
          />
        </div>
      </header>

      {/* Scrollable Editorial Body */}
      <div className="wms-body">
        {/* 2. Quick Properties Strip (single harmonious row, zero tabs) */}
        <section className="wms-props" aria-label="Proprietà rapide">
          <label className="wms-prop">
            <span>Stato</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
              data-status={status.toLowerCase()}
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
              {status === "CANCELLED" && <option value="CANCELLED">Annullata</option>}
            </select>
          </label>

          <label className="wms-prop">
            <span>Priorità</span>
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as TaskPriority)}
              data-priority={priority.toLowerCase()}
            >
              {priorityOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>

          <div className="wms-prop">
            <label htmlFor="wms-due-on">Scadenza</label>
            <div className="wms-date-wrap">
              <input
                id="wms-due-on"
                type="date"
                value={dueOn}
                onChange={(event) => setDueOn(event.target.value)}
              />
              {dueOn && (
                <button type="button" className="wms-clear-date" onClick={() => setDueOn("")} aria-label="Rimuovi scadenza" title="Rimuovi scadenza">×</button>
              )}
            </div>
          </div>

          <div className="wms-prop">
            <label htmlFor="wms-scheduled-on">Pianificata il</label>
            <div className="wms-date-wrap">
              <input
                id="wms-scheduled-on"
                type="date"
                value={scheduledOn}
                onChange={(event) => setScheduledOn(event.target.value)}
              />
              {scheduledOn && (
                <button type="button" className="wms-clear-date" onClick={() => setScheduledOn("")} aria-label="Rimuovi data pianificata" title="Rimuovi data pianificata">×</button>
              )}
            </div>
          </div>

          <label className="wms-prop wms-prop--full">
            <span>Missione padre</span>
            <select
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
              aria-label="Missione padre"
            >
              <option value="">Nessuna (missione principale)</option>
              {parentNotInOptions && (
                <option value={parentId}>
                  {resolvedParentTitle ? `${resolvedParentTitle} (altra area)` : "Missione padre (altra area)"}
                </option>
              )}
              {eligibleParents.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title}{candidate.status === "COMPLETED" ? " (completata)" : ""}
                </option>
              ))}
            </select>
          </label>
        </section>

        {/* 3. Editorial Body: Description & Notes */}
        <section className="wms-section" aria-label="Descrizione e appunti">
          <label className="wms-section-field">
            <span className="wms-section-label">Descrizione</span>
            <textarea
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Contesto, obiettivo o risultato atteso…"
              maxLength={4000}
            />
          </label>
          <label className="wms-section-field">
            <span className="wms-section-label">Appunti operativi</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Note di studio, timestamp, osservazioni…"
              maxLength={12000}
            />
          </label>
        </section>

        {/* 4. Subtasks / Steps */}
        {!isNew && (
          <section className="wms-section" aria-label="Sotto-missioni e passi">
            <div className="wms-section-head">
              <span className="wms-section-label">Sotto-missioni / Passi</span>
              {children.length > 0 && (
                <span className="wms-counter">
                  {children.filter((c) => c.status === "COMPLETED").length}/{children.length}
                </span>
              )}
            </div>

            {children.length > 0 && (
              <ul className="wms-subtasks">
                {children.map((child) => {
                  const childDone = child.status === "COMPLETED";
                  return (
                    <li key={child.id} className={childDone ? "is-done" : ""}>
                      <button
                        type="button"
                        className={`wms-subcheck ${childDone ? "wms-subcheck--done" : ""}`}
                        disabled={togglingChildId === child.id}
                        aria-label={childDone ? `Riapri ${child.title}` : `Completa ${child.title}`}
                        aria-pressed={childDone}
                        onClick={() => void handleToggleSubtask(child)}
                      >
                        {childDone ? "✓" : ""}
                      </button>
                      <button
                        type="button"
                        className="wms-subtask-link"
                        onClick={() => onOpenTask(child.id)}
                      >
                        {child.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="wms-inline-add">
              <input
                type="text"
                value={subtaskTitle}
                onChange={(event) => setSubtaskTitle(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleAddSubtask(event);
                  }
                }}
                placeholder="+ Aggiungi passo / sotto-missione…"
                aria-label="Aggiungi passo o sotto-missione"
                maxLength={200}
                disabled={subtaskBusy}
              />
              <button
                type="button"
                className="wms-btn wms-btn--ghost"
                disabled={subtaskBusy || !subtaskTitle.trim()}
                onClick={(event) => void handleAddSubtask(event)}
              >
                {subtaskBusy ? "…" : "Aggiungi"}
              </button>
            </div>
          </section>
        )}

        {/* 5. Links & Resources */}
        <section className="wms-section" aria-label="Link e risorse">
          <span className="wms-section-label">Link &amp; Risorse</span>
          {links.length > 0 && (
            <ul className="wms-links">
              {links.map((href) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noreferrer">
                    <span>{formatLinkLabel(href)}</span>
                    <span className="wms-ext" aria-hidden="true">↗</span>
                  </a>
                  <button
                    type="button"
                    className="wms-chip-remove"
                    aria-label={`Rimuovi link ${href}`}
                    onClick={() => setLinks((prev) => prev.filter((item) => item !== href))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="wms-inline-add">
            <input
              type="url"
              value={linkInput}
              onChange={(event) => { setLinkInput(event.target.value); setLinkError(""); }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleAddLink();
                }
              }}
              placeholder="+ Aggiungi link (https://…)"
              aria-label="Aggiungi link esterno"
            />
            <button type="button" className="wms-btn wms-btn--ghost" disabled={!linkInput.trim()} onClick={handleAddLink}>
              Aggiungi
            </button>
          </div>
          {linkError && <p className="wms-inline-error" role="alert">{linkError}</p>}
        </section>

        {/* 6. Tags */}
        <section className="wms-section" aria-label="Etichette">
          <span className="wms-section-label">Etichette</span>
          <div className="wms-tags-wrap">
            {tags.map((tag) => (
              <span key={tag} className="wms-tag">
                <span>#{tag}</span>
                <button
                  type="button"
                  aria-label={`Rimuovi etichetta ${tag}`}
                  onClick={() => setTags((prev) => prev.filter((item) => item !== tag))}
                >
                  ×
                </button>
              </span>
            ))}
            <input
              type="text"
              className="wms-tag-input"
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === ",") {
                  event.preventDefault();
                  handleAddTag();
                }
              }}
              onBlur={() => { if (tagInput.trim()) handleAddTag(); }}
              placeholder="+ Etichetta…"
              aria-label="Aggiungi etichetta"
              maxLength={80}
            />
          </div>
        </section>

        {/* 7. Discreet Advanced Accordion */}
        <details className="wms-advanced">
          <summary>Opzioni avanzate</summary>
          <div className="wms-advanced__body">
            <label className="wms-section-field wms-minutes">
              <span className="wms-section-label">Durata stimata (minuti)</span>
              <input
                type="number"
                min={1}
                max={1440}
                value={estimatedMinutes}
                onChange={(event) => setEstimatedMinutes(event.target.value)}
                placeholder="es. 30"
              />
            </label>

            <fieldset className="wms-areas-fieldset">
              <legend>Altre aree collegate</legend>
              <div className="wms-areas-grid">
                {otherSectors.map((sector) => (
                  <label key={sector.id} className="wms-area-pill">
                    <input
                      type="checkbox"
                      checked={otherAreaIds.includes(sector.id)}
                      onChange={() => toggleOtherArea(sector.id)}
                    />
                    <span>{sector.title}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {task && (
              <div className="wms-advanced__links">
                <a href={projectionHref(task.id)} className="wms-subtle-link">
                  Apri nel Reattore ◈
                </a>
              </div>
            )}
          </div>
        </details>

        {overrideReasonRequired && (
          <label className="wms-section-field">
            <span className="wms-section-label">Motivazione completamento con prerequisiti aperti</span>
            <input
              type="text"
              value={overrideReason}
              onChange={(event) => setOverrideReason(event.target.value)}
              placeholder="Indica il motivo per completare comunque…"
              maxLength={300}
            />
          </label>
        )}

        {error && (
          <div className="wms-error-box" role="alert">
            <p>{error}</p>
            {conflictLatest && (
              <div className="wms-conflict-actions">
                <button
                  type="button"
                  className="wms-btn wms-btn--primary"
                  disabled={saving}
                  onClick={() => void persist(conflictLatest.version)}
                >
                  Salva comunque la mia bozza
                </button>
                <button
                  type="button"
                  className="wms-btn wms-btn--ghost"
                  onClick={() => {
                    setTitle(conflictLatest.title);
                    setDescription(conflictLatest.description);
                    setNotes(conflictLatest.notes);
                    setStatus(conflictLatest.status);
                    setPriority(conflictLatest.priority);
                    setParentId(conflictLatest.parentId ?? "");
                    setDueOn(conflictLatest.dueOn ?? "");
                    setScheduledOn(conflictLatest.scheduledOn ?? "");
                    setLinks(conflictLatest.links);
                    setTags(conflictLatest.tags);
                    setOtherAreaIds(conflictLatest.otherAreaIds);
                    setEstimatedMinutes(conflictLatest.estimatedMinutes ? String(conflictLatest.estimatedMinutes) : "");
                    setConflictLatest(null);
                    setError("");
                  }}
                >
                  Ricarica versione salvata
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 8. Harmonious Footer */}
      <footer className="wms-footer">
        <div className="wms-footer__left">
          {!isNew && !confirmTrash && (
            <button
              type="button"
              className="wms-btn wms-btn--danger-ghost"
              disabled={saving || trashing}
              onClick={() => setConfirmTrash(true)}
            >
              Sposta nel Cestino
            </button>
          )}
          {!isNew && confirmTrash && (
            <div className="wms-trash-confirm">
              <span>Spostare nel Cestino?</span>
              <button type="button" className="wms-btn wms-btn--danger" disabled={trashing} onClick={() => void handleTrash()}>
                {trashing ? "…" : "Conferma"}
              </button>
              <button type="button" className="wms-btn wms-btn--text" onClick={() => setConfirmTrash(false)}>
                Annulla
              </button>
            </div>
          )}
        </div>

        <div className="wms-footer__right">
          <button type="button" className="wms-btn wms-btn--ghost" onClick={onClose}>
            Chiudi
          </button>
          <button type="submit" className="wms-btn wms-btn--primary" disabled={saving || !title.trim()}>
            {saving ? "Salvataggio…" : isNew ? "Crea missione" : "Salva modifiche"}
          </button>
        </div>
      </footer>
    </form>
  );
}
