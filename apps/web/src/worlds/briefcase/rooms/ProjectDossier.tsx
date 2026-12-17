import { useState, type FormEvent } from "react";
import type { TaskPriority, TaskStatus, TaskSummary, WorldMilestone, WorldProject } from "@the-plan/contracts";
import type { BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import { mutateMission, useMissionData, usePagedMissions } from "../../../missions/missionClient";
import { area, base, dayLabel, forms, href, missionHref, newMissionHref, periodLabel, phaseStates, projectStates, recordTone } from "../config";
import type { ProjectTab } from "../routes";
import { FinanceView } from "./FinanceView";
import { ProjectForm } from "./ProjectForm";
import { RecordEditor } from "./RecordEditor";
import { message, useRecords } from "./records";
import { Badge, Drawer, Tabs } from "./ui";

const tabs: readonly [ProjectTab, string][] = [["", "Panoramica & Tappe"], ["missions", "Missioni del Progetto"], ["finance", "Finanze del Progetto"]];

export function ProjectDossier({ id, tab }: { id: string; tab: ProjectTab }) {
  const result = useMissionData<WorldProject>(`${area}/projects/${id}`);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const project = result.data;
  const back = <a className="bc-back" href={href("projects")}>← Tutti i progetti</a>;
  if (!project) return <>{back}{result.error ? <p role="alert">{result.error}</p> : <p className="bc-note" role="status">Apertura del dossier…</p>}</>;

  async function archive(row: WorldProject) {
    setBusy(true);
    setError("");
    try { await mutateMission(`${area}/projects/${id}`, "PATCH", { archived: !row.archivedAt, expectedUpdatedAt: row.updatedAt }); }
    catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }

  const period = periodLabel(project.startDate, project.targetDate);
  return <>
    <header className="bc-dossier">
      {back}
      <div className="bc-heading"><h1 id="page-title" tabIndex={-1}>{project.title}</h1>
        <div className="bc-actions">
          <button type="button" className="bc-btn" onClick={() => setEditing(true)}>Modifica</button>
          <button type="button" className="bc-btn bc-btn--quiet" disabled={busy} onClick={() => void archive(project)}>{project.archivedAt ? "Ripristina" : "Archivia"}</button>
        </div></div>
      <p className="bc-meta"><Badge tone={projectStates[project.status].tone}>{projectStates[project.status].label}</Badge>
        {project.archivedAt && <Badge tone="quiet">Archiviato</Badge>}{period && <span>{period}</span>}</p>
      {error && <p role="alert">{error}</p>}
      <Tabs label="Dossier del progetto" items={tabs.map(([key, label]) => (
        { href: href(`projects/${id}${key ? `/${key}` : ""}`), label, active: tab === key }))} />
    </header>
    {tab === "missions" ? <Missions projectId={id} /> : tab === "finance" ? <Finance project={project} /> : <Overview project={project} />}
    {editing && <Drawer title="Modifica progetto" onClose={() => setEditing(false)}>
      <ProjectForm row={project} onCancel={() => setEditing(false)} onSave={() => setEditing(false)} /></Drawer>}
  </>;
}

function Overview({ project }: { project: WorldProject }) {
  const profiles = useRecords("project-profile", { projectId: project.id });
  const [editing, setEditing] = useState(false);
  const profile = profiles.data?.[0];
  const form = forms["project-profile"];
  const purpose = profile?.details.purpose;
  const facts = [...form.fields, ...form.more!].filter(({ name }) => name !== "purpose" && profile?.details[name]);
  return <div className="bc-overview">
    <Roadmap project={project} />
    <aside className="bc-panel">
      <h2>Il progetto</h2>
      {project.description && <p className="bc-prose">{project.description}</p>}
      {purpose && <p className="bc-prose">{purpose}</p>}
      {!project.description && !purpose && <p className="bc-note">Aggiungi una descrizione con «Modifica» per ricordare a cosa serve.</p>}
      {project.goalIds.map((goal) => <a key={goal} className="bc-link" href={`#/strategy?entity=${goal}`}>Obiettivo strategico collegato</a>)}
      <div className="bc-heading bc-rule"><h3>Riferimenti</h3>
        {profiles.data && <button type="button" className="bc-btn bc-btn--small" onClick={() => setEditing(true)}>{profile ? "Modifica riferimenti" : "Aggiungi riferimenti"}</button>}</div>
      {profiles.error && <p role="alert">{profiles.error}</p>}
      {profiles.data && !facts.length && <p className="bc-note">Tipologia, stack, repository e versione, se ti servono a portata di mano.</p>}
      {facts.length > 0 && <dl className="bc-facts">{facts.map(({ name, label }) => {
        const value = profile!.details[name]!;
        return <div key={name}><dt>{label}</dt><dd>{/^https?:\/\//iu.test(value)
          ? <a href={value} target="_blank" rel="noreferrer">{value.replace(/^https?:\/\/(www\.)?/iu, "")}</a> : value}</dd></div>;
      })}</dl>}
    </aside>
    {editing && <Drawer title={form.edit} onClose={() => setEditing(false)}>
      <RecordEditor kind="project-profile" initial={profile} fixed={{ projectId: project.id }} fixedTitle={project.title} onDone={() => setEditing(false)} /></Drawer>}
  </div>;
}

function byDate(a: BriefcaseRecord, b: BriefcaseRecord) {
  return (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.createdAt.localeCompare(b.createdAt);
}

function Roadmap({ project }: { project: WorldProject }) {
  const [archived, setArchived] = useState(false);
  const result = useRecords("phase", { projectId: project.id, archived });
  const [editing, setEditing] = useState<BriefcaseRecord>();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const [adding, setAdding] = useState(false);
  // The version just replaced: the row stays locked until the refreshed one arrives, so two quick clicks never conflict.
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const phases = [...(result.data ?? [])].sort(byDate);
  const done = phases.filter((phase) => phase.state === "Completata").length;

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    setError("");
    try {
      await mutateMission(`${base}/records/phase`, "POST", { title: title.trim(), date: day || null, state: phaseStates[0], details: { type: "Fase" }, projectId: project.id });
      setTitle("");
      setDay("");
    } catch (reason) { setError(message(reason, "Tappa non salvata.")); }
    finally { setAdding(false); }
  }

  async function move(phase: BriefcaseRecord, state: string) {
    setPending(`${phase.id}:${phase.version}`);
    setError("");
    try { await mutateMission(`${base}/record/${phase.id}`, "PATCH", { state, expectedVersion: phase.version }); }
    catch (reason) { setPending(""); setError(message(reason)); }
  }

  return <section className="bc-panel" aria-labelledby="roadmap-title">
    <div className="bc-heading"><h2 id="roadmap-title">Tappe</h2>
      <div className="bc-actions">{!archived && phases.length > 0 && <span className="bc-note">{done} di {phases.length} completate</span>}
        <button type="button" className="bc-toggle" aria-pressed={archived} onClick={() => setArchived(!archived)}>Archiviate</button></div></div>
    {!archived && phases.length > 0 && <progress className="bc-progress" max={phases.length} value={done} aria-label="Tappe completate" />}
    {!archived && <form className="bc-quick" onSubmit={(event) => void add(event)}>
      <input aria-label="Nuova tappa" placeholder="Aggiungi una tappa…" value={title} maxLength={160} required onChange={(event) => setTitle(event.target.value)} />
      <input aria-label="Inizio indicativo" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
      <button type="submit" className="bc-btn" disabled={adding || !title.trim()}>Aggiungi</button>
    </form>}
    {(error || result.error) && <p role="alert">{error || result.error}</p>}
    {result.loading && <p className="bc-note" role="status">Caricamento delle tappe…</p>}
    {result.data && !phases.length && <p className="bc-note">{archived ? "Nessuna tappa archiviata." : "Nessuna tappa: scrivi qui sopra il primo passo del percorso."}</p>}
    <ol className="bc-steps">{phases.map((phase) => (
      <li key={phase.id} data-tone={recordTone(phase.state)}>
        <div><button type="button" className="bc-title" onClick={() => setEditing(phase)}>{phase.title}</button>
          <small>{[phase.details.type, periodLabel(phase.date, phase.details.endDate)].filter(Boolean).join(" · ")}</small>
          {phase.body && <p className="bc-prose">{phase.body}</p>}
          {phase.taskId && <a className="bc-link" href={missionHref(phase.taskId)}>Missione collegata</a>}</div>
        {!archived && <select className="bc-state" aria-label={`Stato di ${phase.title}`} value={phase.state} disabled={pending === `${phase.id}:${phase.version}`}
          onChange={(event) => void move(phase, event.target.value)}>
          {!phaseStates.some((state) => state === phase.state) && <option value={phase.state}>{phase.state || "Senza stato"}</option>}
          {phaseStates.map((state) => <option key={state}>{state}</option>)}</select>}
      </li>
    ))}</ol>
    <Milestones projectId={project.id} />
    {editing && <Drawer title={forms.phase.edit} onClose={() => setEditing(undefined)}>
      <RecordEditor kind="phase" initial={editing} fixed={{ projectId: project.id }} onDone={() => setEditing(undefined)} /></Drawer>}
  </section>;
}

/** Milestones already tied to the project (Strategy, earlier versions) stay visible and can be ticked; new steps are phases. */
function Milestones({ projectId }: { projectId: string }) {
  const result = useMissionData<WorldMilestone[]>(`${area}/milestones`);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const rows = result.data?.filter((row) => row.projectId === projectId && !row.archivedAt) ?? [];
  if (!rows.length) return result.error ? <p role="alert">{result.error}</p> : null;

  async function toggle(row: WorldMilestone) {
    setPending(row.id + row.updatedAt);
    setError("");
    try { await mutateMission(`${area}/milestones/${row.id}`, "PATCH", { completed: !row.completed, expectedUpdatedAt: row.updatedAt }); }
    catch (reason) { setPending(""); setError(message(reason)); }
  }

  return <div className="bc-rule"><h3>Traguardi</h3>{error && <p role="alert">{error}</p>}
    <ul className="bc-checks">{rows.map((row) => <li key={row.id} data-done={row.completed || undefined}>
      <button type="button" className="bc-check" aria-pressed={row.completed} disabled={pending === row.id + row.updatedAt}
        aria-label={`${row.completed ? "Riapri" : "Completa"} ${row.title}`} onClick={() => void toggle(row)}>{row.completed ? "✓" : ""}</button>
      <div><span className="bc-title">{row.title}</span>{row.targetDate && <small>{dayLabel(row.targetDate)}</small>}</div></li>)}</ul></div>;
}

const taskStates: Record<TaskStatus, string> = {
  TODO: "Da fare", IN_PROGRESS: "In corso", WAITING: "In attesa", BLOCKED: "Bloccata", COMPLETED: "Completata", CANCELLED: "Annullata",
};
const urgent: Partial<Record<TaskPriority, string>> = { CRITICAL: "Priorità critica", HIGH: "Priorità alta" };

function Missions({ projectId }: { projectId: string }) {
  const result = usePagedMissions<TaskSummary>(`/tasks?areaId=lavoro&projectId=${projectId}`);
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  // A cancelled mission is neither open nor done: it stays in Missioni and out of this count.
  const tasks = (result.data ?? []).filter((task) => task.status !== "CANCELLED");
  const done = tasks.filter((task) => task.status === "COMPLETED").length;
  const ordered = [...tasks].sort((a, b) => Number(a.status === "COMPLETED") - Number(b.status === "COMPLETED"));

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || adding) return;
    setAdding(true);
    setError("");
    try {
      await mutateMission("/tasks", "POST", { title: title.trim(), areaId: "lavoro", projectId });
      setTitle("");
    } catch (reason) { setError(message(reason, "Missione non creata.")); }
    finally { setAdding(false); }
  }

  async function toggle(task: TaskSummary) {
    setPending(`${task.id}:${task.version}`);
    setError("");
    try { await mutateMission(`/tasks/${task.id}`, "PATCH", { status: task.status === "COMPLETED" ? "TODO" : "COMPLETED", version: task.version }); }
    catch (reason) { setPending(""); setError(message(reason)); }
  }

  return <section className="bc-panel" aria-labelledby="missions-title">
    <div className="bc-heading"><h2 id="missions-title">Missioni</h2>
      <div className="bc-actions">{tasks.length > 0 && <span className="bc-note">{done} di {tasks.length} completate</span>}
        <a className="bc-btn bc-btn--small" href={newMissionHref(projectId)}>Nuova con dettagli</a></div></div>
    {tasks.length > 0 && <progress className="bc-progress" max={tasks.length} value={done} aria-label="Missioni completate" />}
    <form className="bc-quick" onSubmit={(event) => void add(event)}>
      <input aria-label="Nuova missione del progetto" placeholder="Nuova missione…" value={title} maxLength={200} required readOnly={adding}
        onChange={(event) => setTitle(event.target.value)} />
      <button type="submit" className="bc-btn" disabled={adding || !title.trim()}>Aggiungi</button>
    </form>
    {(error || result.error) && <p role="alert">{error || result.error}</p>}
    {result.loading && <p className="bc-note" role="status">Caricamento delle missioni…</p>}
    {result.data && !tasks.length && <p className="bc-note">Nessuna missione per questo progetto.</p>}
    <ul className="bc-checks">{ordered.map((task) => {
      const complete = task.status === "COMPLETED";
      return <li key={task.id} data-done={complete || undefined}>
        <button type="button" className="bc-check" aria-pressed={complete} aria-label={`${complete ? "Riapri" : "Completa"} ${task.title}`}
          disabled={pending === `${task.id}:${task.version}`} onClick={() => void toggle(task)}>{complete ? "✓" : ""}</button>
        <div><a className="bc-title" href={missionHref(task.id)}>{task.title}</a>
          <small>{[taskStates[task.status], urgent[task.priority], task.dueOn && `Scadenza ${dayLabel(task.dueOn)}`].filter(Boolean).join(" · ")}</small></div>
      </li>;
    })}</ul>
  </section>;
}

function Finance({ project }: { project: WorldProject }) {
  // The whole list is needed to split a cost between projects.
  const projects = useMissionData<WorldProject[]>(`${area}/projects`);
  return <FinanceView scope="project" targets={projects.data ?? [project]} initialTargetId={project.id} />;
}
