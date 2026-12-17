import { useState } from "react";
import type { TaskSummary, WorldGoal, WorldMilestone, WorldProject, WorldResource } from "@the-plan/contracts";
import { requestJarvis } from "../../../jarvis/jarvisBridge";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { mutateMission, useMissionData } from "../../../missions/missionClient";
import { FinanceView } from "./FinanceView";
import { area, base, href, missionHref } from "../config";
import { RecordEditor, RecordList, useRecords } from "./Records";

const states = { PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "Sospeso", COMPLETED: "Completato" } as const;

export function ProjectWorkshop() {
  const result = useMissionData<WorldProject[]>(`${area}/projects`);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState(false);
  const [order, setOrder] = useState("recent");
  const [limit, setLimit] = useState(24);
  const projects = (result.data ?? []).filter((row) => Boolean(row.archivedAt) === archived && (!status || row.status === status)
    && `${row.title} ${row.description ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => order === "name" ? a.title.localeCompare(b.title, "it") : b.updatedAt.localeCompare(a.updatedAt));
  return <>
    <header className="bc-heading"><div><h1 id="page-title" tabIndex={-1}>Project Workshop</h1>
      <p>Apri il dossier di un progetto per lavorare su roadmap, missioni, documentazione e costi.</p></div>
      <button type="button" disabled={creating} onClick={() => setCreating(true)}>Nuovo progetto</button>
    </header>
    {creating && <ProjectForm onCancel={() => setCreating(false)} onSave={(row) => { window.location.hash = href(`projects/${row.id}`); }} />}
    <nav className="bc-actions" aria-label="Strumenti del Workshop"><a href={href("projects/finance")}>Project Finance</a><a href="#/strategy?section=scenarios">Scenario Lab</a><a href="#/strategy?section=lab">Decision Lab</a></nav>
    <div className="bc-panel">
      <div className="bc-actions">
        <label>Cerca progetti<input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(24); }} /></label>
        <label>Stato<select value={status} onChange={(e) => { setStatus(e.target.value); setLimit(24); }}><option value="">Tutti</option>{Object.entries(states).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Ordina<select value={order} onChange={(e) => setOrder(e.target.value)}><option value="recent">Ultima modifica</option><option value="name">Nome</option></select></label>
        <label className="bc-check"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setLimit(24); }} />Archiviati</label>
      </div>
      {result.loading && <p role="status">Caricamento progetti…</p>}{result.error && <p role="alert">{result.error}</p>}
      {result.data && !projects.length && <p>Nessun progetto in questa vista.</p>}
      <ul className="bc-rows">{projects.slice(0, limit).map((row) => <li key={row.id}><a href={href(`projects/${row.id}`)}>{row.title}</a><span>{states[row.status]}</span></li>)}</ul>
      {projects.length > limit && <button type="button" onClick={() => setLimit(limit + 24)}>Mostra altri progetti</button>}
    </div>
  </>;
}

function ProjectForm({ row: current, onSave, onCancel }: { row?: WorldProject; onSave: (row: WorldProject) => void; onCancel: () => void }) {
  const [row] = useState(current);
  const [error, setError] = useState("");
  const goals = useMissionData<WorldGoal[]>(row ? `${area}/goals` : null);
  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "");
    const input = {
      title: value("title"), description: value("body") || null,
      ...(row && { expectedUpdatedAt: row.updatedAt, status: value("status"), startDate: value("start") || null, targetDate: value("end") || null,
        ...(goals.data && { goalIds: data.getAll("goals").map(String) }) }),
    };
    setError("");
    try {
      const result = await mutateMission<WorldProject>(`${area}/projects${row ? `/${row.id}` : ""}`, row ? "PATCH" : "POST", input);
      if (!leaving) onSave(result);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); return false; }
  });
  return <form {...draft} className="bc-editor" aria-label={row ? "Modifica progetto" : "Nuovo progetto"}>
    <label>Nome del progetto<input name="title" defaultValue={row?.title} maxLength={160} required autoFocus /></label>
    <label>Descrizione<textarea name="body" defaultValue={row?.description ?? ""} maxLength={1000} rows={3} /></label>
    {row && <div className="bc-fields">
      <label>Stato<select name="status" defaultValue={row.status}>{Object.entries(states).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Inizio<input type="date" name="start" defaultValue={row.startDate ?? ""} /></label>
      <label>Termine indicativo<input type="date" name="end" defaultValue={row.targetDate ?? ""} /></label>
      {goals.data && <label>Obiettivi strategici<select multiple name="goals" defaultValue={row.goalIds}>
        {goals.data.filter((goal) => !goal.archivedAt || row.goalIds.includes(goal.id)).map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
      </select></label>}
    </div>}
    {error && <p role="alert">{error}</p>}
    <div className="bc-actions"><button>Salva</button><button type="button" onClick={() => void leaveEditor(onCancel)}>Annulla</button></div>
  </form>;
}

const tabs = [
  ["", "Riepilogo"], ["roadmap", "Roadmap"], ["missions", "Missioni"], ["docs", "Documentazione"],
  ["config", "Configurazione"], ["finance", "Economia"],
] as const;

export function ProjectDossier({ id, tab }: { id: string; tab: string }) {
  const result = useMissionData<WorldProject>(`${area}/projects/${id}`);
  const targets = useMissionData<WorldProject[]>(tab === "finance" ? `${area}/projects` : null);
  const profile = useRecords("project-profile", `projectId=${encodeURIComponent(id)}`).data?.items[0];
  const [mode, setMode] = useState<"edit" | "duplicate" | "">("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const project = result.data;
  if (result.loading) return <p role="status">Caricamento dossier…</p>;
  if (!project || result.error) return <p role="alert">{result.error ?? "Progetto non disponibile."}</p>;
  const path = `projects/${id}`;
  const hidden = new Set((profile?.details.hidden ?? "").split(",").map((label) => label.trim().toLowerCase()));
  const accent = profile?.details.accent;
  async function archive(row: WorldProject) {
    setBusy(true);
    setError("");
    try { await mutateMission(`${area}/projects/${id}`, "PATCH", { archived: !row.archivedAt, expectedUpdatedAt: row.updatedAt }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Aggiornamento non riuscito."); }
    finally { setBusy(false); }
  }
  return <div style={accent ? { borderInlineStart: `3px solid ${accent}`, paddingInlineStart: "1rem" } : undefined}>
    <a href={href("projects")}>Torna a Project Workshop</a>
    <header className="bc-heading"><div><h1 id="page-title" tabIndex={-1}>{project.title}</h1>
      <p>{[states[project.status], profile?.details.type, project.archivedAt ? "Archiviato" : ""].filter(Boolean).join(" · ")}</p></div>
      <div className="bc-actions">
        <button type="button" onClick={() => setMode("edit")} disabled={Boolean(mode)}>Modifica</button>
        <button type="button" onClick={() => void archive(project)} disabled={busy}>{project.archivedAt ? "Ripristina" : "Archivia"}</button>
        <button type="button" onClick={() => setMode("duplicate")} disabled={Boolean(mode)}>Duplica profilo</button>
      </div>
    </header>
    {mode === "edit" && <ProjectForm row={project} onCancel={() => setMode("")} onSave={() => setMode("")} />}
    {mode === "duplicate" && <DuplicateProject project={project} onCancel={() => setMode("")} />}
    {error && <p role="alert">{error}</p>}
    <nav className="bc-tabs" aria-label="Dossier progetto">{tabs.filter(([key, label]) => !key || key === "config" || !hidden.has(label.toLowerCase())).map(([key, label]) => (
      <a key={key} href={href(key ? `${path}/${key}` : path)} aria-current={tab === key ? "page" : undefined}>{label}</a>
    ))}</nav>
    {tab === "roadmap" ? <Roadmap project={project} />
      : tab === "missions" ? <ProjectMissions project={project} />
        : tab === "docs" ? <ProjectDocuments project={project} />
          : tab === "config" ? <Profile key={project.id} project={project} profile={profile} />
            : tab === "finance" ? <FinanceView scope="project" targets={targets.data ?? [project]} initialTargetId={project.id} onOpenScenario={openScenario} />
              : <section className="bc-panel"><h2>Project Dossier</h2>
                {project.description ? <p className="bc-prose">{project.description}</p> : <p>Aggiungi una descrizione o configura il profilo tecnico.</p>}
                <dl className="bc-metadata"><div><dt>Finalità</dt><dd>{profile?.details.purpose || "Da definire"}</dd></div>
                  <div><dt>Priorità</dt><dd>{profile?.details.priority || "Da definire"}</dd></div>
                  <div><dt>Termine indicativo</dt><dd>{project.targetDate || "Da definire"}</dd></div></dl>
                <div className="bc-actions"><a href={missionHref({ projectId: project.id })}>Nuova missione</a>
                  <button type="button" onClick={() => requestJarvis({ conversationId: null, strategic: null, draft: "Aiutami a organizzare la prossima fase di un progetto in THE BRIEFCASE. Chiedimi quale progetto vuoi analizzare." })}>Apri JARVIS</button>
                  {project.goalIds.map((id) => <a key={id} href={`#/strategy?entity=${id}`}>Obiettivo strategico</a>)}</div>
              </section>}
  </div>;
}

