import { useState } from "react";
import type { TaskSummary } from "@the-plan/contracts";
import { useDraftForm } from "./draftGuard";
import { sectors } from "../cosmic/sectors";
import { mutateMission, usePagedMissions } from "./missionClient";
import { MissionTree } from "./MissionTree";
import "./tasks.css";

const views = [
  ["", "Tutti"], ["inbox", "Inbox"], ["today", "Oggi"], ["priorities", "Priorità"],
  ["overdue", "Scaduti"], ["planned", "Pianificati"], ["undated", "Senza data"], ["recurring", "Ricorrenti"], ["trash", "Cestino"],
] as const;

export function TaskMatrix({ route }: { route: string }) {
  const params = new URLSearchParams(route.split("?")[1] ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const trash = params.get("view") === "trash";
  const api = new URLSearchParams();
  for (const [source, target] of [["area", "areaId"], ["view", "view"], ["q", "q"]] as const) {
    const value = params.get(source);
    if (value && !(source === "view" && value === "trash")) api.set(target, value);
  }
  if (trash) api.set("trash", "true");
  api.set("order", "importanza");
  const { data: tasks, loading, error: loadError } = usePagedMissions<TaskSummary>(`/tasks?${api}`);

  const draft = useDraftForm(async (form) => {
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return false;
    setError(""); setNotice("");
    try {
      const task = await mutateMission<TaskSummary>("/tasks", "POST", { title, areaId: params.get("area") });
      form.reset();
      setNotice(`Creato: ${task.title}`);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Creazione non riuscita."); return false; }
  });

  function navigate(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    window.location.assign(`#/tasks${next.size ? "?" + next : ""}`);
  }

  return <main className="mission-page task-matrix">
    <header className="matrix-heading">
      <h1 id="page-title" tabIndex={-1}>Task Matrix</h1>
      {params.size > 0 && <a className="matrix-clear" href="#/tasks">Azzera filtri</a>}
    </header>
    <div className="mission-filters" aria-label="Ricerca e filtri">
      <form className="matrix-search" onSubmit={(event) => { event.preventDefault(); navigate({ q: query.trim() }); }}>
        <label>Cerca task<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Titolo o contenuto" /></label>
        <button>Cerca</button>
      </form>
      <label>Area<select value={params.get("area") ?? ""} onChange={(event) => navigate({ area: event.target.value })}>
        <option value="">Tutte le aree</option>{sectors.map((sector) => <option value={sector.id} key={sector.id}>{sector.title}</option>)}
      </select></label>
      <label>Vista<select value={params.get("view") ?? ""} onChange={(event) => navigate({ view: event.target.value })}>
        {views.map(([key, title]) => <option value={key} key={key}>{title}</option>)}
      </select></label>
    </div>
    {!trash && <form className="mission-quick" {...draft}>
      <label>Nuova attività<input name="title" maxLength={200} required placeholder="Titolo della missione" /></label><button>Crea</button>
      <a className="matrix-advanced" href={`#/mission/new${params.get("area") ? `?area=${encodeURIComponent(params.get("area")!)}` : ""}`}>Altre opzioni</a>
    </form>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    {loading && <p role="status">Caricamento…</p>}{loadError && <p role="alert">{loadError}</p>}
    {tasks && !tasks.length && <p>{trash ? "Il cestino è vuoto." : "Nessun task in questa vista."}</p>}
    {tasks && !trash && <MissionTree tasks={tasks} areaId={params.get("area")} compact viewKey={route} />}
    {tasks && trash && <ul className="mission-list">{tasks.map((task) => <li key={task.id}>
      <a href={`#/task/${task.id}`}>{task.title}</a>
      <span>Eliminato {task.deletedAt ? new Date(task.deletedAt).toLocaleString("it-IT") : ""} · {sectors.find((sector) => sector.id === task.areaId)?.title ?? "Inbox"}</span>
      <button type="button" onClick={() => void mutateMission(`/tasks/${task.id}/restore`, "POST").catch((reason) => setError(reason instanceof Error ? reason.message : "Ripristino non riuscito."))}>Ripristina</button>
    </li>)}</ul>}
  </main>;
}
