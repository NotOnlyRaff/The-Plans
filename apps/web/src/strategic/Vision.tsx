
import { useState, type FormEvent } from "react";
import type { HorizonData, StrategicRecord, VisionData } from "../../../../packages/contracts/strategic.js";
import { missionRequest, useMissionData, announceMissionChange } from "../missions/missionClient";
import { principles } from "../cosmic/principles";

const categories = { vision: "Visione", value: "Valore", principle: "Principio", aspiration: "Aspirazione",
  direction: "Direzione", priority: "Priorità", constraint: "Condizione o vincolo" };
const horizons = { "1m": "1 mese", "3m": "3 mesi", "6m": "6 mesi", "1y": "1 anno", "3y": "3 anni", "5y": "5 anni", custom: "Personalizzato" };
const states = { active: "Attivo", paused: "Sospeso", archived: "Archiviato" };

export function Vision() {
  const [offset, setOffset] = useState(0);
  const records = useMissionData<{ items: StrategicRecord<VisionData>[]; hasMore: boolean }>(`/strategic/records?kind=vision&offset=${offset}`);
  const [editing, setEditing] = useState<StrategicRecord<VisionData> | "new">("new");
  const [historyId, setHistoryId] = useState<string>();
  const history = useMissionData<{ version: number; snapshot: StrategicRecord<VisionData> }[]>(historyId ? `/strategic/records/${historyId}/history` : null);
  const [notice, setNotice] = useState("");
  const horizon = useMissionData<HorizonData>("/strategic/horizon");
  const goals = horizon.data?.entities.filter((entity) => entity.kind === "goal") ?? [];
  const [busy, setBusy] = useState(false);

  async function save(fields: object, record?: StrategicRecord<VisionData>) {
    setBusy(true);
    setNotice("");
    try {
      await missionRequest(record ? `/strategic/records/${record.id}` : "/strategic/records", {
        method: record ? "PATCH" : "POST", body: JSON.stringify({ kind: "vision", version: record?.version, ...fields }),
      });
      setEditing("new");
      setOffset(0);
      announceMissionChange();
      setNotice("Salvato.");
      return true;
    } catch (error) {
      setNotice(String(error instanceof Error ? error.message : error));
      return false;
    } finally { setBusy(false); }
  }
  return <section className="strat-surface" aria-label="Visione personale">
    <h2>Visione personale</h2>
    <details><summary>Principi del Reattore</summary>{principles.map((item) => <details key={item.id}><summary>{item.title}</summary><p className="strat-text">{item.text}</p></details>)}</details>
    <VisionForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? undefined : editing} goals={goals} busy={busy} save={save} cancel={() => setEditing("new")} />
    {notice && <p role="status">{notice}</p>}
    {records.error && <p role="alert">{records.error}</p>}
    {records.loading && <p role="status">Caricamento…</p>}
    <ul className="strat-list">{records.data?.items.map((entry) => <li key={entry.id}>
      <strong>{entry.title}</strong><small>{categories[entry.data.category]} · {states[entry.status]}</small>
      <p className="strat-text">{entry.data.text}</p>
      <small>{entry.data.time.kind === "open" ? "Orizzonte indefinito" : entry.data.time.kind === "date" ? entry.data.time.date : `${entry.data.time.from} → ${entry.data.time.to}`}</small>
      {!!entry.data.goalIds?.length && <small>Orienta: {entry.data.goalIds.map((id) => goals.find((goal) => goal.id === id)?.title ?? "obiettivo non nella panoramica").join(" · ")}</small>}
      <div className="strat-actions">
        <button type="button" onClick={() => setEditing(entry)}>Modifica</button>
        {entry.status === "active" && <button type="button" disabled={busy} onClick={() => void save({ status: "paused" }, entry)}>Sospendi</button>}
        {entry.status === "active" || entry.status === "paused"
          ? <button type="button" disabled={busy} onClick={() => void save({ status: "archived" }, entry)}>Archivia</button> : null}
        {entry.status !== "active" && <button type="button" disabled={busy} onClick={() => void save({ status: "active" }, entry)}>Riattiva</button>}
        <button type="button" aria-expanded={historyId === entry.id} onClick={() => setHistoryId(historyId === entry.id ? undefined : entry.id)}>Storico</button>
      </div>
      {historyId === entry.id && <div>{history.error && <p role="alert">{history.error}</p>}
        <ol>{history.data?.map((row) => <li key={row.version}>V{row.version} · {states[row.snapshot.status]} · {row.snapshot.title}<p className="strat-text">{row.snapshot.data.text}</p></li>)}</ol>
      </div>}
    </li>)}</ul>
    <div className="strat-actions">
      <button type="button" disabled={!offset} onClick={() => setOffset(offset - 50)}>Precedenti</button>
      <button type="button" disabled={!records.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button>
    </div>
  </section>;
}
function VisionForm({ item, goals, busy, save, cancel }: {
  item?: StrategicRecord<VisionData>; goals: HorizonData["entities"]; busy: boolean;
  save: (fields: object, item?: StrategicRecord<VisionData>) => Promise<boolean>; cancel: () => void;
}) {
  const [time, setTime] = useState(item?.data.time.kind ?? "open");
  const period = item?.data.time.kind === "period" ? item.data.time : undefined;
  const [horizon, setHorizon] = useState(period?.horizon ?? "1m");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const saved = await save({ title: fields.get("title"), data: {
      category: fields.get("category"), text: fields.get("text"),
      time: { kind: time, date: fields.get("date"), from: fields.get("from"), to: fields.get("to"), horizon },
      goalIds: fields.getAll("goalIds"),
    } }, item);
    if (saved && !item) { form.reset(); setTime("open"); setHorizon("1m"); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    <h3>{item ? "Modifica" : "Nuova voce"}</h3>
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Categoria<select name="category" defaultValue={item?.data.category}>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
    <label className="strat-wide">Testo<textarea name="text" rows={3} maxLength={8000} defaultValue={item?.data.text} /></label>
    <label>Orizzonte<select value={time} onChange={(event) => setTime(event.target.value as VisionData["time"]["kind"])}>
      <option value="open">Indefinito</option><option value="date">Data precisa</option><option value="period">Periodo indicativo</option>
    </select></label>
    {time === "date" && <label>Data<input name="date" type="date" required defaultValue={item?.data.time.kind === "date" ? item.data.time.date : undefined} /></label>}
    {time === "period" && <>
      <label>Durata<select value={horizon} onChange={(event) => setHorizon(event.target.value as keyof typeof horizons)}>{Object.entries(horizons).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Inizio<input type="date" name="from" required defaultValue={period?.from} /></label>
      {horizon === "custom" && <label>Fine<input type="date" name="to" required defaultValue={period?.to} /></label>}
    </>}
    {!!goals.length && <label className="strat-wide">Obiettivi orientati da questa voce (facoltativo)<select name="goalIds" multiple size={Math.min(5, goals.length)} defaultValue={item?.data.goalIds ?? []}>
      {goals.filter((goal) => goal.status !== "ARCHIVED" || item?.data.goalIds?.includes(goal.id)).map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
    </select><small>Collegamento, non copia: l’obiettivo resta uno solo.</small></label>}
    <div className="strat-actions strat-wide"><button disabled={busy}>{item ? "Salva modifiche" : "Aggiungi alla visione"}</button>{item && <button type="button" onClick={cancel}>Annulla</button>}</div>
  </form>;
}