function DuplicateProject({ project, onCancel }: { project: WorldProject; onCancel: () => void }) {
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form, leaving) => {
    try {
      const result = await mutateMission<WorldProject>(`${base}/projects/${project.id}/duplicate`, "POST", { title: new FormData(form).get("title") });
      if (!leaving) window.location.hash = href(`projects/${result.id}`);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Duplicazione non riuscita."); return false; }
  });
  return <form {...draft} className="bc-editor"><p>Verranno copiati descrizione e profilo tecnico.</p>
    <label>Nome del nuovo progetto<input name="title" defaultValue={`${project.title.slice(0, 150)} (copia)`} maxLength={160} required /></label>
    {error && <p role="alert">{error}</p>}<div className="bc-actions"><button>Duplica</button><button type="button" onClick={() => void leaveEditor(onCancel)}>Annulla</button></div></form>;
}

function Profile({ project, profile }: { project: WorldProject; profile?: import("@the-plan/contracts/world-briefcase").BriefcaseRecord }) {
  const [editing, setEditing] = useState(false);
  return <section className="bc-panel"><h2>Configurazione tecnica</h2>
    {editing ? <RecordEditor kind="project-profile" initial={profile} fixed={{ projectId: project.id }} fixedTitle={project.title}
      onCancel={() => setEditing(false)} onSave={() => setEditing(false)} />
      : <><p>Impostazioni del dossier e riferimenti locali di sviluppo.</p>
        <dl className="bc-metadata">{[["repository", "Repository"], ["localPath", "Percorso locale"], ["url", "URL remoto"], ["stack", "Stack"], ["branch", "Branch"], ["release", "Release"], ["checkpoint", "Checkpoint"], ["environment", "Ambiente"]].filter(([key]) => profile?.details[key!]).map(([key, label]) =>
          <div key={key}><dt>{label}</dt><dd>{key === "url" ? <a href={profile?.details.url}>{profile?.details.url}</a> : profile?.details[key!]}</dd></div>)}</dl>
        <button type="button" onClick={() => setEditing(true)}>{profile ? "Modifica configurazione" : "Configura progetto"}</button></>}
  </section>;
}

