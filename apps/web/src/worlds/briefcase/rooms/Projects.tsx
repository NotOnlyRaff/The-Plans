import { useState } from "react";
import type { WorldProject, WorldStatus } from "@the-plan/contracts";
import { useMissionData } from "../../../missions/missionClient";
import { area, fold, href, periodLabel, projectStates } from "../config";
import { ProjectForm } from "./ProjectForm";
import { Badge, Drawer, Pills, SearchField } from "./ui";

const statuses = Object.keys(projectStates) as WorldStatus[];
const pageSize = 24;

export function Projects() {
  const result = useMissionData<WorldProject[]>(`${area}/projects`);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<WorldStatus | "">("");
  const [archived, setArchived] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const phrase = fold(q.trim());
  const found = (result.data ?? []).filter((row) => Boolean(row.archivedAt) === archived && fold(`${row.title} ${row.description ?? ""}`).includes(phrase));
  const projects = found.filter((row) => !status || row.status === status).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const filtered = Boolean(phrase || status);

  return <>
    <header className="bc-heading"><h1 id="page-title" tabIndex={-1}>Progetti</h1>
      <button type="button" className="bc-btn bc-btn--gold" onClick={() => setCreating(true)}>+ Nuovo progetto</button></header>
    <div className="bc-toolbar">
      <SearchField label="Cerca per nome o descrizione" value={q} onChange={(value) => { setQ(value); setLimit(pageSize); }} />
      <Pills label="Stato dei progetti" value={status} onChange={(value) => { setStatus(value); setLimit(pageSize); }}
        options={[{ id: "", label: "Tutti", count: found.length },
          ...statuses.map((id) => ({ id, label: projectStates[id].plural, count: found.filter((row) => row.status === id).length }))]} />
      <button type="button" className="bc-toggle" aria-pressed={archived} onClick={() => { setArchived(!archived); setLimit(pageSize); }}>Archiviati</button>
    </div>

    {result.loading && <p className="bc-note" role="status">Caricamento dei progetti…</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {result.data && !projects.length && <div className="bc-empty">
      <h2>{filtered ? "Nessun progetto corrisponde ai filtri" : archived ? "Nessun progetto archiviato" : "Il primo dossier è ancora da aprire"}</h2>
      {filtered ? <button type="button" className="bc-btn" onClick={() => { setQ(""); setStatus(""); }}>Azzera i filtri</button>
        : !archived && <p>Dai un nome al progetto: tappe, missioni e costi si aggiungono dopo, dal suo dossier.</p>}
    </div>}
    <ul className="bc-grid">{projects.slice(0, limit).map((row) => {
      const period = periodLabel(row.startDate, row.targetDate);
      return <li key={row.id}><a className="bc-card" href={href(`projects/${row.id}`)}>
        <Badge tone={projectStates[row.status].tone}>{projectStates[row.status].label}</Badge>
        <h2>{row.title}</h2>
        {row.description && <p>{row.description}</p>}
        {period && <small>{period}</small>}
      </a></li>;
    })}</ul>
    {projects.length > limit && <button type="button" className="bc-btn" onClick={() => setLimit(limit + pageSize)}>Mostra altri {Math.min(pageSize, projects.length - limit)}</button>}
    {creating && <Drawer title="Nuovo progetto" onClose={() => setCreating(false)}>
      <ProjectForm onCancel={() => setCreating(false)} onSave={(row) => { window.location.hash = href(`projects/${row.id}`); }} /></Drawer>}
  </>;
}
