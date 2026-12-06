import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChecklistItem, TaskDetail as TaskRecord, TaskInput, TaskSummary, TaskUpdateResult, WorldDetail } from "@the-plan/contracts";
import { discardDraft, leaveEditor, saveDraft, saveDraftIfDirty, useDraftForm, useHasDraftsIn } from "./draftGuard";
import { changedFields, type FieldReaders } from "./conflict";
import { ConflictPanel } from "./ConflictPanel";
import { sectors } from "../cosmic/sectors";
import { announceMissionChange, missionRequest, mutateMission, RequestError, useMissionData, usePagedMissions, versionConflict } from "./missionClient";
import { MissionSchedules } from "../temporal/MissionSchedules";
import { TaskRecurrence } from "./TaskRecurrence";
import { changedRelations, changedResourceIds, needsCurrentOption, type RelationValues } from "./taskRelations";
import { MissionTree } from "./MissionTree";
import { TaskDependencies } from "./TaskDependencies";
import { describeDeadline, describeSchedule, exclusiveTimeGroups, formatMinutes, statusLabels as statuses } from "./missionProperties";
import { originLabel, readOrigin, subscribeOrigin } from "./navigationContext";
import "./architect.css";
import "./tasks.css";

const priorities = { CRITICAL: "Critica", HIGH: "Alta", MEDIUM: "Media", LOW: "Bassa" } as const;
type Module = "overview" | "identity" | "priority" | "time" | "structure" | "materials" | "relations";
const conflictFields: FieldReaders<TaskRecord> = {
  Titolo: (t) => t.title, Etichetta: (t) => t.label, Descrizione: (t) => t.description, Note: (t) => t.notes, "Area principale": (t) => t.areaId,
  "Altre aree": (t) => [...t.otherAreaIds].sort(), Stato: (t) => t.status, "Priorità": (t) => t.priority,
  "Modalità priorità": (t) => t.priorityMode, Importanza: (t) => t.importance, Classificazione: (t) => t.essential,
  Tag: (t) => [...t.tags].sort(), Link: (t) => t.links, Scadenza: (t) => [t.dueOn, t.dueAt], "Data pianificata": (t) => t.scheduledOn,
  "Intervallo orario": (t) => [t.startsAt, t.endsAt], "Completamento automatico del genitore": (t) => t.autoCompleteChildren,
  "Durata stimata": (t) => t.estimatedMinutes, "Durata effettiva": (t) => t.actualMinutes, "Ordine manuale": (t) => t.sortOrder,
  "Missione genitore": (t) => t.parentId, Progetto: (t) => t.projectId, Obiettivo: (t) => t.goalId, Argomento: (t) => t.topicId,
  "Risorse collegate": (t) => t.resources.map((item) => item.id).sort(),
};
type Conflict = { latest: TaskRecord; fields: string[] };
// Form fields as the editor sends them, read from the version the editor was opened with.
const sentFields: Partial<Record<keyof TaskInput, (t: TaskRecord) => unknown>> = {
  title: (t) => t.title, label: (t) => t.label, description: (t) => t.description, notes: (t) => t.notes, areaId: (t) => t.areaId,
  priority: (t) => t.priority, otherAreaIds: (t) => [...t.otherAreaIds].sort(), priorityMode: (t) => t.priorityMode,
  status: (t) => t.status, tags: (t) => [...t.tags].sort(),
  links: (t) => t.links, dueOn: (t) => t.dueOn, dueAt: (t) => t.dueAt, scheduledOn: (t) => t.scheduledOn,
  startsAt: (t) => t.startsAt, endsAt: (t) => t.endsAt, autoCompleteChildren: (t) => t.autoCompleteChildren,
  estimatedMinutes: (t) => t.estimatedMinutes,
};
/** Keeps only what the user changed, so saving over a newer version cannot revert fields changed elsewhere. */
function keepUserChanges(input: TaskInput, opened: TaskRecord) {
  const unordered = new Set<keyof TaskInput>(["tags", "otherAreaIds"]);
  const before = { ...input };
  for (const [key, read] of Object.entries(sentFields) as [keyof TaskInput, (t: TaskRecord) => unknown][]) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    const sent = JSON.stringify(unordered.has(key) && Array.isArray(value) ? [...value].sort() : value ?? null);
    if (sent === JSON.stringify(read(opened) ?? null)) delete input[key];
  }
  // A deadline or a planning form is sent whole when the user changed any part of it.
  for (const group of exclusiveTimeGroups) {
    if (group.some((key) => Object.hasOwn(input, key))) for (const key of group) (input as Record<string, unknown>)[key] = before[key];
  }
  if (!input.overrideReason) delete input.overrideReason;
}
const modules: readonly [Module, string][] = [["identity", "Identità"], ["priority", "Priorità"], ["time", "Tempo"], ["structure", "Struttura"], ["materials", "Materiali"], ["relations", "Relazioni"]];

const moduleKey = (id: string) => `the-plan.mission-module.${id}`;
function storedModule(id: string): Module {
  try {
    const value = sessionStorage.getItem(moduleKey(id));
    return value === "overview" || modules.some(([entry]) => entry === value) ? value as Module : "overview";
  } catch { return "overview"; }
}

