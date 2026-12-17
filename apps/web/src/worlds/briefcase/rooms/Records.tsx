import { useState } from "react";
import type { BriefcaseInput, BriefcaseKind, BriefcaseRecord, BriefcaseRevision } from "@the-plan/contracts/world-briefcase";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import type { WorldProject } from "@the-plan/contracts";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { mutateMission, useMissionData } from "../../../missions/missionClient";
import { area, base, href, missionHref, modules } from "../config";
import { LinkedMaterials } from "./LinkedMaterials";

type Option = { id: string; title: string; archivedAt?: string | null; kind?: string };
type RefKey = Extract<keyof BriefcaseInput, `${string}Id`>;

export function useRecords(kind: BriefcaseKind, parameters = "") {
  return useMissionData<WorldPage<BriefcaseRecord>>(`${base}/records/${kind}${parameters ? `?${parameters}` : ""}`);
}

function LinkSelect({ source, name, label, value, currentId, projectId, required }: {
  source: string; name: RefKey; label: string; value?: string | null; currentId?: string; projectId?: string; required?: boolean;
}) {
  const canonical = ["projects", "goals", "tasks", "resources", "milestones"].includes(source);
  const path = source === "tasks" ? `/tasks?areaId=lavoro&limit=100${projectId ? `&projectId=${encodeURIComponent(projectId)}` : ""}`
    : source === "economic" ? "/economic/entries" : canonical ? `${area}/${source}` : `${base}/records/${source}?limit=100`;
  const result = useMissionData<Option[] | WorldPage<Option>>(path);
  const rows = Array.isArray(result.data) ? result.data : result.data?.items ?? [];
  const options = rows.filter((entry) => entry.id !== currentId && !entry.archivedAt && (source !== "economic" || entry.kind === "expense"));
  return <label>{label}<select name={name} defaultValue={value ?? ""} required={required}>
    <option value="">{result.loading ? "Caricamento…" : "Nessun collegamento"}</option>
    {value && !options.some((row) => row.id === value) && <option value={value}>{result.loading ? "Collegamento salvato" : "Collegamento esistente"}</option>}
    {options.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
  </select>{result.error && <small role="alert">{result.error}</small>}</label>;
}

export function RecordEditor({ kind, initial: current, fixed, fixedTitle, onSave, onCancel }: {
  kind: BriefcaseKind; initial?: BriefcaseRecord; fixed?: Partial<BriefcaseInput>; fixedTitle?: string;
  onSave: (record: BriefcaseRecord) => void; onCancel: () => void;
}) {
  const [initial] = useState(current);
  const config = modules[kind];
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "");
    const input: BriefcaseInput = {
      title: fixedTitle || field("title"), body: field("body"), state: field("state"),
      date: field("date") || null, details: Object.fromEntries((config.fields ?? []).map(([name]) => [name, field(`detail-${name}`)])), ...fixed,
    };
    for (const [name] of config.refs ?? []) if (!(name in (fixed ?? {}))) input[name] = field(name) || null;
    setError("");
    try {
      const row = initial
        ? await mutateMission<BriefcaseRecord>(`${base}/record/${initial.id}`, "PATCH", { ...input, expectedVersion: initial.version })
        : await mutateMission<BriefcaseRecord>(`${base}/records/${kind}`, "POST", input);
      if (!leaving) onSave(row);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
      return false;
    }
  });

  return <form {...draft} className="bc-editor" aria-label={initial ? "Modifica scheda" : config.add}>
    <div className="bc-fields">
      {!fixedTitle && <label>Titolo<input name="title" defaultValue={initial?.title} maxLength={160} required autoFocus /></label>}
      {config.states && <label>Stato<input name="state" defaultValue={initial?.state} list={`bc-states-${kind}`} maxLength={80} />
        <datalist id={`bc-states-${kind}`}>{config.states.map((state) => <option key={state} value={state} />)}</datalist></label>}
      {config.date && <label>{config.date}<input name="date" type="date" defaultValue={initial?.date ?? ""} /></label>}
    </div>
    <label>{kind === "knowledge" ? "Contenuto" : "Descrizione"}<textarea name="body" defaultValue={initial?.body} rows={3} maxLength={20000} /></label>
    {Boolean(config.fields?.length || config.refs?.length) && <details open={Boolean(initial || kind === "project-profile" || kind === "career-settings")}>
      <summary>Dettagli e collegamenti</summary>
      <div className="bc-fields">
        {config.fields?.map(([name, label, type]) => {
          const value = initial?.details[name] ?? "";
          const field = `detail-${name}`;
          return <label key={name}>{label}{Array.isArray(type)
            ? <select name={field} defaultValue={value}><option value="">Scegli</option>{type.map((option: string) => <option key={option}>{option}</option>)}</select>
            : type === "long" ? <textarea name={field} rows={3} defaultValue={value} maxLength={["code", "configuration"].includes(name) ? 16000 : 2000} />
              : <input name={field} type={type === "date" || type === "url" ? type : "text"} defaultValue={value} maxLength={2000} />}</label>;
        })}
        {config.refs?.filter(([name]) => !(name in (fixed ?? {}))).map(([name, label, source]) =>
          <LinkSelect key={name} name={name} label={label} source={source} value={initial?.[name]} currentId={initial?.id}
            projectId={fixed?.projectId ?? undefined} required={(kind === "evidence" && name === "parentId") || (kind === "role" && name === "experienceId")} />)}
      </div>
    </details>}
    {error && <p role="alert">{error}</p>}
    <div className="bc-actions"><button type="submit">Salva</button><button type="button" onClick={() => void leaveEditor(onCancel)}>Annulla</button></div>
  </form>;
}

