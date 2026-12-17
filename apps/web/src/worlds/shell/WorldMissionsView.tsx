import { useMemo, useState } from "react";
import type { TaskPriority, TaskStatus, TaskSummary, WorldProject } from "@the-plan/contracts";
import type { Sector } from "../../cosmic/sectors";
import { sectorHref } from "../../cosmic/sectors";
import { mutateMission, useMissionData, usePagedMissions } from "../../missions/missionClient";
import { projectionHref } from "../../missions/navigationContext";
import type { WorldManifest } from "../registry";
import "./world-missions.css";

const statusLabels: Record<TaskStatus, string> = {
  TODO: "Da fare",
  IN_PROGRESS: "In corso",
  WAITING: "In attesa",
  BLOCKED: "Bloccata",
  COMPLETED: "Completata",
  CANCELLED: "Annullata",
};

const priorityLabels: Record<TaskPriority, string> = {
  CRITICAL: "Critica",
  HIGH: "Alta",
  MEDIUM: "Normale",
  LOW: "Bassa",
};

function fold(value: string) {
  return value.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function isTaskActive(status: TaskStatus) {
  return status !== "COMPLETED" && status !== "CANCELLED";
}

/**
 * `initialTitle` and `initialProjectId` prepare the quick field when a world sends the user here with a mission in mind
 * (THE CYPHER: from a figure, a text or a project). Nothing is created until the user confirms.
 */
export function WorldMissionsView({ world, sector, initialTitle = "", initialProjectId = null }: {
  world: WorldManifest; sector?: Sector; initialTitle?: string; initialProjectId?: string | null;
}) {
  const { data: tasks, loading, error: loadError } = usePagedMissions<TaskSummary>(
    `/tasks?areaId=${encodeURIComponent(world.areaId)}&order=importanza`,
  );
  const projects = useMissionData<WorldProject[]>(`/worlds/${encodeURIComponent(world.areaId)}/projects`);
  const projectTitles = useMemo(() => new Map((projects.data ?? []).map((project) => [project.id, project.title])), [projects.data]);
  const [title, setTitle] = useState(initialTitle);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [query, setQuery] = useState("");
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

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

  const visible = useMemo(() => {
    const phrase = fold(query.trim());
    return (tasks ?? []).filter((task) => {
      if (filter === "active" && !isTaskActive(task.status)) return false;
      if (filter === "completed" && task.status !== "COMPLETED") return false;
      if (phrase && !fold(`${task.title} ${task.description} ${task.notes}`).includes(phrase)) return false;
      return true;
    });
  }, [tasks, filter, query]);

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

  async function toggleCompletion(task: TaskSummary) {
    const nextStatus: TaskStatus = task.status === "COMPLETED" ? "TODO" : "COMPLETED";
    setTogglingId(task.id);
    setActionError("");
    setNotice("");
    try {
      await mutateMission(`/tasks/${task.id}`, "PATCH", {
        status: nextStatus,
        version: task.version,
      });
      setNotice(nextStatus === "COMPLETED" ? `Completata: «${task.title}».` : `Riaperta: «${task.title}».`);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Aggiornamento stato non riuscito.");
    } finally {
      setTogglingId(null);
    }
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
          <a className="world-missions__link" href={`#/mission/new?area=${encodeURIComponent(world.areaId)}`}>
            Nuova con dettagli
          </a>
          {sector && (
            <a className="world-missions__link world-missions__link--muted" href={sectorHref(sector)}>
              Progetti e area ↗
            </a>
          )}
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

      {!loading && visible.length === 0 ? (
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
          {visible.map((task) => {
            const done = task.status === "COMPLETED";
            return (
              <li key={task.id} className={`world-missions__item ${done ? "world-missions__item--done" : ""}`}>
                <button
                  type="button"
                  className={`world-missions__check ${done ? "world-missions__check--done" : ""}`}
                  disabled={togglingId === task.id}
                  aria-label={done ? `Riapri ${task.title}` : `Completa ${task.title}`}
                  aria-pressed={done}
                  onClick={() => void toggleCompletion(task)}
                >
                  {done ? "✓" : ""}
                </button>

                <div className="world-missions__content">
                  <a className="world-missions__title" href={`#/task/${task.id}`}>
                    {task.title}
                  </a>
                  <div className="world-missions__meta">
                    <span className={`world-missions__badge world-missions__badge--${task.status.toLowerCase()}`}>
                      {statusLabels[task.status]}
                    </span>
                    <span className={`world-missions__badge world-missions__badge--p-${task.priority.toLowerCase()}`}>
                      Priorità {priorityLabels[task.priority]}
                    </span>
                    {task.dueOn && (
                      <span className={`world-missions__badge ${task.overdue ? "world-missions__badge--overdue" : ""}`}>
                        Scadenza {task.dueOn}
                      </span>
                    )}
                    {task.projectId && projectTitles.has(task.projectId) && (
                      <span className="world-missions__badge">{projectTitles.get(task.projectId)}</span>
                    )}
                    {task.childCount > 0 && (
                      <span className="world-missions__badge">
                        {task.completedChildren}/{task.childCount} sotto-missioni
                      </span>
                    )}
                  </div>
                </div>

                <div className="world-missions__row-actions">
                  <a
                    className="world-missions__open-detail"
                    href={`#/task/${task.id}`}
                    aria-label={`Apri dettagli di ${task.title}`}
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
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
