
import { useState, type FormEvent } from "react";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { missionRequest, announceMissionChange, useMissionData } from "../missions/missionClient";

const settings = {
  season: {
    title: "Stagioni strategiche",
    details: { priorities: "Priorità desiderate", resources: "Risorse", availability: "Disponibilità dichiarata", constraints: "Vincoli e condizioni minime", observations: "Valutazione qualitativa" },
  },
  review: { title: "Revisioni", details: { observations: "Osservazioni", nextActions: "Prossime azioni" } },
  decision: {
    title: "Diario delle decisioni",
    details: { decision: "Decisione presa", expected: "Risultati attesi", observed: "Conseguenze osservate", context: "Contesto", reasons: "Motivazioni", alternatives: "Alternative", evidence: "Informazioni disponibili", assumptions: "Ipotesi", risks: "Rischi accettati", lessons: "Lezioni apprese" },
  },
};
export function Journal({ kind }: { kind: keyof typeof settings }) {
  const config = settings[kind];
  const [offset, setOffset] = useState(0);
  const records = useMissionData<{ items: StrategicRecord[]; hasMore: boolean }>(`/strategic/records?kind=${kind}&offset=${offset}`);
  const [item, setItem] = useState<StrategicRecord>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(fields: object, current?: StrategicRecord) {
    setBusy(true); setError("");
    try {
      await missionRequest(current ? `/strategic/records/${current.id}` : "/strategic/records", {
        method: current ? "PATCH" : "POST", body: JSON.stringify({ kind, version: current?.version, ...fields }),
      });
      setItem(undefined); setOffset(0); announceMissionChange();
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { title, ...fields } = Object.fromEntries(new FormData(form));
    const data = Object.fromEntries(Object.keys(config.details).map((key) => [key, ""]));
    if (await save({ title, data: { ...data, ...fields } }, item)) form.reset();
  }
  const input = (key: string) => String(item?.data[key] ?? "");
  return <section className="strat-surface">
    <h2>{config.title}</h2>
    <form className="strat-form" key={item?.id ?? "new"} onSubmit={(event) => void submit(event)}>
      <label>Titolo<input name="title" required defaultValue={item?.title} maxLength={160} /></label>
      {kind === "season" ? <>
        <label>Modalità<select name="mode" defaultValue={input("mode") || "Focus"}>{["Focus", "Balance", "Growth", "Recovery", "Transition", "Custom"].map((mode) => <option key={mode}>{mode}</option>)}</select></label>
        <label>Inizio<input type="date" name="from" required defaultValue={input("from")} /></label>
        <label>Fine<input type="date" name="to" required defaultValue={input("to")} /></label>
      </> : <label>Data<input type="date" name="date" required defaultValue={input("date")} /></label>}
      {kind === "review" && <>
        <label>Cadenza<select name="cadence" defaultValue={input("cadence") || "Settimanale"}>{["Settimanale", "Mensile", "Trimestrale", "Semestrale", "Annuale", "Personalizzata", "Straordinaria"].map((mode) => <option key={mode}>{mode}</option>)}</select></label>
        <label>Prossimo checkpoint<input type="date" name="next" defaultValue={input("next")} /></label>
      </>}
      {Object.entries(config.details).slice(0, 3).map(([key, label]) => <label key={key}>{label}<textarea name={key} required={key === "decision"} defaultValue={input(key)} /></label>)}
      {Object.entries(config.details).length > 3 && <details className="strat-wide"><summary>Altri dettagli</summary>{Object.entries(config.details).slice(3).map(([key, label]) => <label key={key}>{label}<textarea name={key} defaultValue={input(key)} /></label>)}</details>}
      <div className="strat-actions"><button disabled={busy}>Salva</button>{item && <button type="button" onClick={() => setItem(undefined)}>Annulla</button>}</div>
    </form>
    {(error || records.error) && <p role="alert">{error || records.error}</p>}
    <ul className="strat-list">{records.data?.items.map((entry) => <li key={entry.id}>
      <strong>{entry.title}</strong><small>{String(entry.data.date ?? entry.data.from)}{entry.data.to ? ` → ${entry.data.to}` : ""} · {entry.status === "archived" ? "Archiviato" : "Attivo"}</small>
      {entry.data.next ? <p>Checkpoint · {String(entry.data.next)}</p> : null}
      <details><summary>Consulta</summary><dl>{Object.entries(config.details).map(([key, label]) => entry.data[key] ? <div key={key}><dt>{label}</dt><dd className="strat-text">{String(entry.data[key])}</dd></div> : null)}</dl></details>
      {kind === "season" && <SeasonBalance from={String(entry.data.from)} to={String(entry.data.to)} />}
      <div className="strat-actions">
        <button type="button" onClick={() => setItem(entry)}>Modifica</button>
        <button type="button" disabled={busy} onClick={() => void save({ status: entry.status === "archived" ? "active" : "archived" }, entry)}>{entry.status === "archived" ? "Riattiva" : "Archivia"}</button>
      </div>
    </li>)}</ul>
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!records.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </section>;
}

function SeasonBalance({ from, to }: { from: string; to: string }) {
  const [open, setOpen] = useState(false);
  const result = useMissionData<{ occupiedMinutes: number; declaredMinutes: number | null; freeMinutes: number | null;
    conflicts: number; conflictsWithRest: number; frequencies: { taskId: string; title: string; windowStart: string; completed: number; required: number }[]; partialFrequencies: boolean }>(
    open ? `/strategic/balance?from=${from}&to=${to}` : null,
  );
  const data = result.data;
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Confronta col calendario</summary>
    {open && result.loading && <p role="status">Calcolo delle disponibilità…</p>}
    {open && result.error && <p role="alert">{result.error}</p>}
    {open && data && <>
      <p>Tempo occupato nel calendario · {data.occupiedMinutes} min</p>
      <p>Disponibilità dichiarata · {data.declaredMinutes === null ? "Non configurata" : `${data.declaredMinutes} min`}</p>
      <p>Residuo nelle fasce dichiarate · {data.freeMinutes === null ? "Non calcolabile" : `${data.freeMinutes} min`}</p>
      <p>Sovrapposizioni · {data.conflicts} nel calendario, {data.conflictsWithRest} con riposo o indisponibilità</p>
      <ul>{data.frequencies.map((item) => <li key={item.taskId + item.windowStart}>{item.title} · {item.windowStart} · {item.completed}/{item.required}</li>)}</ul>
      {data.partialFrequencies && <p>Prime 20 frequenze del periodo.</p>}
    </>}
  </details>;
}