export function RecordList({ kind, path, fixed, intro = true }: {
  kind: BriefcaseKind; path: string; fixed?: { projectId?: string; parentId?: string; experienceId?: string }; intro?: boolean;
}) {
  const config = modules[kind];
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [archived, setArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const params = new URLSearchParams({ q, state, offset: String(offset), archived: String(archived), ...fixed });
  const result = useRecords(kind, params.toString());
  const rows = result.data?.items ?? [];

  return <section className="bc-panel">
    {intro && <header><h2>{config.title}</h2><p>{config.intro}</p></header>}
    <div className="bc-actions">
      <form className="bc-actions" onSubmit={(event) => {
        event.preventDefault();
        setQ(String(new FormData(event.currentTarget).get("q") ?? "").trim());
        setOffset(0);
      }}>
        <label>Cerca<input name="q" type="search" defaultValue={q} maxLength={180} /></label><button>Cerca</button>
      </form>
      {config.states && <label>Filtra per stato<select value={state} onChange={(event) => { setState(event.target.value); setOffset(0); }}>
        <option value="">Tutti</option>{config.states.map((value) => <option key={value}>{value}</option>)}
      </select></label>}
      <label className="bc-check"><input type="checkbox" checked={archived} onChange={(event) => { setArchived(event.target.checked); setOffset(0); }} /> Archiviati</label>
      <button type="button" disabled={adding} onClick={() => setAdding(true)}>{config.add}</button>
    </div>
    {adding && <RecordEditor kind={kind} fixed={fixed} onSave={(row) => { setAdding(false); window.location.hash = href(`${path}/${row.id}`); }} onCancel={() => setAdding(false)} />}
    {result.loading && <p role="status">Caricamento…</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {result.data && !rows.length && <p>Nessuna scheda per questa vista.</p>}
    {rows.length > 0 && <ul className="bc-rows">{rows.map((entry) => <li key={entry.id}>
      <a href={href(`${path}/${entry.id}`)}>{entry.title}</a>
      <span>{[entry.details.company, entry.details.domain, entry.details.area, entry.details.type, entry.state, entry.date].filter(Boolean).join(" · ")}</span>
    </li>)}</ul>}
    {result.data && (offset > 0 || result.data.total > 24) && <nav className="bc-actions" aria-label="Pagine delle schede">
      <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 24))}>Precedente</button>
      <span>{offset + 1}–{Math.min(offset + 24, result.data.total)} di {result.data.total}</span>
      <button type="button" disabled={offset + 24 >= result.data.total} onClick={() => setOffset(offset + 24)}>Successiva</button>
    </nav>}
  </section>;
}

