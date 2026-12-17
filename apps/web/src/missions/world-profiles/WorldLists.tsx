import { useState } from "react";
import { useDraftForm } from "../draftGuard";
import { principles } from "../../cosmic/principles";
import type { WorldDetail } from "@the-plan/contracts";
import type { WorldCollection, WorldItem } from "./WorldEditor";
import { notifyWorldDataChanged, worldRequest } from "./worldData";
import { ProjectionLink } from "../ProjectionLink";
import type { MissionBranch } from "../MissionTree";

export interface WorldTask extends Omit<MissionBranch, "depth"> {
  projectId: string | null;
  goalId: string | null;
  topicId: string | null;
}

export type TaskContext = { projectId?: string; goalId?: string; topicId?: string };

export interface SelectedEditor {
  collection: WorldCollection;
  item?: WorldItem;
  kind?: string;
  defaultGoalId?: string;
  defaultProjectId?: string;
}

const taskStatuses: Readonly<Record<string, string>> = {
  TODO: "Da fare", IN_PROGRESS: "In corso", WAITING: "In attesa", BLOCKED: "Bloccato", COMPLETED: "Completato", CANCELLED: "Annullato",
};

const priorities: Readonly<Record<string, string>> = {
  CRITICAL: "Critica", HIGH: "Alta", MEDIUM: "Media", LOW: "Bassa",
};

const worldStatuses: Readonly<Record<string, string>> = {
  PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "Sospeso", COMPLETED: "Completato",
};

const dateFormatter = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" });
const timeFormatter = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Rome" });

function printDate(value: string) {
  return dateFormatter.format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));
}