/** Back to the view the mission was opened from, with its filters (Sprint 03.4.1). */
function ReturnLink({ fallback, fallbackLabel, className }: { fallback: string; fallbackLabel: string; className?: string }) {
  const origin = useSyncExternalStore(subscribeOrigin, readOrigin);
  return <a className={className} href={origin ?? fallback}>← Torna a {origin ? originLabel(origin) : fallbackLabel}</a>;
}

/**
 * Where the Mission Architect is shown. "page" is the mission page of Sprint 03.x; "projection" (Sprint 03.4.4) is the
 * same editor inside a Command Center projection: same modules, validation, saving, conflicts and draft guard.
 */
export type ArchitectSurface = "page" | "projection";

export function TaskDetail({ id, surface = "page", onTitle }: { id: string; surface?: ArchitectSurface; onTitle?: (title: string) => void }) {
  const { data: latest, error, loading } = useMissionData<TaskRecord>(`/tasks/${id}`);
  const scope = useRef<HTMLElement>(null);
  const projected = surface === "projection";
  useEffect(() => { if (latest?.title) onTitle?.(latest.title); }, [latest?.title, onTitle]);
  // Each mission keeps its own open module, so parent → subtask → parent returns to the same place.
  const [opened, setOpened] = useState(() => ({ id, module: storedModule(id) }));
  if (opened.id !== id) setOpened({ id, module: storedModule(id) });
  const module = opened.id === id ? opened.module : storedModule(id);
  const setModule = useCallback((value: Module) => {
    setOpened({ id, module: value });
    try { sessionStorage.setItem(moduleKey(id), value); } catch { /* Storage is optional. */ }
  }, [id]);
  const [feedback, setFeedback] = useState("");
  // Sprint 03.4.3 · auto-completion switched on with every subtask already completed: asked, never silent.
  const [offer, setOffer] = useState<{ id: string; version: number }>();
  const [offerError, setOfferError] = useState("");
  // Only this editor's unsaved changes count: another mission open beside it keeps following the stored data.
  const dirty = useHasDraftsIn(scope);
  const [baseline, setBaseline] = useState(latest);
  if (!dirty && latest !== baseline) setBaseline(latest);
  const task = dirty && baseline?.id === id && baseline.version !== latest?.version ? baseline : latest;
  const Surface = projected ? "div" : "main";
  return <Surface ref={scope as React.RefObject<HTMLDivElement>} className={projected ? "mission-page mission-page--projection" : "mission-page"} data-mission-scope="">
    {task?.parentId ? <a href={`#/task/${task.parentId}`}>← Missione genitore</a>
      : !projected && <ReturnLink fallback={task?.areaId ? `#/settori/${task.areaId}?panel=tasks` : "#/tasks"} fallbackLabel={task?.areaId ? "Area" : "Task Matrix"} />}
    {task?.parentId && !projected && <ReturnLink className="mission-page__origin" fallback={task.areaId ? `#/settori/${task.areaId}?panel=tasks` : "#/tasks"} fallbackLabel={task.areaId ? "Area" : "Task Matrix"} />}
    {loading && <p role="status">Caricamento task…</p>}
    {error && <p role="alert">{error}</p>}
    {feedback && <p role="status">{feedback}</p>}
    {offer?.id === id && task && <div className="architect-delete" role="group" aria-label="Conferma completamento automatico">
      <h2>Tutti i sottotask sono già completati</h2>
      <p>Hai attivato il completamento automatico quando ogni sottotask di «{task.title}» era già completato. Vuoi completare ora la missione? Se non lo fai resta aperta, e l'opzione scatterà al prossimo completamento di un sottotask.</p>
      {offerError && <p role="alert">{offerError}</p>}
      <button type="button" onClick={() => void mutateMission(`/tasks/${offer.id}`, "PATCH", { status: "COMPLETED", version: offer.version })
        .then(() => { setOffer(undefined); setOfferError(""); setFeedback("Missione completata."); },
          (reason: unknown) => setOfferError(versionConflict(reason) ? "La missione è cambiata altrove nel frattempo: nulla è stato completato. Ricontrolla i sottotask." : reason instanceof Error ? reason.message : "Completamento non riuscito."))}>Completa ora la missione</button>
      <button type="button" onClick={() => { setOffer(undefined); setOfferError(""); }}>Non ora</button>
    </div>}
    {task && <TaskEditor key={`${task.id}:${task.version}`} task={task} surface={surface} module={module} onModule={setModule} onFeedback={setFeedback} onReload={setBaseline} onAutoCompletionReady={(version) => setOffer({ id, version })} />}
  </Surface>;
}