export function RecordDetail({ id, kind, path }: { id: string; kind: BriefcaseKind; path: string }) {
  const result = useMissionData<BriefcaseRecord>(`${base}/record/${id}`);
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [converting, setConverting] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const log = useMissionData<BriefcaseRevision[]>(showHistory ? `${base}/record/${id}/history` : null);
  const entry = result.data;
  if (result.loading) return <p role="status">Caricamento…</p>;
  if (!entry || entry.kind !== kind || result.error) return <p role="alert">{result.error ?? "Scheda non disponibile."}</p>;
  const config = modules[kind];

  async function archive(record: BriefcaseRecord) {
    setPending(true);
    setProblem("");
    try { await mutateMission(`${base}/record/${record.id}`, "PATCH", { expectedVersion: record.version, archived: !record.archivedAt }); }
    catch (error) { setProblem(error instanceof Error ? error.message : "Operazione non riuscita."); }
    finally { setPending(false); }
  }

  async function convert(record: BriefcaseRecord) {
    setPending(true);
    setProblem("");
    try {
      const project = await mutateMission<WorldProject>(`${base}/ideas/${record.id}/convert`, "POST", { expectedVersion: record.version, confirmed: true });
      window.location.hash = href(`projects/${project.id}`);
    } catch (error) { setProblem(error instanceof Error ? error.message : "Conversione non riuscita."); }
    finally { setPending(false); }
  }

  return <article className="bc-panel">
    <a href={href(path)}>Torna a {config.title}</a>
    <h1 id="page-title" tabIndex={-1}>{entry.title}</h1>
    <p>{[entry.state, entry.date, entry.archivedAt ? "Archiviata" : ""].filter(Boolean).join(" · ")}</p>
    {editing ? <RecordEditor kind={kind} initial={entry} onSave={() => setEditing(false)} onCancel={() => setEditing(false)} /> : <>
      {entry.body && <p className="bc-prose">{entry.body}</p>}
      <dl className="bc-metadata">{config.fields?.filter(([name]) => entry.details[name]).map(([name, label]) => <div key={name}>
        <dt>{label}</dt><dd>{["url", "academyUrl"].includes(name) ? <a href={entry.details[name]} rel="noreferrer">{entry.details[name]}</a>
          : name === "code" || name === "configuration" ? <pre>{entry.details[name]}</pre> : entry.details[name]}</dd>
      </div>)}</dl>
      <nav className="bc-actions" aria-label="Collegamenti della scheda">
        {entry.projectId && <a href={href(`projects/${entry.projectId}`)}>Progetto associato</a>}
        {entry.experienceId && <a href={href(`career/experience/${entry.experienceId}`)}>Esperienza associata</a>}
        {entry.parentId && kind !== "portfolio" && <a href={href(`skills/${entry.parentId}`)}>Competenza associata</a>}
        {entry.prerequisiteId && <a href={href(`skills/${entry.prerequisiteId}`)}>Apri prerequisito</a>}
        {entry.goalId && <a href={`#/strategy?entity=${entry.goalId}`}>Obiettivo strategico</a>}
        {entry.taskId && <><a href={`#/task/${entry.taskId}`}>Missione associata</a><a href={`#/calendar?task=${entry.taskId}`}>Calendario della missione</a></>}
        {entry.resourceId && <a href="#/settori/lavoro">Risorse dell’area</a>}
        {["experience", "progress", "opportunity", "phase"].includes(kind) && <a href={missionHref(entry)}>Crea missione</a>}
        {["idea", "opportunity"].includes(kind) && <><a href="#/strategy?section=scenarios">Scenario Lab</a><a href="#/strategy?section=lab">Decision Lab</a></>}
        {entry.economicEntryId && <a href="#/strategy?section=economy">Costo collegato nel registro</a>}
        {kind === "tool" && <a href={href(entry.projectId ? `projects/${entry.projectId}/finance` : "career/finance")}>Economia e rinnovi</a>}
      </nav>
      <div className="bc-actions">
        <button type="button" onClick={() => setEditing(true)}>Modifica</button>
        <button type="button" disabled={pending} onClick={() => void archive(entry)}>{entry.archivedAt ? "Ripristina" : "Archivia"}</button>
        <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>Storico</button>
        {kind === "idea" && !entry.projectId && !entry.archivedAt && <button type="button" onClick={() => setConverting(true)}>Avvia un progetto</button>}
      </div>
    </>}
    {converting && <div className="bc-callout"><p>Creare un nuovo progetto da «{entry.title}»?</p>
      <div className="bc-actions"><button type="button" disabled={pending} onClick={() => void convert(entry)}>Conferma creazione</button>
        <button type="button" onClick={() => setConverting(false)}>Annulla</button></div></div>}
    {problem && <p role="alert">{problem}</p>}
    {showHistory && <section><h2>Versioni precedenti</h2>{log.error && <p role="alert">{log.error}</p>}
      {log.loading && <p role="status">Caricamento…</p>}
      {log.data?.length === 0 && <p>Questa è la prima versione della scheda.</p>}
      {log.data?.map(({ version, savedAt, snapshot }) => <details key={version}><summary>Versione {version} · {new Date(savedAt).toLocaleString("it-IT")}</summary><p>{snapshot.title}</p><p className="bc-prose">{snapshot.body}</p></details>)}</section>}
    {!editing && entry.taskId && <LinkedMaterials taskId={entry.taskId} />}
    {!editing && kind === "skill" && <RecordList kind="evidence" path="skills/evidence" fixed={{ parentId: entry.id }} />}
    {!editing && kind === "experience" && <RecordList kind="role" path="career/role" fixed={{ experienceId: entry.id }} />}
  </article>;
}