export function TaskQuickForm({ areaId, context, onCreated }: {
  areaId: string;
  context?: TaskContext;
  onCreated?: (task: WorldTask) => void | Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const draft = useDraftForm(async (form) => {
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return false;
    setSaving(true);
    setError("");
    try {
      const task = await worldRequest<WorldTask>("/api/tasks", "POST", { title, areaId, ...context });
      notifyWorldDataChanged();
      form.reset();
      try {
        await onCreated?.(task);
      } catch {
        setError("Task creato. Il collegamento può essere aggiunto dalla modifica del contenuto.");
      }
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Creazione non riuscita.");
      return false;
    } finally {
      setSaving(false);
    }
  });

  return (
    <form className="world-quick" {...draft}>
      <label>Titolo del task<input required name="title" maxLength={180} placeholder="Che cosa vuoi fare?" /></label>
      <button className="world-action" type="submit" disabled={saving}>{saving ? "Salvataggio…" : "Crea task"}</button>
      <a href={`#/mission/new?${new URLSearchParams({ area: areaId, ...(context?.projectId ? { project: context.projectId } : {}), ...(context?.goalId ? { goal: context.goalId } : {}), ...(context?.topicId ? { topic: context.topicId } : {}) })}`}>Creazione avanzata ↗</a>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function WorldTaskList({ tasks, empty = "Nessun task in questa vista.", allowComplete = true }: {
  tasks: readonly WorldTask[];
  empty?: string;
  allowComplete?: boolean;
}) {
  const [inFlight, setInFlight] = useState<string>();
  const [completed, setCompleted] = useState<string>();
  const [error, setError] = useState("");

  async function complete(task: WorldTask) {
    setInFlight(task.id);
    setError("");
    try {
      await worldRequest(`/api/tasks/${task.id}`, "PATCH", { status: "COMPLETED" });
      setCompleted(task.id);
      notifyWorldDataChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Il task resta nello stato precedente.");
    } finally {
      setInFlight(undefined);
    }
  }

  if (!tasks.length) return <p className="world-empty">{empty}</p>;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      <ul className="world-task-list">
        {tasks.map((task) => (
          <li key={task.id} data-completed={completed === task.id}>
            <div>
              <a href={`#/task/${task.id}`}>{task.title}</a> <ProjectionLink id={task.id} title={task.title} />
              <p>{taskStatuses[task.status] ?? task.status} · Priorità {priorities[task.priority] ?? task.priority}</p>
            </div>
            {allowComplete && task.status !== "CANCELLED" && task.status !== "COMPLETED" && completed !== task.id && (
              <button type="button" className="hud-button" disabled={!!inFlight} onClick={() => void complete(task)} aria-label={`Completa ${task.title}`}>
                {inFlight === task.id ? "Salvataggio…" : "Completa"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function matchingTasks(collection: WorldCollection, item: WorldItem, tasks: readonly WorldTask[]) {
  if (collection === "goals") return tasks.filter((task) => task.goalId === item.id);
  if (collection === "projects") return tasks.filter((task) => task.projectId === item.id);
  if (collection === "topics") return tasks.filter((task) => task.topicId === item.id);
  return item.taskIds ? tasks.filter((task) => item.taskIds?.includes(task.id)) : [];
}

function itemContext(collection: WorldCollection, item: WorldItem): TaskContext {
  if (collection === "goals") return { goalId: item.id };
  if (collection === "projects") return { projectId: item.id };
  if (collection === "topics") return { topicId: item.id };
  return {
    ...(item.projectId ? { projectId: item.projectId } : {}),
    ...(item.goalId ? { goalId: item.goalId } : {}),
    ...(item.topicId ? { topicId: item.topicId } : {}),
  };
}

function simpleUrl(value?: string | null) {
  if (!value) return;
  const url = URL.parse(value);
  if (url?.protocol === "https:" || url?.protocol === "http:") return url.href;
}

interface WorldItemsProps {
  areaId: string;
  collection: WorldCollection;
  items: readonly WorldItem[];
  tasks: readonly WorldTask[];
  world: WorldDetail;
  selectedId?: string;
  onEdit: (options: SelectedEditor) => void;
}

function worldTree(items: readonly WorldItem[]) {
  const byParent = new Map<string, WorldItem[]>();
  for (const item of items) {
    if (!item.parentId) continue;
    const siblings = byParent.get(item.parentId) ?? [];
    siblings.push(item);
    byParent.set(item.parentId, siblings);
  }
  const ids = new Set(items.map((item) => item.id));
  const visited = new Set<string>();
  const result: { item: WorldItem; level: number }[] = [];

  function walk(item: WorldItem, level: number) {
    if (visited.has(item.id)) return;
    visited.add(item.id);
    result.push({ item, level });
    for (const child of byParent.get(item.id) ?? []) walk(child, level + 1);
  }

  for (const item of items) if (!item.parentId || !ids.has(item.parentId)) walk(item, 0);
  for (const item of items) walk(item, 0);
  return result;
}

function PublicItemFields({ item, world }: { item: WorldItem; world: WorldDetail }) {
  const principle = principles.find((entry) => entry.id === item.principleKey);
  const parent = world.topics.find((entry) => entry.id === item.parentId);
  const topic = world.topics.find((entry) => entry.id === item.topicId);
  const project = world.projects.find((entry) => entry.id === item.projectId);
  const goalTitles = world.goals.filter((entry) => entry.id === item.goalId || item.goalIds?.includes(entry.id)).map((entry) => entry.title);
  const link = simpleUrl(item.url);
  const lines = [
    { label: "Data", value: item.date ? printDate(item.date) : undefined },
    { label: "Inizio", value: item.startDate ? printDate(item.startDate) : undefined },
    { label: "Data obiettivo", value: item.targetDate ? printDate(item.targetDate) : undefined },
    { label: "Durata programmata", value: item.durationMinutes != null ? `${item.durationMinutes} min` : undefined },
    { label: "Durata effettiva", value: item.actualMinutes != null ? `${item.actualMinutes} min` : undefined },
    { label: "Materia o tema", value: item.subject },
    { label: "Argomento superiore", value: parent?.title },
    { label: "Argomento", value: topic?.title },
    { label: "Progetto", value: project?.title },
    { label: "Obiettivi", value: goalTitles.join(", ") },
    { label: "Principio", value: principle ? `${principle.number}. ${principle.title}` : undefined },
    { label: "Tonalità", value: item.musicalKey },
    { label: "BPM", value: item.bpm },
    { label: "Genere", value: item.genre },
    { label: "DAW", value: item.daw },
    { label: "Orizzonte", value: ({ SHORT: "Breve termine", MEDIUM: "Medio termine", LONG: "Lungo termine" } as Record<string, string>)[item.horizon ?? ""] },
  ].filter(({ value }) => value !== null && value !== undefined && value !== "");
  const resources = world.resources.filter((resource) => !resource.archivedAt && [resource.recordId, resource.topicId, resource.projectId, resource.goalId].includes(item.id));

  return (
    <>
      {item.description && <p className="world-item__text">{item.description}</p>}
      {!!lines.length && <dl className="world-item__facts">{lines.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {item.progress != null && <label className="world-progress"><span>Avanzamento <b>{item.progress}%</b></span><progress max={100} value={item.progress} /></label>}
      {item.text && <p className="world-item__text world-item__reading">{item.text}</p>}
      {item.notes && <div className="world-item__notes"><h4>Note</h4><p className="world-item__text">{item.notes}</p></div>}
      {link && <a className="world-link" target="_blank" rel="noreferrer noopener" href={link}>Apri risorsa esterna ↗</a>}
      {!!resources.length && <p className="world-item__resources">Risorse: {resources.map((resource, index) => (
        <span key={resource.id}>{index > 0 ? ", " : ""}<a href={`#/settori/${world.area.id}?entity=resources&id=${resource.id}`}>{resource.title}</a></span>
      ))}</p>}
    </>
  );
}

export function WorldItems({ areaId, collection, items, tasks, world, selectedId, onEdit }: WorldItemsProps) {
  const [showArchived, setShowArchived] = useState(!!items.find((item) => item.id === selectedId && !!item.archivedAt));
  const [archiving, setArchiving] = useState<string>();
  const [error, setError] = useState("");
  const visible = items.filter((item) => showArchived || !item.archivedAt || item.id === selectedId);
  const entries = collection === "topics" ? worldTree(visible) : visible.map((item) => ({ item, level: 0 }));
  const milestones = world.milestones.filter((entry) => !entry.archivedAt);

  async function archive(item: WorldItem) {
    setArchiving(item.id);
    setError("");
    try {
      await worldRequest(`/api/worlds/${areaId}/${collection}/${item.id}`, "PATCH", { archived: !item.archivedAt });
      notifyWorldDataChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiornamento non riuscito.");
    } finally {
      setArchiving(undefined);
    }
  }

  async function linkTask(item: WorldItem, task: WorldTask) {
    await worldRequest(`/api/worlds/${areaId}/${collection}/${item.id}`, "PATCH", { taskIds: [...(item.taskIds ?? []), task.id] });
    notifyWorldDataChanged();
  }

  return (
    <>
      {!!items.some((item) => item.archivedAt) && <label className="world-archive-toggle">
        <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} /> Mostra archivio
      </label>}
      {error && <p role="alert">{error}</p>}
      {!entries.length && <p className="world-empty">Nessun elemento in questa sezione.</p>}
      <div className="world-item-list">
        {entries.map(({ item, level }) => {
          const itemTasks = matchingTasks(collection, item, tasks);
          const itemMilestones = milestones.filter((entry) => entry.goalId === item.id || entry.projectId === item.id);
          const allowTaskCreate = collection !== "milestones" && !item.archivedAt;
          return (
            <details className="world-item" key={item.id} open={item.id === selectedId ? true : undefined} data-archived={!!item.archivedAt} style={{ marginInlineStart: `${Math.min(level, 4) * 0.75}rem` }}>
              <summary>
                <span>{item.title}</span>
                <small>{item.archivedAt ? "Archiviato" : item.status ? worldStatuses[item.status] : item.completed !== undefined ? item.completed ? "Completato" : "Da completare" : ""}</small>
              </summary>
              <div className="world-item__body">
                <PublicItemFields item={item} world={world} />
                <div className="world-item__actions">
                  <button className="hud-button" type="button" onClick={() => onEdit({ collection, item, kind: item.kind })}>Modifica</button>
                  <button className="hud-button" type="button" disabled={!!archiving} onClick={() => void archive(item)}>
                    {archiving === item.id ? "Salvataggio…" : item.archivedAt ? "Ripristina" : "Archivia"}
                  </button>
                </div>
                {(collection === "goals" || collection === "projects") && (
                  <div className="world-item__related">
                    <h4>Traguardi</h4>
                    <ul>{itemMilestones.map((entry) => (
                      <li key={entry.id}>
                        <button className="hud-button" type="button" onClick={() => onEdit({ collection: "milestones", item: entry })}>
                          {entry.completed ? "✓ " : ""}{entry.title}{entry.targetDate ? ` · ${printDate(entry.targetDate)}` : ""}
                        </button>
                      </li>
                    ))}</ul>
                    {!item.archivedAt && (
                      <button
                        type="button"
                        className="hud-button"
                        onClick={() => onEdit({
                          collection: "milestones",
                          defaultProjectId: collection === "projects" ? item.id : undefined,
                          defaultGoalId: collection === "goals" ? item.id : undefined,
                        })}
                      >
                        Aggiungi traguardo
                      </button>
                    )}
                  </div>
                )}
                {collection !== "milestones" && (
                  <div className="world-item__related">
                    <h4>Task collegati</h4>
                    <WorldTaskList tasks={itemTasks} empty="Nessun task collegato." />
                    {allowTaskCreate && (
                      <details className="world-item__new-task">
                        <summary>Aggiungi un task</summary>
                        <TaskQuickForm
                          areaId={areaId}
                          context={itemContext(collection, item)}
                          onCreated={collection === "records" || collection === "resources" ? (task) => linkTask(item, task) : undefined}
                        />
                      </details>
                    )}
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}

const historyLabels = { CREATED: "Creato", UPDATED: "Modificato", ARCHIVED: "Archiviato", RESTORED: "Ripristinato" };

export function WorldHistoryList({ history, areaId }: { history: WorldDetail["history"]; areaId: string }) {
  if (!history.length) return <p className="world-empty">Le modifiche ai contenuti appariranno qui.</p>;
  return <ol className="world-history">{history.map((event) => (
    <li key={event.id}>
      <a href={`#/settori/${areaId}?entity=${event.entity}&id=${event.entityId}`}>{event.title}</a>
      <span>{historyLabels[event.action]} · <time dateTime={event.createdAt}>{timeFormatter.format(new Date(event.createdAt))}</time></span>
    </li>
  ))}</ol>;
}
