import { useState } from "react";
import type { TaskSummary, WorldProject, WorldStatus } from "@the-plan/contracts";
import type { CypherRecord, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, href, mutate, request, useData, useProjects, useRecords, useSettled } from "../api";
import { Feedback, MissionComposer, State, useAction } from "../ui";
import { QuickBar, UsedIn } from "./LooseBars";
import { barText, barTypeLabel, formatLabel, projectFormats } from "./notebook";
import { TextList } from "./TextList";

const statuses: { id: WorldStatus; label: string }[] = [
  { id: "PLANNED", label: "In programma" }, { id: "ACTIVE", label: "In lavorazione" }, { id: "PAUSED", label: "In pausa" }, { id: "COMPLETED", label: "Concluso" },
];

/** Canonical projects of the rap area; the format lives in the optional artistic profile. */
export function Projects() {
  const projects = useProjects();
  const profiles = useRecords("project-profile", "limit=200");
  const [title, setTitle] = useState("");
  const [format, setFormat] = useState("");
  const action = useAction();
  async function create() {
    const project = await action.run(async () => {
      const created = await mutate<WorldProject>("/worlds/rap/projects", "POST", { title: title.trim(), status: "ACTIVE" });
      if (format) await mutate(`${base}/records/project-profile`, "POST", { title: created.title, projectId: created.id, details: { type: format } });
      return created;
    });
    if (project) window.location.hash = href(`pen/progetti/${project.id}`);
  }
  return <>
    <form className="cy-inline cy-create" aria-label="Nuovo progetto" onSubmit={(event) => { event.preventDefault(); if (title.trim()) void create(); }}>
      <label className="cy-grow"><span className="sr-only">Titolo del progetto</span><input value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="Titolo di un nuovo progetto…" /></label>
      <label><span className="sr-only">Formato</span><select value={format} onChange={(event) => setFormat(event.target.value)}><option value="">Formato libero</option>{projectFormats.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
      <button type="submit" className="cy-primary" disabled={action.busy || !title.trim()}>Crea progetto</button>
      <Feedback error={action.error} />
    </form>
    <State loading={projects.loading} error={projects.data ? undefined : projects.error} empty={projects.data?.length === 0 ? "Nessun progetto. Un singolo, un EP, un'idea d'album: comincia dal titolo." : undefined}>
      <ul className="cy-projects">{projects.data?.map((project) => {
        const profile = profiles.data?.items.find((entry) => entry.projectId === project.id);
        return <li key={project.id}><a href={href(`pen/progetti/${project.id}`)}>
          <strong>{project.title}</strong>
          <span className="cy-projects__concept">{profile?.body || project.description}</span>
          <span className="cy-meta">{[formatLabel(profile?.details.type), statuses.find((entry) => entry.id === project.status)?.label].filter(Boolean).join(" · ")}</span>
        </a></li>;
      })}</ul>
    </State>
  </>;
}

interface Overview { profile: CypherRecord | null; texts: CypherTextSummary[]; ideas: CypherRecord[] }

/** Dossier: the idea that holds the project together, its texts, its loose bars, its missions. */
export function ProjectDossier({ id }: { id: string }) {
  const project = useData<WorldProject>(`/worlds/rap/projects/${id}`);
  const overview = useData<Overview>(`${base}/projects/${id}/overview`);
  const tasks = useSettled<TaskSummary[]>(`/tasks?projectId=${id}&order=importanza&limit=100`);
  const action = useAction();
  const data = project.data;
  const profile = overview.data?.profile ?? null;
  if (!data) return <><a href={href("pen/progetti")}>← Progetti</a><State loading={project.loading} error={project.error} /></>;
  const saveProject = (patch: Partial<Pick<WorldProject, "title" | "status">>) => action.run(() => mutate(`/worlds/rap/projects/${id}`, "PATCH", { ...patch, expectedUpdatedAt: data.updatedAt }));
  // the profile is read again before writing: concept and direction can be saved one right after the other
  const saveProfile = (patch: { body?: string; details?: Record<string, string | null> }) => action.run(async () => {
    const { profile: current } = await request<Overview>(`${base}/projects/${id}/overview`);
    return current ? mutate(`${base}/record/${current.id}`, "PATCH", { expectedVersion: current.version, ...patch })
      : mutate(`${base}/records/project-profile`, "POST", { title: data.title, projectId: id, ...patch });
  });
  const missions = tasks.data?.filter((task) => task.status !== "COMPLETED" && task.status !== "CANCELLED") ?? [];
  const format = typeof profile?.details.type === "string" ? profile.details.type : "";
  return <article className="cy-dossier" aria-labelledby="page-title">
    <header>
      <a href={href("pen/progetti")}>← Progetti</a>
      <h1 id="page-title" tabIndex={-1}>{data.title}</h1>
      <div className="cy-actions">
        <label><span className="sr-only">Formato</span><select value={format} disabled={!overview.data || action.busy} onChange={(event) => void saveProfile({ details: { type: event.target.value || null } })}>
          <option value="">Formato libero</option>{format && !projectFormats.some((entry) => entry.id === format) && <option value={format}>{formatLabel(format)}</option>}
          {projectFormats.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
        <label><span className="sr-only">Stato</span><select value={data.status} disabled={action.busy} onChange={(event) => void saveProject({ status: event.target.value as WorldStatus })}>
          {statuses.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
        <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => { const next = window.prompt("Nuovo titolo del progetto:", data.title)?.trim(); if (next && next !== data.title) void saveProject({ title: next.slice(0, 160) }); }}>Rinomina</button>
      </div>
      <Feedback error={action.error} />
    </header>

    <State loading={overview.loading} error={overview.data ? undefined : overview.error}>
      <section className="cy-dossier__idea" aria-label="Idea del progetto">
        <Prose label="Concept" value={profile?.body ?? ""} placeholder="Di cosa parla, cosa lo tiene insieme" onSave={(body) => saveProfile({ body })} />
        <Prose label="Direzione" value={typeof profile?.details.direction === "string" ? profile.details.direction : ""} placeholder="Suono, tono, riferimenti" onSave={(direction) => saveProfile({ details: { direction: direction || null } })} />
      </section>

      <section aria-labelledby="cy-d-texts">
        <div className="cy-section"><h2 id="cy-d-texts">Testi</h2><a className="cy-button" href={href("pen/new", { progetto: id })}>+ Nuovo testo in questo progetto</a></div>
        {overview.data?.texts.length ? <TextList items={overview.data.texts} /> : <p className="cy-note">Nessun testo ancora. Puoi anche collegarne uno esistente dai suoi dettagli.</p>}
      </section>

      <section aria-labelledby="cy-d-bars">
        <div className="cy-section"><h2 id="cy-d-bars">Barre Sparse</h2></div>
        <QuickBar projectId={id} compact />
        {Boolean(overview.data?.ideas.length) && <ul className="cy-bars">{overview.data?.ideas.map((bar) => <li key={bar.id}><p className="cy-bars__body">{barText(bar)}</p><p className="cy-meta">{barTypeLabel(bar)}</p><UsedIn bar={bar} />
          <div className="cy-actions"><button type="button" className="cy-quiet" onClick={() => void action.run(() => mutate(`${base}/record/${bar.id}`, "PATCH", { expectedVersion: bar.version, projectId: null }))}>Scollega dal progetto</button></div></li>)}</ul>}
        <LinkBar projectId={id} />
      </section>

      <section aria-labelledby="cy-d-missions">
        <div className="cy-section"><h2 id="cy-d-missions">Missioni</h2><MissionComposer label="+ Crea Missione per questo progetto" title={`Lavorare a ${data.title}`.slice(0, 200)} projectId={id} /></div>
        {missions.length ? <ul className="cy-rows">{missions.map((task) => <li key={task.id}><a href={`#/task/${task.id}`}>{task.title}</a>{task.dueOn && <span className="cy-meta">entro {task.dueOn}</span>}</li>)}</ul>
          : <p className="cy-note">Nessuna Missione aperta per questo progetto.</p>}
      </section>
    </State>
  </article>;
}

/** Free text saved when the field is left; what is being written is never replaced by a refresh. */
function Prose({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (value: string) => Promise<unknown> }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label>{label}<textarea rows={3} value={draft ?? value} maxLength={8000} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)}
    onBlur={() => { if (draft !== null && draft.trim() !== value.trim()) void onSave(draft.trim()); }} /></label>;
}

/** Brings an existing loose bar into the project. */
function LinkBar({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const bars = useData<WorldPage<CypherRecord>>(open ? `${base}/records/idea?limit=200` : null);
  const action = useAction();
  const free = bars.data?.items.filter((bar) => !bar.projectId) ?? [];
  if (!open) return <button type="button" className="cy-quiet" onClick={() => setOpen(true)}>Collega una barra esistente</button>;
  return <div className="cy-inline">
    <label className="cy-grow"><span className="sr-only">Barra da collegare</span><select autoFocus value="" disabled={!bars.data || action.busy} onChange={(event) => {
      const bar = free.find((entry) => entry.id === event.target.value);
      if (bar) void action.run(() => mutate(`${base}/record/${bar.id}`, "PATCH", { expectedVersion: bar.version, projectId }));
    }}><option value="">{free.length ? "Scegli una barra…" : "Nessuna barra libera"}</option>{free.map((bar) => <option key={bar.id} value={bar.id}>{barText(bar).split("\n")[0]!.slice(0, 80)}</option>)}</select></label>
    <button type="button" className="cy-quiet" onClick={() => setOpen(false)}>Chiudi</button>
    <Feedback error={action.error ?? bars.error ?? null} />
  </div>;
}