function Roadmap({ project }: { project: WorldProject }) {
  const result = useMissionData<WorldMilestone[]>(`${area}/milestones`);
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form) => {
    const data = new FormData(form);
    try {
      await mutateMission(`${area}/milestones`, "POST", { title: data.get("title"), targetDate: data.get("date") || null, projectId: project.id });
      form.reset();
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Traguardo non salvato."); return false; }
  });
  async function toggle(milestone: WorldMilestone) {
    try { await mutateMission(`${area}/milestones/${milestone.id}`, "PATCH", { completed: !milestone.completed, expectedUpdatedAt: milestone.updatedAt }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Aggiornamento non riuscito."); }
  }
  return <>
    <section className="bc-panel"><h2>Traguardi</h2>
      <form {...draft} className="bc-actions"><label>Nuovo traguardo<input name="title" required maxLength={160} /></label><label>Data indicativa<input name="date" type="date" /></label><button>Aggiungi traguardo</button></form>
      {(error || result.error) && <p role="alert">{error || result.error}</p>}
      <ul className="bc-rows">{result.data?.filter((item) => item.projectId === project.id && !item.archivedAt).map((item) => (
        <li key={item.id}><strong>{item.title}</strong><span>{item.targetDate ?? "Senza data"} · {item.completed ? "Completato" : "Aperto"}</span>
          <div className="bc-actions"><button type="button" onClick={() => void toggle(item)}>{item.completed ? "Riapri traguardo" : "Completa traguardo"}</button>
            <a href={missionHref({ projectId: project.id })}>Pianifica una missione</a></div>
        </li>
      ))}</ul>
    </section>
    <RecordList kind="phase" path={`projects/${project.id}/phase`} fixed={{ projectId: project.id }} />
  </>;
}

function ProjectMissions({ project }: { project: WorldProject }) {
  const result = useMissionData<TaskSummary[]>(`/tasks?projectId=${encodeURIComponent(project.id)}&limit=100`);
  return <section className="bc-panel"><h2>Project Mission Control</h2><div className="bc-actions">
    <a href={missionHref({ projectId: project.id })}>Nuova missione</a><a href="#/tasks?area=lavoro">Task Matrix</a><a href="#/calendar">Temporal Command</a></div>
    {result.error && <p role="alert">{result.error}</p>}{result.data?.length === 0 && <p>Nessuna missione collegata.</p>}
    <ul className="bc-rows">{result.data?.map((row) => <li key={row.id}><a href={`#/task/${row.id}`}>{row.title}</a><a href={`#/calendar?task=${row.id}`}>Sessioni pianificate</a></li>)}</ul>
  </section>;
}

function ProjectDocuments({ project }: { project: WorldProject }) {
  const resources = useMissionData<WorldResource[]>(`${area}/resources`);
  return <>
    <RecordList kind="knowledge" path={`projects/${project.id}/document`} fixed={{ projectId: project.id }} />
    <section className="bc-panel"><h2>Risorse canoniche e decisioni</h2>
      <div className="bc-actions"><a href="#/settori/lavoro">Gestisci risorse nell’area Lavoro</a><a href="#/strategy?section=decision">Diario decisionale</a></div>
      {resources.error && <p role="alert">{resources.error}</p>}
      <ul className="bc-rows">{resources.data?.filter((row) => row.projectId === project.id && !row.archivedAt).map((row) => <li key={row.id}>
        {row.url ? <a href={row.url}>{row.title}</a> : <strong>{row.title}</strong>}{row.description && <span>{row.description}</span>}</li>)}</ul>
    </section>
  </>;
}

export function openScenario() {
  window.location.hash = "#/strategy?section=scenarios";
}

export function ConsolidatedProjectsFinance() {
  const projects = useMissionData<WorldProject[]>(`${area}/projects`);
  return <><h1 id="page-title" tabIndex={-1}>Project Finance</h1>
    {projects.error && <p role="alert">{projects.error}</p>}
    <FinanceView scope="project" targets={projects.data ?? []} onOpenScenario={openScenario} />
  </>;
}
