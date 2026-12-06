
import { useState, type FormEvent } from "react";
import type { EconomicPosition } from "../../../../packages/contracts/economic.js";
import { formatMoney } from "../economic/money";
import type { HorizonData, HorizonEntity, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";

const modes = { orbit: "Universo temporale", timeline: "Timeline", map: "Mappa strategica" } as const;
const types = { goal: "Obiettivo", project: "Progetto", milestone: "Traguardo" };
const states = { PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "Sospeso", COMPLETED: "Raggiunto" };
const relationLabels = { dependency: "Dipendenza", synergy: "Sinergia", conflict: "Conflitto" };
type Mode = keyof typeof modes;
const preference = "the-plan.strategic.horizon-mode";
function modePreference(): Mode {
  try {
    const value = localStorage.getItem(preference);
    if (value && Object.hasOwn(modes, value)) return value as Mode;
  } catch { /* optional preference */ }
  return "orbit";
}

export function Horizon({ initialEntity }: { initialEntity?: string }) {
  const request = useMissionData<HorizonData>("/strategic/horizon");
  const [mode, setMode] = useState(modePreference);
  const [area, setArea] = useState("");
  const [kind, setKind] = useState("");
  const [zoom, setZoom] = useState(0);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState(initialEntity);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const data = request.data;
  const item = data?.entities.find((entity) => entity.id === selected);
  const goals = data?.entities.filter((entity) => entity.kind === "goal") ?? [];
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
  const days = (target: string) => Math.round((Date.parse(target) - Date.parse(today)) / 86400000);
  const visible = data?.entities.filter((entity) =>
    (!area || (area === "none" ? !entity.areaIds.length : entity.areaIds.includes(area))) &&
    (!kind || entity.kind === kind) &&
    (!zoom || !entity.targetDate || Math.abs(days(entity.targetDate)) <= zoom),
  ) ?? [];
  const page = visible.slice(offset, offset + 18);

  function changeMode(value: Mode) {
    setMode(value);
    try { localStorage.setItem(preference, value); } catch { /* optional preference */ }
  }
  async function saveGoal(fields: object) {
    setError("");
    try {
      const row = await missionRequest<{ id: string }>(item ? `/strategic/goals/${item.id}` : "/strategic/goals", {
        method: item ? "PATCH" : "POST", body: JSON.stringify({ ...fields, revision: item?.revision }),
      });
      setSelected(row.id);
      setEditing(false);
      announceMissionChange();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); }
  }
  async function addLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError("");
    try {
      await missionRequest("/strategic/relations", {
        method: "POST", body: JSON.stringify({ from: selected, to: fields.get("to"), kind: fields.get("kind") }),
      });
      announceMissionChange();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Collegamento non riuscito."); }
  }
  function select(entity: HorizonEntity) { setSelected(entity.id); setEditing(false); }

  return <section className="strat-surface" aria-label="Orizzonte strategico">
    <div className="strat-actions"><h2>Life Horizon</h2><button type="button" onClick={() => { setSelected(undefined); setEditing(true); }}>Nuovo obiettivo</button></div>
    <div className="strat-actions" role="group" aria-label="Modalità Orizzonte">
      {Object.entries(modes).map(([id, label]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => changeMode(id as Mode)}>{label}</button>)}
    </div>
    <div className="strat-filters">
      <label>Area<select value={area} onChange={(event) => { setArea(event.target.value); setOffset(0); }}><option value="">Tutte</option><option value="none">Indipendenti</option>{data?.areas.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
      <label>Contenuto<select value={kind} onChange={(event) => { setKind(event.target.value); setOffset(0); }}><option value="">Tutti</option>{Object.entries(types).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Zoom<select value={zoom} onChange={(event) => { setZoom(Number(event.target.value)); setOffset(0); }}><option value="0">Intero orizzonte</option><option value="30">±30 giorni</option><option value="90">±90 giorni</option><option value="365">±1 anno</option></select></label>
    </div>
    {request.error && <p role="alert">{request.error}</p>}
    {error && <p role="alert">{error}</p>}
    {request.loading && !data && <p role="status">Caricamento…</p>}
    {data?.hasMore && <p>La panoramica mostra i primi 1.000 elementi.</p>}
    {data && !page.length && <p>Nessun elemento in questa vista.</p>}
    {initialEntity && selected === initialEntity && data && !item && <p>L’entità collegata non è nella panoramica corrente.</p>}
    {!!page.length && <HorizonScene mode={mode} page={page} relations={data?.relations ?? []} selected={selected} select={select} today={today} />}
    {visible.length > 18 && <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 18)}>Precedenti</button><button disabled={offset + 18 >= visible.length} onClick={() => setOffset(offset + 18)}>Successivi</button></div>}
    {editing && <GoalForm key={item?.id ?? "new"} item={item} areas={data?.areas ?? []} save={saveGoal} cancel={() => setEditing(false)} />}
    {!editing && item && <section className="strat-detail" aria-label="Elemento selezionato">
      <h3>{item.title}</h3>
      <p>{types[item.kind]} · {states[item.status as keyof typeof states] ?? item.status} · {item.targetDate ?? "Senza data"}</p>
      <p>{item.areaIds.map((id) => data?.areas.find((entry) => entry.id === id)?.title ?? id).join(" · ") || "Indipendente"}</p>
      <div className="strat-actions">
        {item.kind === "goal" && <button type="button" onClick={() => setEditing(true)}>Modifica obiettivo</button>}
        {item.areaIds[0] && <a href={`#/settori/${item.areaIds[0]}?entity=${item.kind === "milestone" ? "milestones" : item.kind + "s"}&id=${item.id}`}>Apri nell’area ↗</a>}
        {item.kind === "goal" && <a href={`#/mission/new?goal=${item.id}`}>Nuova missione ↗</a>}
      </div>
      {item.kind === "goal" && <>
        <ul>{data?.relations.filter((link) => link.from === item.id || link.to === item.id).map((link) => {
          const other = goals.find((entry) => entry.id === (link.from === item.id ? link.to : link.from));
          return other && <li key={`${link.from}-${link.to}-${link.kind}`}>
            {relationLabels[link.kind]}{link.kind === "dependency" ? (link.from === item.id ? " verso " : " da ") : " con "}
            <button type="button" onClick={() => select(other)}>{other.title}</button>
          </li>;
        })}</ul>
        <details><summary>Collega un obiettivo</summary>
          <form className="strat-form" onSubmit={(event) => void addLink(event)}>
            <label>Relazione<select name="kind">{Object.entries(relationLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label>Obiettivo collegato<select name="to" required><option value="">Seleziona</option>{goals.filter((goal) => goal.id !== item.id).map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
            <button>Salva relazione</button>
          </form>
        </details>
        <Indicators key={item.id} goalId={item.id} />
      </>}
    </section>}
  </section>;
}

function HorizonScene({ mode, page, relations, selected, select, today }: {
  mode: Mode; page: HorizonEntity[]; relations: HorizonData["relations"]; selected?: string; select: (item: HorizonEntity) => void; today: string;
}) {
  const groups = [
    { label: "Passato", test: (delta: number) => delta < 0 },
    { label: "Entro 30 giorni", test: (delta: number) => delta >= 0 && delta <= 30 },
    { label: "Entro un anno", test: (delta: number) => delta > 30 && delta <= 365 },
    { label: "Oltre un anno", test: (delta: number) => delta > 365 },
  ];
  const node = (item: HorizonEntity) => <button type="button" title={item.title} aria-pressed={selected === item.id} onClick={() => select(item)}><span>{item.title}</span><small>{types[item.kind]}</small></button>;
  if (mode === "timeline") return <ol className="strat-timeline">{page.map((item) => <li key={item.id}><span>{item.targetDate ?? "Senza data"}</span>{node(item)}</li>)}</ol>;
  if (mode === "orbit") return <div className="strat-orbits">
    <div className="strat-present">Presente <time>{today}</time></div>
    {groups.map((group) => <div className="strat-orbit" key={group.label}>
      <strong>{group.label}</strong><div>{page.filter((item) => item.targetDate && group.test((Date.parse(item.targetDate) - Date.parse(today)) / 86400000)).map((item) => <span key={item.id}>{node(item)}</span>)}</div>
    </div>)}
    <div className="strat-orbit"><strong>Senza data</strong><div>{page.filter((item) => !item.targetDate).map((item) => <span key={item.id}>{node(item)}</span>)}</div></div>
  </div>;
  const points = page.map((item, index) => ({ item, x: (index % 3 + 0.5) * 100 / 3, y: (Math.floor(index / 3) + 0.5) * 100 / Math.ceil(page.length / 3) }));
  const edges = [...relations, ...page.flatMap((item) => item.parentIds.map((parent) => ({ from: parent, to: item.id, kind: "hierarchy" })))];
  return <div className="strat-map" style={{ minHeight: Math.max(220, Math.ceil(page.length / 3) * 82) }}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {edges.map((line) => {
        const a = points.find((p) => p.item.id === line.from), b = points.find((p) => p.item.id === line.to);
        return a && b && <line key={`${line.from}-${line.to}-${line.kind}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-kind={line.kind} />;
      })}
    </svg>
    {points.map(({ item, x, y }) => <div key={item.id} style={{ left: `${x}%`, top: `${y}%` }}>{node(item)}</div>)}
  </div>;
}

function GoalForm({ item, areas, save, cancel }: {
  item?: HorizonEntity; areas: HorizonData["areas"]; save: (fields: object) => Promise<void>; cancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try { await save({ title: fields.get("title"), targetDate: fields.get("date") || null, status: fields.get("status"), areaIds: fields.getAll("area") }); }
    finally { setBusy(false); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    <h3>{item ? "Modifica obiettivo" : "Nuovo obiettivo"}</h3>
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Data obiettivo<input name="date" type="date" defaultValue={item?.targetDate ?? ""} /></label>
    <label>Stato<select name="status" defaultValue={item?.status}>{Object.entries(states).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <fieldset className="strat-wide"><legend>Aree (facoltative)</legend>{areas.map((area) => <label key={area.id}><input type="checkbox" name="area" value={area.id} defaultChecked={item?.areaIds.includes(area.id)} /> {area.title}</label>)}</fieldset>
    <div className="strat-actions"><button disabled={busy}>Salva obiettivo</button><button type="button" onClick={cancel}>Annulla</button></div>
  </form>;
}

const indicatorModes = { quantitative: "Quantitativo", qualitative: "Qualitativo", milestones: "Traguardi", frequency: "Costanza" };
function Indicators({ goalId }: { goalId: string }) {
  const [open, setOpen] = useState(false);
  const list = useMissionData<{ items: StrategicRecord[]; hasMore: boolean }>(open ? `/strategic/records?kind=indicator&goalId=${goalId}` : null);
  const progress = useMissionData<{ milestones: { total: number; completed: number }; frequencies: { taskId: string; title: string; completed: number; required: number }[]; partial: boolean }>(open ? `/strategic/goals/${goalId}/progress` : null);
  const savings = useMissionData<EconomicPosition | null>(open ? `/economic/goal/${goalId}/savings` : null);
  const [mode, setMode] = useState("quantitative");
  const [editing, setEditing] = useState<StrategicRecord>();
  const [historyId, setHistoryId] = useState<string>();
  const history = useMissionData<{ version: number; snapshot: StrategicRecord }[]>(historyId ? `/strategic/records/${historyId}/history` : null);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    try {
      await missionRequest(editing ? `/strategic/records/${editing.id}` : "/strategic/records", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify({ kind: "indicator", goalId, version: editing?.version, title: fields.get("title"), data: {
          mode, observation: fields.get("observation"), unit: fields.get("unit"),
          initial: Number(fields.get("initial")), current: Number(fields.get("current")), target: Number(fields.get("target")),
        } }),
      });
      setError("");
      setEditing(undefined);
      form.reset();
      announceMissionChange();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); }
  }
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Indicatori</summary>
    {open && <>
      {(list.error || progress.error || error) && <p role="alert">{list.error || progress.error || error}</p>}
      {savings.error && <p role="alert">{savings.error}</p>}
      {savings.data && <p><strong>{savings.data.title}</strong> · {formatMoney(savings.data.cents)} / {formatMoney(savings.data.targetCents)} · Dati dall’Economic Center</p>}
      <ul className="strat-list">{list.data?.items.map((entry) => <li key={entry.id}>
        <strong>{entry.title}</strong>
        {entry.data.mode === "qualitative" && <p>{String(entry.data.observation)}</p>}
        {entry.data.mode === "quantitative" && <p>{String(entry.data.initial)} → {String(entry.data.current)} / {String(entry.data.target)} {String(entry.data.unit)}</p>}
        {entry.data.mode === "milestones" && <p>{progress.data?.milestones.total ? `${progress.data.milestones.completed} / ${progress.data.milestones.total} traguardi completati` : "Traguardi non disponibili"}</p>}
        {entry.data.mode === "frequency" && <div>{progress.data?.frequencies.length ? progress.data.frequencies.map((row) => <p key={row.taskId}>{row.title} · {row.completed}/{row.required} questa settimana</p>) : "Nessuna frequenza registrata per la settimana."}{progress.data?.partial && <p>Risultato parziale, prime 50 missioni collegate.</p>}</div>}
        <div className="strat-actions"><button type="button" onClick={() => { setEditing(entry); setMode(String(entry.data.mode)); }}>Modifica</button><button type="button" onClick={() => setHistoryId(historyId === entry.id ? undefined : entry.id)}>Storico</button></div>
        {historyId === entry.id && <ol>{history.data?.map((row) => <li key={row.version}>V{row.version} · {row.snapshot.title}{row.snapshot.data.current !== undefined ? ` · ${row.snapshot.data.current} ${row.snapshot.data.unit}` : row.snapshot.data.observation ? ` · ${row.snapshot.data.observation}` : ""}</li>)}</ol>}
      </li>)}</ul>
      <form key={editing?.id ?? "new"} className="strat-form" onSubmit={(event) => void submit(event)}>
        <label>Titolo<input name="title" required defaultValue={editing?.title} /></label>
        <label>Tipo<select value={mode} onChange={(event) => setMode(event.target.value)}>{Object.entries(indicatorModes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        {mode === "quantitative" && <>
          {Object.entries({ initial: "Iniziale", current: "Corrente", target: "Obiettivo" }).map(([key, label]) => <label key={key}>{label}<input required type="number" step="any" name={key} defaultValue={editing?.data[key] === undefined ? undefined : Number(editing.data[key])} /></label>)}
          <label>Unità<input required name="unit" maxLength={30} defaultValue={editing?.data.unit === undefined ? undefined : String(editing.data.unit)} /></label>
        </>}
        {mode === "qualitative" && <label>Osservazione<textarea name="observation" required defaultValue={editing?.data.observation === undefined ? undefined : String(editing.data.observation)} /></label>}
        <button>{editing ? "Salva rilevazione" : "Aggiungi indicatore"}</button>
        {editing && <button type="button" onClick={() => setEditing(undefined)}>Annulla</button>}
      </form>
    </>}
  </details>;
}