export function MissionArchitectNew({ areaId, projectId, goalId, topicId, parentId }: { areaId?: string | null; projectId?: string | null; goalId?: string | null; topicId?: string | null; parentId?: string | null }) {
  const [module, setModule] = useState<Module>("identity");
  const draft: TaskRecord = {
    id: "new", title: "", description: "", notes: "", label: "", areaId: areaId ?? null,
    projectId: projectId ?? null, goalId: goalId ?? null, topicId: topicId ?? null, parentId: parentId ?? null, status: "TODO", priority: "MEDIUM",
    importance: null, priorityMode: "MANUAL", essential: null, sortOrder: 0, dueOn: null, dueAt: null,
    scheduledOn: null, startsAt: null, endsAt: null, estimatedMinutes: null, actualMinutes: null,
    autoCompleteChildren: false, version: 1, createdAt: "", updatedAt: "", completedAt: null,
    deletedAt: null, overdue: false, tags: [], childCount: 0, completedChildren: 0, otherAreaIds: [],
    links: [], resources: [], children: [], checklist: [], blocking: [], dependents: [], attachments: [], history: [], dependenciesToken: "",
  };
  return <main className="mission-page"><ReturnLink fallback="#/tasks" fallbackLabel="Task Matrix" /><TaskEditor task={draft} module={module} onModule={setModule} /></main>;
}

