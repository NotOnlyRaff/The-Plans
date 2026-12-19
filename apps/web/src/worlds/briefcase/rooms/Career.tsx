import { useState } from "react";
import type { WorldProject } from "@the-plan/contracts";
import type { BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import { useMissionData } from "../../../missions/missionClient";
import { area, fold, forms, href, missionHref, monthLabel, periodLabel, recordTone } from "../config";
import type { CareerView } from "../routes";
import { FinanceView } from "./FinanceView";
import { RecordEditor } from "./RecordEditor";
import { useRecords } from "./records";
import { Savings } from "./Savings";
import { Badge, Drawer, Pills, SearchField, Tabs } from "./ui";

const views: readonly [CareerView, string][] = [["", "Percorso & Esperienze"], ["finance", "Finanze Lavoro"], ["projects", "Finanze Progetti"], ["savings", "Risparmi"]];

export function Career({ view }: { view: CareerView }) {
  return <>
    <header className="bc-dossier"><div className="bc-heading"><h1 id="page-title" tabIndex={-1}>Carriera & Finanze</h1></div>
      <Tabs label="Viste di Carriera e Finanze" items={views.map(([key, label]) => (
        { href: href(key ? `career/${key}` : "career"), label, active: view === key }))} /></header>
    {view === "finance" ? <WorkFinance /> : view === "projects" ? <ProjectsFinance /> : view === "savings" ? <Savings /> : <Path />}
  </>;
}

function WorkFinance() {
  const active = useRecords("experience");
  const archived = useRecords("experience", { archived: true });
  const error = active.error || archived.error;
  if (!active.data || !archived.data) return error ? <p role="alert">{error}</p> : <p className="bc-note" role="status">Caricamento delle esperienze…</p>;
  return <FinanceView scope="career" targets={[...active.data, ...archived.data].map((row) => ({ id: row.id, title: row.title, company: row.details.company }))} />;
}

function ProjectsFinance() {
  const projects = useMissionData<WorldProject[]>(`${area}/projects`);
  if (!projects.data) return projects.error ? <p role="alert">{projects.error}</p> : <p className="bc-note" role="status">Caricamento dei progetti…</p>;
  return <FinanceView scope="project" targets={projects.data} />;
}

type Panel = { kind: "experience" | "role" | "progress"; record?: BriefcaseRecord; experienceId?: string };
const newest = (a: BriefcaseRecord, b: BriefcaseRecord) => (b.date ?? "").localeCompare(a.date ?? "") || b.createdAt.localeCompare(a.createdAt);
const searchable = (row: BriefcaseRecord) => fold([row.title, row.body, ...Object.values(row.details)].join(" "));
const isClosed = (row: BriefcaseRecord) => row.state === "Conclusa";

function Path() {
  const [archived, setArchived] = useState(false);
  const experiences = useRecords("experience", { archived });
  const roles = useRecords("role", { archived });
  const progress = useRecords("progress", { archived });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"" | "active" | "closed">("");
  const [panel, setPanel] = useState<Panel>();
  const error = experiences.error || roles.error || progress.error;
  const loading = !experiences.data || !roles.data || !progress.data;
  const phrase = fold(q.trim());
  const entries = [...(roles.data ?? []), ...(progress.data ?? [])].sort(newest);
  const entriesOf = (id: string) => entries.filter((row) => row.experienceId === id);
  const all = experiences.data ?? [];
  const found = all.filter((row) => searchable(row).includes(phrase) || entriesOf(row.id).some((entry) => searchable(entry).includes(phrase)));
  const visible = found.filter((row) => !filter || isClosed(row) === (filter === "closed")).sort(newest);
  const known = new Set(all.map(({ id }) => id));
  // Entries with no experience, or whose experience is in the other view (active or archived), are never hidden.
  const loose = filter || loading ? [] : entries.filter((row) => !known.has(row.experienceId ?? "") && searchable(row).includes(phrase));

  return <>
    <div className="bc-toolbar">
      <SearchField label="Cerca ruolo, organizzazione o risultato" value={q} onChange={setQ} />
      <Pills label="Stato delle esperienze" value={filter} onChange={setFilter} options={[
        { id: "", label: "Tutte", count: found.length },
        { id: "active", label: "Attive", count: found.filter((row) => !isClosed(row)).length },
        { id: "closed", label: "Concluse", count: found.filter(isClosed).length },
      ]} />
      <button type="button" className="bc-toggle" aria-pressed={archived} onClick={() => setArchived(!archived)}>Archiviate</button>
      <button type="button" className="bc-btn bc-btn--gold" onClick={() => setPanel({ kind: "experience" })}>+ Nuova esperienza</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {loading && !error && <p className="bc-note" role="status">Caricamento del percorso…</p>}
    {!loading && !visible.length && !loose.length && <div className="bc-empty">
      <h2>{phrase || filter ? "Nessuna esperienza corrisponde ai filtri" : archived ? "Nessuna esperienza archiviata" : "Il tuo percorso comincia da qui"}</h2>
      {phrase || filter ? <button type="button" className="bc-btn" onClick={() => { setQ(""); setFilter(""); }}>Azzera i filtri</button>
        : !archived && <p>Aggiungi l’esperienza di oggi, anche solo con il ruolo e l’organizzazione.</p>}
    </div>}
    {visible.length > 0 && <ol className="bc-timeline">{visible.map((row) => <Experience key={row.id} row={row} entries={entriesOf(row.id)} onOpen={setPanel} />)}</ol>}
    {loose.length > 0 && <section className="bc-panel"><h2>Altri ruoli e progressi</h2><Entries rows={loose} onOpen={setPanel} /></section>}
    {panel && <Drawer title={forms[panel.kind][panel.record ? "edit" : "add"]} onClose={() => setPanel(undefined)}>
      <RecordEditor kind={panel.kind} initial={panel.record} experiences={all} defaultExperienceId={panel.experienceId} onDone={() => setPanel(undefined)} /></Drawer>}
  </>;
}

function Experience({ row, entries, onOpen }: { row: BriefcaseRecord; entries: BriefcaseRecord[]; onOpen: (panel: Panel) => void }) {
  const { details } = row;
  const facts = [details.company, details.type, details.workMode].filter(Boolean).join(" · ");
  const extra = forms.experience.more!.filter(({ name }) => details[name]);
  return <li data-tone={recordTone(row.state)}><article className="bc-panel">
    <small>{periodLabel(row.date, details.endDate, monthLabel, isClosed(row) ? "" : "oggi") || "Periodo da indicare"}</small>
    <div className="bc-heading"><h2>{row.title}</h2>{row.state && <Badge tone={recordTone(row.state)}>{row.state}</Badge>}</div>
    {facts && <p className="bc-note">{facts}</p>}
    {row.body && <p className="bc-prose">{row.body}</p>}
    {entries.length > 0 && <Entries rows={entries} onOpen={onOpen} />}
    {extra.length > 0 && <details className="bc-more"><summary>Altri dettagli</summary><dl className="bc-facts">{extra.map(({ name, label, type }) => (
      <div key={name}><dt>{label}</dt><dd>{type === "url" ? <a href={details[name]} target="_blank" rel="noreferrer">{details[name]}</a> : details[name]}</dd></div>))}</dl></details>}
    <div className="bc-actions">
      <button type="button" className="bc-btn bc-btn--small" onClick={() => onOpen({ kind: "experience", record: row })}>Modifica</button>
      {!row.archivedAt && <><button type="button" className="bc-btn bc-btn--small bc-btn--quiet" onClick={() => onOpen({ kind: "role", experienceId: row.id })}>+ Ruolo</button>
        <button type="button" className="bc-btn bc-btn--small bc-btn--quiet" onClick={() => onOpen({ kind: "progress", experienceId: row.id })}>+ Progresso</button></>}
    </div>
  </article></li>;
}

function Entries({ rows, onOpen }: { rows: BriefcaseRecord[]; onOpen: (panel: Panel) => void }) {
  return <ul className="bc-entries">{rows.map((row) => {
    const role = row.kind === "role";
    const when = role ? periodLabel(row.date, row.details.endDate, monthLabel) : row.date && monthLabel(row.date);
    const note = row.details.result || row.details.responsibilities || row.body;
    return <li key={row.id}><small>{[role ? "Ruolo" : row.details.type || "Progresso", when].filter(Boolean).join(" · ")}</small>
      <button type="button" className="bc-title" onClick={() => onOpen({ kind: role ? "role" : "progress", record: row })}>{row.title}</button>
      {note && <p className="bc-prose">{note}</p>}
      {row.taskId && <a className="bc-link" href={missionHref(row.taskId)}>Missione collegata</a>}</li>;
  })}</ul>;
}
