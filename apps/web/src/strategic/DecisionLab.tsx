
import { useState, type FormEvent } from "react";
import type { DecisionDossier, DecisionDossierInput } from "../../../../packages/contracts/decision-lab.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { DecisionMatrixEditor } from "./DecisionMatrixEditor";
import { DecisionMethods, methods } from "./DecisionMethods";
import { DecisionResults } from "./DecisionResults";
import { DecisionRisks } from "./DecisionRisks";
import { blankDossier, optionsOf, RecordPicker, SelectField, TextField } from "./decisionFields";
import { DossierOutcomeView } from "./Reviews";
import "./decision.css";

type DossierRecord = StrategicRecord<DecisionDossier>;
type Page<T> = { items: T[]; hasMore: boolean };
const dossierFields = { description: "Descrizione", problem: "Problema", context: "Contesto", objectives: "Obiettivi", constraints: "Vincoli",
  evidence: "Informazioni disponibili", unknowns: "Informazioni mancanti", assumptions: "Ipotesi", consequences: "Conseguenze strategiche" };

export function DecisionLab() {
  const [offset, setOffset] = useState(0);
  const records = useMissionData<Page<DossierRecord>>(`/strategic/records?kind=dossier&offset=${offset}`);
  const [active, setActive] = useState<{ record?: DossierRecord; duplicate?: boolean; key: number }>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function archive(record: DossierRecord) {
    setBusy(true); setError("");
    try {
      await missionRequest(`/strategic/records/${record.id}`, { method: "PATCH", body: JSON.stringify({
        version: record.version, status: record.status === "archived" ? "active" : "archived",
      }) });
      setNotice(record.status === "archived" ? "Dossier riattivato." : "Dossier archiviato.");
      announceMissionChange();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  async function register(record: DossierRecord) {
    setBusy(true); setError("");
    try {
      const entry = await missionRequest<StrategicRecord>("/strategic/decision-journal/from-dossier", { method: "POST", body: JSON.stringify({ dossierId: record.id, version: record.version }) });
      setNotice(`Voce creata nel diario delle decisioni: «${entry.title}». Completala dalla sezione Decisioni.`);
      announceMissionChange();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  function show(record?: DossierRecord, duplicate = false) {
    setNotice("");
    setActive((previous) => ({ record, duplicate, key: (previous?.key ?? 0) + 1 }));
  }
  return <section className="strat-surface">
    <div className="strat-actions"><h2>Strategic Decision Lab</h2>{!active && <button type="button" onClick={() => show()}>Nuovo dossier o analisi</button>}</div>
    {active && <DossierForm key={active.key} initial={active.record} duplicate={active.duplicate} close={() => setActive(undefined)} saved={() => {
      setActive(undefined); setOffset(0); setNotice("Dossier salvato."); announceMissionChange();
    }} />}
    {notice && <p role="status">{notice}</p>}
    {(error || records.error) && <p role="alert">{error || records.error}</p>}
    {records.loading && <p role="status">Caricamento dossier…</p>}
    {!records.loading && !records.data?.items.length && <p>Nessun dossier disponibile.</p>}
    <ul className="strat-list">{records.data?.items.map((item) => <li key={item.id}>
      <strong>{item.title}</strong><small>V{item.version} · {item.data.mode === "quick" ? "Analisi rapida" : "Dossier avanzato"}{item.status === "archived" && " · Archiviato"}</small>
      <details><summary>Consulta dossier</summary>
        <DossierNarrative data={item.data} />
        <DecisionResults data={item.data} />
      </details>
      <DossierOutcomeView id={item.id} version={item.version} />
      <DossierHistory id={item.id} />
      <div className="strat-actions">
        <button type="button" disabled={Boolean(active)} onClick={() => show(item)}>Modifica dossier</button>
        <button type="button" disabled={Boolean(active)} onClick={() => show(item, true)}>Duplica dossier</button>
        <button type="button" disabled={busy || Boolean(active)} onClick={() => void register(item)}>Registra nel diario</button>
        <button type="button" disabled={busy || Boolean(active)} onClick={() => void archive(item)}>{item.status === "archived" ? "Riattiva dossier" : "Archivia dossier"}</button>
      </div>
    </li>)}</ul>
    <div className="strat-actions">
      <button type="button" disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Dossier precedenti</button>
      <button type="button" disabled={!records.data?.hasMore} onClick={() => setOffset(offset + 50)}>Dossier successivi</button>
    </div>
  </section>;
}

function DossierNarrative({ data }: { data: DecisionDossierInput }) {
  return <div className="decision-flow">{(Object.entries(dossierFields) as [keyof typeof dossierFields, string][]).map(([field, label]) => data[field] &&
    <p key={field} className="strat-text"><strong>{label}</strong> · {data[field]}</p>)}
    {data.journal && <a href={`#/strategy?section=decision&record=${data.journal.id}&version=${data.journal.version}`}>Consulta il diario · V{data.journal.version}</a>}
  </div>;
}

function DossierHistory({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [before, setBefore] = useState<number>();
  const history = useMissionData<{ version: number; snapshot: { title: string; status: string; data: DecisionDossier }; createdAt: string }[]>(
    open ? `/strategic/records/${id}/history${before ? `?before=${before}` : ""}` : null,
  );
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Storico del dossier</summary>
    {history.error && <p role="alert">{history.error}</p>}
    {history.data?.map((row) => <details key={row.version}><summary>V{row.version} · {row.snapshot.title} · {new Date(row.createdAt).toLocaleString("it-IT", { timeZone: "Europe/Rome" })}</summary>
      <DossierNarrative data={row.snapshot.data} /><DecisionResults data={row.snapshot.data} />
    </details>)}
    {before && <button type="button" onClick={() => setBefore(undefined)}>Ultime versioni</button>}
    {history.data?.length === 50 && <button type="button" onClick={() => setBefore(history.data?.at(-1)?.version)}>Versioni precedenti</button>}
  </details>;
}

const modes = { quick: "Analisi rapida", advanced: "Dossier avanzato" };
function DossierForm({ initial, duplicate, close, saved }: { initial?: DossierRecord; duplicate?: boolean; close: () => void; saved: () => void }) {
  const [draft, setDraft] = useState<DecisionDossierInput>(() => {
    if (!initial) return blankDossier();
    const { result, engineVersion, ...input } = initial.data;
    void result; void engineVersion;
    return input;
  });
  const [title, setTitle] = useState(initial ? (duplicate ? initial.title.slice(0, 152) + " (copia)" : initial.title) : "");
  const [tool, setTool] = useState<keyof typeof methods | "matrix" | "risks">("matrix");
  const [review, setReview] = useState<DecisionDossier>();
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [journalSearch, setJournalSearch] = useState("");
  const [journalOpen, setJournalOpen] = useState(false);
  const scenarios = useMissionData<Page<StrategicRecord>>(draft.alternatives.length && (draft.mode === "advanced" || tool === "matrix")
    ? `/strategic/records?kind=scenario&summary=1&search=${encodeURIComponent(search)}` : null);
  const journal = useMissionData<Page<StrategicRecord>>(journalOpen ? `/strategic/records?kind=decision&summary=1&search=${encodeURIComponent(journalSearch)}` : null);
  function update(patch: Partial<DecisionDossierInput>) {
    setDraft((current) => ({ ...current, ...patch })); setReview(undefined); setDirty(true);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const persist = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save";
    const current = duplicate ? undefined : initial;
    setError(""); setBusy(true);
    try {
      if (persist) {
        await missionRequest(current ? `/strategic/records/${current.id}` : "/strategic/records", {
          method: current ? "PATCH" : "POST", body: JSON.stringify({ kind: "dossier", title, version: current?.version, data: draft }),
        });
        saved();
      } else {
        setReview(await missionRequest<DecisionDossier>("/strategic/decision-lab/evaluate", { method: "POST", body: JSON.stringify(draft) }));
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  const editing = initial && !duplicate;
  return <form className="decision-lab-panel" onSubmit={(event) => void submit(event)}>
    <h3>{editing ? `Modifica dossier · V${initial.version}` : "Nuova analisi decisionale"}</h3>
    <fieldset className="decision-flow" disabled={busy}>
      <div className="decision-grid">
        <TextField label="Titolo del dossier" required value={title} set={(value) => { setTitle(value); setDirty(true); }} />
        <SelectField label="Modalità di analisi" value={draft.mode} options={optionsOf(modes)} set={(mode) => update({ mode })} />
      </div>
      {(draft.mode === "advanced" || draft.description) && <details><summary>Contesto e obiettivi</summary><div className="decision-grid">
        {(Object.entries(dossierFields) as [keyof typeof dossierFields, string][]).map(([key, label]) => <TextField key={key} label={label}
          value={draft[key]} long set={(value) => update({ [key]: value })} />)}
      </div></details>}
      {draft.mode === "quick" && <SelectField label="Strumento" value={tool} options={optionsOf({ matrix: "Confronto delle alternative", risks: "Risk Intelligence", ...methods })} set={setTool} />}
      {(draft.mode === "advanced" || tool === "matrix") && <>
        {draft.alternatives.length > 0 && <TextField label="Cerca scenari per titolo" value={search} set={setSearch} />}
        {scenarios.error && <p role="alert">{scenarios.error}</p>}
        {scenarios.data?.hasMore && <small>Affina la ricerca per trovare altri scenari.</small>}
        <DecisionMatrixEditor draft={draft} update={update} scenarios={scenarios.data?.items ?? []} />
      </>}
      {(draft.mode === "advanced" || tool === "risks") && <DecisionRisks draft={draft} update={update} />}
      {draft.mode === "quick" && tool !== "matrix" && tool !== "risks" && <DecisionMethods method={tool} draft={draft} update={update} />}
      {draft.mode === "advanced" && (Object.entries(methods) as [keyof typeof methods, string][]).map(([id, label]) =>
        <details key={id}><summary>{label}</summary><DecisionMethods method={id} draft={draft} update={update} /></details>)}
      <section className="decision-group">
        <h4>Conclusione e rivalutazione</h4>
        <TextField label="Conclusione" value={draft.conclusion} long set={(conclusion) => update({ conclusion })} />
        {draft.mode === "advanced" && <>
          <TextField label="Decisione presa" value={draft.decision} long set={(decision) => update({ decision })} />
          <TextField label="Quando rivalutare" value={draft.revisit} set={(revisit) => update({ revisit })} />
          <details onToggle={(event) => setJournalOpen(event.currentTarget.open)}><summary>Collega il diario delle decisioni</summary>
            <TextField label="Cerca nel diario" value={journalSearch} set={setJournalSearch} />
            <RecordPicker kind="decision" label="Voce del diario" value={draft.journal} set={(value) => update({ journal: value })} records={journal.data?.items ?? []} />
          </details>
        </>}
      </section>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="strat-actions">
      <button value="preview" type="submit" disabled={busy}>Calcola analisi</button>
      <button value="save" type="submit" disabled={busy}>Salva dossier</button>
      <button type="button" disabled={busy} onClick={() => { if (!dirty || window.confirm("Scartare le modifiche a questo dossier?")) close(); }}>Chiudi editor</button>
    </div>
    {review && <DecisionResults data={review} />}
  </form>;
}