function TaskEditor({ task, surface = "page", module, onModule, onFeedback, onReload, onAutoCompletionReady }: { task: TaskRecord; surface?: ArchitectSurface; module: Module; onModule: (value: Module) => void; onFeedback?: (value: string) => void; onReload?: (fresh: TaskRecord) => void; onAutoCompletionReady?: (version: number) => void }) {
  const projected = surface === "projection";
  // Leaving actions (delete) ask only about this editor's drafts, never about another mission open beside it.
  const editorScope = (): ParentNode => formElement.current?.closest("[data-mission-scope]") ?? document;
  const [busy, setBusy] = useState(false);
  const [completionReasonRequired, setCompletionReasonRequired] = useState(false);
  // Sprint 05.7 · stato scelto nel modulo: serve a chiedere cosa fare delle sessioni future annullando o riaprendo la missione.
  const [selectedStatus, setSelectedStatus] = useState<TaskRecord["status"]>(task.status);
  const reasonField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (completionReasonRequired && module === "priority" && !busy) reasonField.current?.focus();
  }, [completionReasonRequired, module, busy]);
  const [conflict, setConflict] = useState<Conflict>();
  // Set only when the user explicitly chose to overwrite a newer stored version.
  const acceptedVersion = useRef<number>(undefined);
  const formElement = useRef<HTMLFormElement | null>(null);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [deleteChoice, setDeleteChoice] = useState(false);
  const [selectedArea, setSelectedArea] = useState(task.areaId ?? "");
  const [replaceDeadline, setReplaceDeadline] = useState(false);
  const [replaceInterval, setReplaceInterval] = useState(false);
  const [savingTime, setSavingTime] = useState(false);
  const recurrenceConfig = useRef<HTMLDivElement>(null);
  const recurrenceDirty = useHasDraftsIn(recurrenceConfig);
  const hasInterval = Boolean(task.startsAt || task.endsAt);
  const branch = usePagedMissions<{ id: string }>(deleteChoice ? `/tasks/${task.id}/tree` : null);
  const context = useMissionData<WorldDetail>(selectedArea ? `/worlds/${selectedArea}` : null);
  const parentCandidates = usePagedMissions<TaskSummary>(`/tasks${selectedArea ? `?areaId=${encodeURIComponent(selectedArea)}` : ""}`);
  const moveBranch = usePagedMissions<{ id: string }>(module === "relations" && task.id !== "new" ? `/tasks/${task.id}/tree` : null);
  const availableResources = context.data?.resources ?? [];
  const availableIds = new Set(availableResources.map(({ id }) => id));
  const resources = [...availableResources, ...task.resources.filter(({ id }) => !availableIds.has(id))];
  const resourcesReady = Boolean(context.data) || !selectedArea;
  const ownBranch = new Set((moveBranch.data ?? []).map((item) => item.id));

  async function run(action: () => Promise<unknown>, success: string | (() => string)) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); setDirty(false); const text = typeof success === "function" ? success() : success; setMessage(text); onFeedback?.(text); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); return false; }
    finally { setBusy(false); }
  }

  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const optional = (name: string) => text(name) || null;
    const number = (name: string) => text(name) ? Number(text(name)) : null;
    if (!text("title")) { setError("Inserisci un titolo nel modulo Identità."); onModule("identity"); return false; }
    const dueOn = optional("dueOn");
    const scheduledOn = optional("scheduledOn");
    const input: TaskInput = {
      ...(task.id === "new" ? {} : { version: acceptedVersion.current ?? task.version }),
      title: text("title"), label: text("label"), description: text("description"), notes: text("notes"),
      areaId: optional("areaId"), priority: text("priority") as TaskRecord["priority"],
      otherAreaIds: data.getAll("otherAreaIds").map(String),
      priorityMode: text("priorityMode") as TaskRecord["priorityMode"],
      status: text("status") as TaskRecord["status"],
      tags: text("tags").split(",").map((tag) => tag.trim()).filter(Boolean),
      links: text("links").split("\n").map((link) => link.trim()).filter(Boolean),
      ...(completionReasonRequired && text("status") === "COMPLETED" && text("overrideReason") ? { overrideReason: text("overrideReason") } : {}),
      ...(task.id !== "new" && task.status !== "CANCELLED" && text("status") === "CANCELLED" && text("sessionChoice") === "future" ? { cancelFutureSessions: true } : {}),
      ...(task.id !== "new" && task.status === "CANCELLED" && text("status") !== "CANCELLED" && data.get("restoreSessions") === "true" ? { restoreSessions: true } : {}),
      ...((replaceDeadline || (!task.dueAt && dueOn !== task.dueOn)) ? { dueOn, dueAt: null } : {}),
      ...((task.id==="new" && (replaceInterval || (!hasInterval && scheduledOn !== task.scheduledOn))) ? { scheduledOn, startsAt: null, endsAt: null } : {}),
      autoCompleteChildren: data.get("autoCompleteChildren") === "true",
      estimatedMinutes: number("estimatedMinutes"),
    };
    // Relations are sent only when the user changed them: a value missing from
    // the options loaded for the area must never be cleared by a save.
    const currentRelations: RelationValues = { parentId: task.parentId, projectId: task.projectId, goalId: task.goalId, topicId: task.topicId };
    const relationChanges = changedRelations(currentRelations, {
      projectId: context.data ? optional("projectId") : undefined,
      goalId: context.data ? optional("goalId") : undefined,
      topicId: context.data ? optional("topicId") : undefined,
      parentId: parentCandidates.data ? optional("parentId") : undefined,
    });
    Object.assign(input, task.id === "new" ? { ...currentRelations, ...relationChanges } : relationChanges);
    const resourceIds = changedResourceIds(task.resources.map((resource) => resource.id),
      resourcesReady ? resources.map((resource) => resource.id) : undefined,
      data.getAll("resourceIds").map(String));
    if (resourceIds) input.resourceIds = resourceIds;
    if (acceptedVersion.current !== undefined) keepUserChanges(input, task);
    if (task.id === "new") return run(async () => {
      const created = await mutateMission<{ id: string }>("/tasks", "POST", input);
      if (!leaving) window.location.assign(`#/task/${created.id}`);
    }, "Missione creata.");
    let savedMessage = "Task salvato.";
    return run(async () => {
      try {
        const saved = await mutateMission<TaskUpdateResult>(`/tasks/${task.id}`, "PATCH", input);
        if (saved?.autoCompletionReady) onAutoCompletionReady?.(saved.version);
        const changes = saved?.sessionChanges;
        if (changes) savedMessage = (changes.cancelled.length || changes.recurringUntouched
          ? `Missione annullata. Sessioni future annullate: ${changes.cancelled.length}${changes.recurringUntouched ? `; sessioni di ricorrenze lasciate invariate: ${changes.recurringUntouched}` : ""}.`
          : `Missione riaperta. Sessioni ripristinate: ${changes.restored.length}${changes.skipped.length ? `; non ripristinate (già passate o in conflitto): ${changes.skipped.length}` : ""}.`);
      }
      catch (reason) {
        if (reason instanceof RequestError && reason.status === 409 && reason.details.code === "OPEN_DEPENDENCIES") {
          setCompletionReasonRequired(true);
          onModule("priority");
          throw reason;
        }
        // Other 409 responses may indicate a concurrent edit or a business rule.
        if (!(reason instanceof RequestError) || reason.status !== 409) throw reason;
        const latest = await missionRequest<TaskRecord>(`/tasks/${task.id}`).catch(() => undefined);
        if (!latest || latest.version === (acceptedVersion.current ?? task.version)) throw reason;
        setConflict({ latest, fields: changedFields(task, latest, conflictFields) });
        throw new Error("Salvataggio rifiutato: la missione è stata modificata altrove. Le tue modifiche sono ancora nel modulo, non salvate.", { cause: reason });
      }
      setConflict(undefined);
    }, () => savedMessage);
  });
  // Stable: a new ref callback on each render would detach the form and drop its draft.
  const attachDraft = draft.ref;
  const attachForm = useCallback((element: HTMLFormElement | null) => { attachDraft(element); formElement.current = element; }, [attachDraft]);
  function overwrite(latest: TaskRecord) {
    acceptedVersion.current = latest.version;
    setConflict(undefined);
    void saveDraft(formElement.current);
  }
  function reload(latest: TaskRecord) {
    discardDraft(formElement.current);
    setConflict(undefined);
    onReload?.(latest);
    announceMissionChange();
  }
  const panels = useRef<HTMLDivElement>(null);
  const structure = useRef<HTMLDivElement>(null);
  function selectModule(value: Module) {
    const panel = module === "structure" ? structure.current ?? panels.current : panels.current;
    if (value !== module && panel) void leaveEditor(() => onModule(value), panel);
  }

  async function saveTime() {
    setSavingTime(true);
    try {
      const ruleForm = recurrenceConfig.current?.querySelector<HTMLFormElement>("form.task-recurrence__rule") ?? null;
      if (await saveDraftIfDirty(ruleForm) && dirty) await saveDraft(formElement.current);
    } finally { setSavingTime(false); }
  }
  const timeAction = <div className="architect-time-action">
    <button type="button" disabled={busy || savingTime || (!dirty && !recurrenceDirty) || !!task.deletedAt}
      onClick={() => void saveTime()}>{busy || savingTime ? "Salvataggio…" : "Salva modifiche"}</button>
    {(dirty || recurrenceDirty) && <span role="status">Modifiche non salvate</span>}
  </div>;

  return <>
    <div className="architect-head"><span className="architect-head__ring" aria-hidden="true" /><div><p>MISSION ARCHITECT · {task.parentId ? "SOTTOMISSIONE" : "MISSIONE"}</p>{!projected && <h1 id="page-title" tabIndex={-1}>{task.id === "new" ? "Nuova missione" : task.title}</h1>}{task.label && <p className="architect-head__label" aria-label={`Etichetta: ${task.label}`}>{task.label}</p>}<p>{statuses[task.status]} · {priorities[task.priority]} · {task.areaId ? sectors.find((entry) => entry.id === task.areaId)?.title : "Inbox"}</p></div></div>
    <nav className="architect-nav" aria-label="Moduli della missione"><button type="button" aria-current={module === "overview" ? "page" : undefined} onClick={() => selectModule("overview")}>Panoramica</button>{modules.map(([id, title]) => <button key={id} type="button" aria-current={module === id ? "page" : undefined} onClick={() => selectModule(id)}>{title}</button>)}</nav>
    {module === "overview" && <section className="architect-overview" aria-label="Panoramica missione"><p>{task.description || "Nessuna descrizione. Configura solo ciò che serve."}</p><dl><div><dt>Priorità</dt><dd>{priorities[task.priority]}</dd></div><div><dt>Scadenza</dt><dd>{describeDeadline(task)}</dd></div><div><dt>Figli</dt><dd>{task.completedChildren}/{task.childCount}{task.autoCompleteChildren ? " · completamento automatico" : ""}</dd></div><div><dt>Pianificazione</dt><dd>{describeSchedule(task)}</dd></div><div><dt>Durata stimata</dt><dd>{formatMinutes(task.estimatedMinutes)}</dd></div><div><dt>Prerequisiti</dt><dd>{task.blocking.length ? `${task.blocking.filter((item) => item.status === "COMPLETED" && !item.deletedAt).length}/${task.blocking.length} completati` : "Nessuno"}</dd></div></dl><button type="button" onClick={() => selectModule("identity")}>Configura missione →</button></section>}
    {task.deletedAt && <p role="status">Questo task è nel cestino.</p>}
    {error && <p role="alert">{error}</p>}
    {conflict && <ConflictPanel title="La missione è cambiata mentre la modificavi" fields={conflict.fields} busy={busy}
      onOverwrite={() => overwrite(conflict.latest)} onDiscard={() => reload(conflict.latest)} onContinue={() => setConflict(undefined)}
      note="Salvando sopra la nuova versione vengono inviati solo i campi che hai modificato tu: dove avete cambiato lo stesso campo vale il tuo valore, gli altri cambiamenti fatti altrove restano." />}
    {message && <p role="status">{message}</p>}
    {module === "structure" && (task.id !== "new" ? <div ref={structure}><MissionTree rootId={task.id} areaId={task.areaId} compact />
      <details className="architect-checklist"><summary>Checklist{task.checklist.length ? ` · ${task.checklist.filter((item) => item.completedAt).length}/${task.checklist.length}` : ""}</summary><TaskStructure task={task} /></details></div> : <p>Salva prima la missione per aggiungere figli e checklist.</p>)}
    <form className="architect-form" {...draft} onSubmit={(event) => {
      if (module === "time") { event.preventDefault(); void saveTime(); }
      else draft.onSubmit(event);
    }} ref={attachForm} onChange={() => { draft.onChange(); setDirty(true); }} hidden={module === "overview"} noValidate>
      <fieldset className="architect-essential" hidden={module !== "identity"} disabled={busy || !!task.deletedAt}>
        <legend>Identità</legend>
        <label>Titolo<input name="title" defaultValue={task.title} maxLength={200} required /></label>
        <label>Descrizione<textarea name="description" defaultValue={task.description} rows={3} /></label>
        <label>Area principale<select name="areaId" defaultValue={task.areaId ?? ""} onChange={(event) => setSelectedArea(event.target.value)}>
          <option value="">Nessuna area · Inbox</option>
          {sectors.map((sector) => <option value={sector.id} key={sector.id}>{sector.title}</option>)}
        </select></label>
        <details className="architect-disclosure">
          <summary>Etichetta e tag</summary>
          <div className="architect-field-grid">
            <label>Etichetta facoltativa<input name="label" defaultValue={task.label} maxLength={64} /></label>
            <label>Tag separati da virgola<input name="tags" defaultValue={task.tags.join(", ")} /></label>
          </div>
        </details>
      </fieldset>
      <fieldset className="architect-essential" hidden={module !== "relations"} disabled={busy || !!task.deletedAt}>
        <legend>Relazioni</legend>
        <div className="architect-field-grid">
        <label>Progetto<select key={`project-${selectedArea}-${!!context.data}`} name="projectId" defaultValue={task.projectId ?? ""}><option value="">Nessuno</option>{needsCurrentOption(task.projectId, context.data?.projects.map((item) => item.id)) && <option value={task.projectId!}>Progetto attuale (fuori da quest'area)</option>}{context.data?.projects.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Obiettivo<select key={`goal-${selectedArea}-${!!context.data}`} name="goalId" defaultValue={task.goalId ?? ""}><option value="">Nessuno</option>{needsCurrentOption(task.goalId, context.data?.goals.map((item) => item.id)) && <option value={task.goalId!}>Obiettivo attuale (fuori da quest'area)</option>}{context.data?.goals.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        </div>
        <details className="architect-disclosure">
          <summary>Argomento, genitore e altre aree</summary>
          <div className="architect-field-grid">
        <label>Argomento<select key={`topic-${selectedArea}-${!!context.data}`} name="topicId" defaultValue={task.topicId ?? ""}><option value="">Nessuno</option>{needsCurrentOption(task.topicId, context.data?.topics.map((item) => item.id)) && <option value={task.topicId!}>Argomento attuale (fuori da quest'area)</option>}{context.data?.topics.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Missione genitore<select key={`parent-${selectedArea}-${!!parentCandidates.data}`} name="parentId" defaultValue={task.parentId ?? ""}><option value="">Nessuna · task principale</option>{needsCurrentOption(task.parentId, parentCandidates.data?.map((item) => item.id)) && <option value={task.parentId!}>Genitore attuale (fuori da quest'area)</option>}{parentCandidates.data?.filter((item) => !ownBranch.has(item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          </div>
        <fieldset className="architect-area-checks"><legend>Altre aree collegate</legend>{sectors.map((sector) => <label key={sector.id}><input type="checkbox" name="otherAreaIds" value={sector.id} defaultChecked={task.otherAreaIds.includes(sector.id)} />{sector.title}</label>)}</fieldset>
        </details>
        {context.error && <p role="alert">Contesto area: {context.error}</p>}
      </fieldset>
      <fieldset className="architect-status" hidden={module !== "priority"} disabled={busy || !!task.deletedAt} aria-label="Priorità e stato">
        <fieldset className="architect-priority"><legend>Priorità</legend>
          {Object.entries(priorities).map(([key, title]) => <label key={key} data-level={key}>
            <input type="radio" name="priority" value={key} defaultChecked={task.priority === key} /><span>{title}</span>
          </label>)}
        </fieldset>
        <div className="architect-status__settings">
          <label>Modalità priorità<select name="priorityMode" defaultValue={task.priorityMode}>
            <option value="MANUAL">Manuale</option><option value="ASSISTED">Mista</option>
          </select></label>
          <label>Stato<select name="status" defaultValue={task.status} onChange={(event) => {
            setSelectedStatus(event.target.value as TaskRecord["status"]);
            if (event.target.value !== "COMPLETED" && completionReasonRequired) {
              setCompletionReasonRequired(false);
              setError("");
            }
          }}>{Object.entries(statuses).map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
        </div>
        {task.id !== "new" && task.status !== "CANCELLED" && selectedStatus === "CANCELLED" && <fieldset className="architect-cancel-choice">
          <legend>Sessioni pianificate</legend>
          <label><input type="radio" name="sessionChoice" value="mission" defaultChecked /> Annulla solo la missione</label>
          <label><input type="radio" name="sessionChoice" value="future" /> Annulla anche le sessioni future non completate</label>
          <small>Le sessioni passate e completate restano nello storico. Nulla viene eliminato e le serie ricorrenti non vengono modificate.</small>
        </fieldset>}
        {task.id !== "new" && task.status === "CANCELLED" && selectedStatus !== "CANCELLED" && <label>
          <input type="checkbox" name="restoreSessions" value="true" /> Ripristina le sessioni annullate insieme alla missione (solo se ancora future e senza conflitti)
        </label>}
        {completionReasonRequired && <label>Motivazione del completamento
          <input ref={reasonField} name="overrideReason" maxLength={500} required />
        </label>}
      </fieldset>
      <fieldset className="architect-time-summary" aria-label="Tempo" hidden={module !== "time"} disabled={busy || !!task.deletedAt}>
        {task.dueAt && !replaceDeadline ? <div className="architect-time-saved">
          <span>Scadenza con orario · {describeDeadline(task)}</span>
          <button type="button" onClick={() => { setReplaceDeadline(true); draft.onChange(); setDirty(true); }}>Sostituisci scadenza</button>
        </div> : <label>Scadenza facoltativa<input type="date" name="dueOn" defaultValue={task.dueOn ?? ""} />
          {replaceDeadline && <small>L’orario salvato sarà rimosso. Lascia vuoto per togliere la scadenza.</small>}
        </label>}
        {task.id!=="new"?<div className="architect-time-saved"><span>Pianificazione · {describeSchedule(task)}</span></div>:hasInterval && !replaceInterval ? <div className="architect-time-saved">
          <span>Intervallo salvato · {describeSchedule(task)}</span>
          <button type="button" onClick={() => { setReplaceInterval(true); draft.onChange(); setDirty(true); }}>Sostituisci intervallo</button>
        </div> : <label>Giorno pianificato<input type="date" name="scheduledOn" defaultValue={task.scheduledOn ?? ""} />
          {replaceInterval && <small>L’intervallo salvato sarà rimosso. Lascia vuoto per togliere la pianificazione.</small>}
        </label>}
        <label>Durata stimata, minuti<input type="number" min="0" max="525600" step="1" name="estimatedMinutes" defaultValue={task.estimatedMinutes ?? ""} /></label>
      </fieldset>
      <fieldset hidden={module !== "structure"} disabled={busy || !!task.deletedAt} className="architect-structure">
        <details className="architect-disclosure">
          <summary>Completamento automatico{task.autoCompleteChildren ? " · attivo" : ""}</summary>
          <label className="architect-switch"><input type="checkbox" name="autoCompleteChildren" value="true" defaultChecked={task.autoCompleteChildren} />
            <span>Completa la missione quando tutti i sottotask sono chiusi</span></label>
          <small>Serve almeno un sottotask completato. Quelli annullati non contano. Serie ricorrenti e missioni con prerequisiti aperti restano escluse.</small>
        </details>
      </fieldset>
      <fieldset className="architect-essential" hidden={module !== "materials"} disabled={busy || !!task.deletedAt}>
        <legend>Note e riferimenti</legend>
        <label>Note<textarea name="notes" defaultValue={task.notes} rows={3} placeholder="Aggiungi una nota" /></label>
        <details className="architect-disclosure">
          <summary>Link e risorse{task.links.length + task.resources.length > 0 ? ` · ${task.links.length + task.resources.length}` : ""}</summary>
          <label>Link, uno per riga<textarea name="links" defaultValue={task.links.join("\n")} rows={2} placeholder="https://…" /></label>
          <fieldset className="architect-area-checks"><legend>Risorse collegate</legend>
            {!resourcesReady && <small>{context.error ?? "Caricamento delle risorse…"}</small>}
            {resourcesReady && resources.length === 0 && <small>Nessuna risorsa disponibile in quest’area.</small>}
            {resourcesReady && resources.map((resource) => <label key={resource.id}>
              <input type="checkbox" name="resourceIds" value={resource.id} defaultChecked={task.resources.some((item) => item.id === resource.id)} />
              <span>{resource.title}{!availableIds.has(resource.id) && " (fuori da quest’area)"}</span>
            </label>)}
          </fieldset>
        </details>
      </fieldset>
      {module !== "time" && <button type="submit" disabled={busy || !dirty || !!task.deletedAt}>{busy ? "Salvataggio…" : "Salva modifiche"}</button>}
      {module !== "time" && dirty && <span role="status"> Modifiche non salvate</span>}
    </form>
    <div ref={panels}>
    {module === "time" && task.id !== "new" && <MissionSchedules taskId={task.id} taskTitle={task.title} disabled={!!task.deletedAt} />}
    {module === "time" && (task.id !== "new" && !task.deletedAt
      ? <TaskRecurrence taskId={task.id} configRef={recurrenceConfig} actions={timeAction} />
      : timeAction)}

    {module === "materials" && task.id !== "new" && <TaskMaterials task={task} />}
    {module === "relations" && (task.id !== "new" ? <TaskDependencies task={task} /> : <p>Salva prima la missione per collegare prerequisiti.</p>)}
    {module === "overview" && <details><summary>Storico</summary><ol>{task.history.map((item) => <li key={item.id}>{item.action} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("it-IT")}</time></li>)}</ol></details>}
    </div>
    {!projected && <p><ReturnLink fallback="#/tasks" fallbackLabel="Task Matrix" /></p>}
    {task.id !== "new" && !task.deletedAt && <button type="button" disabled={busy} onClick={() => {
      if (task.childCount) setDeleteChoice(true);
      else if (window.confirm(`Spostare «${task.title}» nel cestino?`)) void leaveEditor(() => void run(() => mutateMission(`/tasks/${task.id}`, "DELETE"), "Task nel cestino."), editorScope());
    }}>Sposta nel cestino</button>}
    {deleteChoice && <div className="architect-delete" role="group" aria-label="Conferma eliminazione della missione">
      <h2>Eliminare «{task.title}»?</h2>
      <p>{task.childCount} {task.childCount === 1 ? "figlio diretto" : "figli diretti"} · {branch.data ? `${branch.data.length - 1} ${branch.data.length === 2 ? "discendente" : "discendenti"}` : "… discendenti"}. Nessuna cancellazione permanente.</p>
      {branch.error && <p role="alert">{branch.error}</p>}
      <button type="button" disabled={busy || !branch.data} onClick={() => void leaveEditor(() => void run(() => mutateMission(`/tasks/${task.id}?scope=only`, "DELETE"), "Genitore nel cestino; figli resi indipendenti."), editorScope())}>Solo genitore, stacca i figli</button>
      <button type="button" disabled={busy || !branch.data} onClick={() => void leaveEditor(() => void run(() => mutateMission(`/tasks/${task.id}?scope=branch`, "DELETE"), "Intero ramo nel cestino."), editorScope())}>Intero ramo</button>
      <button type="button" onClick={() => setDeleteChoice(false)}>Annulla</button>
    </div>}
    {task.id !== "new" && task.deletedAt && <><button type="button" disabled={busy} onClick={() => void run(() => mutateMission(`/tasks/${task.id}/restore`, "POST"), "Task ripristinato.")}>Ripristina soltanto questo task</button><button type="button" disabled={busy} onClick={() => void run(() => mutateMission(`/tasks/${task.id}/restore?scope=branch`, "POST"), "Ramo ripristinato dove possibile.")}>Ripristina il ramo e i collegamenti originali</button></>}
  </>;
}

function TaskStructure({ task }: { task: TaskRecord }) {
  const [item, setItem] = useState("");
  const [error, setError] = useState("");
  // Sprint 03.4.3 · a checklist change carries the item version; a newer one opens the shared conflict panel.
  const [conflict, setConflict] = useState<{ entry: ChecklistItem; current: ChecklistItem | null; retry: (version: number) => Promise<unknown> }>();
  async function perform(action: () => Promise<unknown>) {
    setError("");
    try { await action(); return true; }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Operazione non riuscita."); return false; }
  }
  function guarded(entry: ChecklistItem, send: (version: number) => Promise<unknown>) {
    return perform(async () => {
      try { await send(entry.version); setConflict(undefined); }
      catch (reason) {
        if (!versionConflict(reason)) throw reason;
        setConflict({ entry, current: reason.details.current as ChecklistItem | null, retry: send });
      }
    });
  }
  const draft = useDraftForm(() => perform(async () => {
    await mutateMission(`/tasks/${task.id}/checklist`, "POST", { text: item });
    setItem("");
  }));
  return <>
    {error && <p role="alert">{error}</p>}
    {conflict && <ConflictPanel title={conflict.current ? "La voce della checklist è cambiata altrove" : "La voce della checklist è stata rimossa altrove"}
      fields={conflict.current ? changedFields(conflict.entry, conflict.current, { Testo: (entry) => entry.text, Completata: (entry) => !!entry.completedAt, "Convertita in sottotask": (entry) => !!entry.promotedTaskId }) : undefined}
      overwriteLabel="Applica comunque la mia modifica" discardLabel="Lascia stare e carica la versione attuale"
      onOverwrite={conflict.current && !conflict.current.promotedTaskId ? () => { const { current, retry } = conflict; void perform(async () => { await retry(current!.version); setConflict(undefined); }); } : undefined}
      onDiscard={() => { setConflict(undefined); announceMissionChange(); }} onContinue={() => setConflict(undefined)} />}
    <ul className="architect-checklist__items">{task.checklist.map((entry) => <li key={entry.id}>
      <label><input type="checkbox" checked={!!entry.completedAt} disabled={!!entry.promotedTaskId} onChange={(event) => {
        const completed = event.target.checked;
        void guarded(entry, (version) => mutateMission(`/tasks/${task.id}/checklist/${entry.id}`, "PATCH", { completed, version }));
      }} />{entry.text}</label>
      {!entry.promotedTaskId && !task.deletedAt && <details className="architect-disclosure">
        <summary aria-label={`Azioni per ${entry.text}`}>···</summary>
        <button type="button" onClick={() => void guarded(entry, (version) => mutateMission(`/tasks/${task.id}/checklist/${entry.id}/promote?version=${version}`, "POST"))}>Converti in sottotask</button>
      </details>}
    </li>)}</ul>
    {!task.deletedAt && <form className="architect-checklist__add" {...draft}>
      <label>Nuova voce<input value={item} onChange={(event) => setItem(event.target.value)} required /></label><button>Aggiungi</button>
    </form>}
  </>;
}

function TaskMaterials({ task }: { task: TaskRecord }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const upload = useDraftForm(async (form) => {
    const file = (new FormData(form).get("attachment") as File | null);
    if (!file || !file.size) return false;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/tasks/${task.id}/attachments`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => undefined) as { message?: string } | undefined;
        throw new Error(detail?.message ?? "Caricamento non riuscito.");
      }
      form.reset(); announceMissionChange(); setMessage("Allegato caricato."); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Caricamento non riuscito."); return false; }
    finally { setBusy(false); }
  });

  async function change(path: string, method: "POST" | "DELETE", success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await mutateMission(path, method); setMessage(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Operazione non riuscita."); }
    finally { setBusy(false); }
  }

  return <section className="architect-materials architect-documents" aria-label="Documenti della missione">
    <h2>Documenti</h2>
    <ul>{task.attachments.map((file) => <li key={file.id}>
      <span>{file.filename} · {Math.ceil(file.size / 1024)} KB</span>
      {!file.deletedAt ? <><a href={`/api/tasks/${task.id}/attachments/${file.id}`}>Scarica</a><button type="button" disabled={busy || !!task.deletedAt} onClick={() => void change(`/tasks/${task.id}/attachments/${file.id}`, "DELETE", "Allegato nel cestino.")}>Rimuovi</button></>
        : <button type="button" disabled={busy || !!task.deletedAt} onClick={() => void change(`/tasks/${task.id}/attachments/${file.id}/restore`, "POST", "Allegato ripristinato.")}>Ripristina</button>}
    </li>)}</ul>
    {!task.deletedAt && <details className="architect-disclosure">
      <summary>Aggiungi documento</summary>
      <form {...upload}><label>File PDF, PNG o JPEG<input type="file" name="attachment" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required /></label>
        <button disabled={busy}>Carica documento</button></form>
    </details>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}
