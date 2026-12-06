import { useState, type FormEvent } from "react";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { DecisionCondition } from "../../../../packages/contracts/decision-lab.js";
import type { DecisionJournalData, RecordLinks } from "../../../../packages/contracts/strategic-life.js";
import { missionRequest, announceMissionChange, useMissionData } from "../missions/missionClient";
import { ConditionEditor } from "./lifeFields";
import { message, romeToday } from "./lifeLabels";
import { DossierOutcomeView } from "./Reviews";

const details = { context: "Contesto", reasons: "Motivazioni", alternatives: "Alternative", evidence: "Informazioni disponibili", assumptions: "Ipotesi",
  risks: "Rischi accettati", expected: "Risultati attesi", observed: "Conseguenze osservate", lessons: "Lezioni apprese" } as const;
const outcomes = { pending: "Ancora da vedere", "as-expected": "Come previsto", partial: "In parte come previsto", different: "Diverso dal previsto", unknown: "Non so dire" } as const;
type Stored = StrategicRecord & { data: Partial<DecisionJournalData> };

/** The decision journal. Seasons and reviews now have their own sections. */
export function Journal() {
  const [offset, setOffset] = useState(0);
  const records = useMissionData<{ items: Stored[]; hasMore: boolean }>(`/strategic/records?kind=decision&offset=${offset}`);
  const [item, setItem] = useState<Stored>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [conditions, setConditions] = useState<DecisionCondition[]>([]);
  async function save(fields: object, current?: Stored) {
    setBusy(true); setError("");
    try {
      await missionRequest(current ? `/strategic/records/${current.id}` : "/strategic/records", { method: current ? "PATCH" : "POST", body: JSON.stringify({ kind: "decision", version: current?.version, ...fields }) });
      setItem(undefined); setOffset(0); announceMissionChange();
      return true;
    } catch (reason) { setError(message(reason, "Salvataggio non riuscito.")); return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const { title, expectedAt, outcomeStatus, ...rest } = fields;
    const data = { ...Object.fromEntries(Object.keys(details).map((key) => [key, ""])), ...rest, expectedAt: expectedAt || null, outcomeStatus, dossier: item?.data.dossier ?? null, reevaluation: conditions };
    if (await save({ title, data }, item)) { form.reset(); setConditions([]); }
  }
  const input = (key: string) => String((item?.data as Record<string, unknown> | undefined)?.[key] ?? "");
  return <section className="strat-surface" aria-label="Diario delle decisioni">
    <h2>Diario delle decisioni</h2>
    <p><small>Ogni voce conserva ciò che sapevi e volevi quando hai deciso. Cambiare idea dopo non riscrive il passato: aggiungi l’esito osservato e le lezioni.</small></p>
    <form className="strat-form" key={item?.id ?? "new"} onSubmit={(event) => void submit(event)}>
      <label>Titolo<input name="title" required defaultValue={item?.title} maxLength={160} /></label>
      <label>Data<input type="date" name="date" required defaultValue={input("date") || romeToday()} /></label>
      <label className="strat-wide">Decisione presa<textarea name="decision" required defaultValue={input("decision")} /></label>
      <label>Esito atteso entro<input type="date" name="expectedAt" defaultValue={input("expectedAt")} /></label>
      <label>Esito osservato<select name="outcomeStatus" defaultValue={input("outcomeStatus") || "pending"}>{Object.entries(outcomes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {(["reasons", "expected", "observed"] as const).map((key) => <label key={key} className="strat-wide">{details[key]}<textarea name={key} defaultValue={input(key)} /></label>)}
      <details className="strat-wide"><summary>Altri dettagli</summary>{(["context", "alternatives", "evidence", "assumptions", "risks", "lessons"] as const).map((key) => <label key={key}>{details[key]}<textarea name={key} defaultValue={input(key)} /></label>)}</details>
      <ConditionEditor key={item?.id ?? "new"} value={conditions} onChange={setConditions} legend="Quando rivalutare questa decisione" />
      <div className="strat-actions strat-wide"><button disabled={busy}>Salva</button>{item && <button type="button" onClick={() => { setItem(undefined); setConditions([]); }}>Annulla</button>}</div>
    </form>
    {(error || records.error) && <p role="alert">{error || records.error}</p>}
    <ul className="strat-list">{records.data?.items.map((entry) => <li key={entry.id}>
      <strong>{entry.title}</strong>
      <small>{String(entry.data.date ?? "")} · {outcomes[entry.data.outcomeStatus ?? "pending"]}{entry.data.expectedAt ? ` · esito atteso entro ${entry.data.expectedAt}` : ""} · {entry.status === "archived" ? "Archiviata" : "Attiva"}</small>
      <p className="strat-text">{entry.data.decision}</p>
      <details><summary>Consulta</summary><dl>{Object.entries(details).map(([key, label]) => (entry.data as Record<string, unknown>)[key] ? <div key={key}><dt>{label}</dt><dd className="strat-text">{String((entry.data as Record<string, unknown>)[key])}</dd></div> : null)}</dl>
        {!!entry.data.reevaluation?.length && <p><small>{entry.data.reevaluation.length} condizioni di rivalutazione</small></p>}
        <Links id={entry.id} version={entry.version} />
        {entry.data.dossier && <p>Dossier collegato · V{entry.data.dossier.version} <a href="#/strategy?section=lab">Apri Decision Lab ↗</a> <DossierOutcomeView id={entry.data.dossier.id} version={entry.data.dossier.version} /></p>}
      </details>
      <div className="strat-actions">
        <button type="button" onClick={() => { setItem(entry); setConditions(entry.data.reevaluation ?? []); }}>Modifica</button>
        <button type="button" disabled={busy} onClick={() => void save({ status: entry.status === "archived" ? "active" : "archived" }, entry)}>{entry.status === "archived" ? "Riattiva" : "Archivia"}</button>
      </div>
    </li>)}</ul>
    {records.data && !records.data.items.length && <p>Nessuna decisione registrata.</p>}
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!records.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </section>;
}

function Links({ id, version }: { id: string; version: number }) {
  const links = useMissionData<RecordLinks>(`/strategic/records/${id}/links?version=${version}`);
  const rows = [...(links.data?.outbound ?? []), ...(links.data?.inbound ?? [])];
  return rows.length ? <ul aria-label="Collegamenti">{rows.map((row) => <li key={row.role + row.id + row.version}><small>{row.role} · {row.kind} · {row.title} (V{row.version})</small></li>)}</ul> : null;
}
