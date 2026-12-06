
import { useState, type FormEvent } from "react";
import type { HorizonData, HorizonEntity } from "../../../../packages/contracts/strategic.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { GoalLife } from "./GoalLife";
import { goalHorizons, goalStates, goalTiming } from "./lifeLabels";

const modes = { orbit: "Universo temporale", timeline: "Timeline", map: "Mappa strategica" } as const;
const types = { goal: "Obiettivo", project: "Progetto", milestone: "Traguardo" };
const states = goalStates;
const editableStates = ["PLANNED", "ACTIVE", "PAUSED", "COMPLETED"] as const;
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
  const [archived, setArchived] = useState(false);
  const request = useMissionData<HorizonData>(`/strategic/horizon${archived ? "?archived=1" : ""}`);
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
  function select(entity: HorizonEntity) { setSelected(entity.id); setEditing(false); }

  return <section className="strat-surface" aria-label="Orizzonte strategico">
    <div className="strat-actions"><h2>Life Horizon</h2><button type="button" onClick={() => { setSelected(undefined); setEditing(true); }}>Nuovo obiettivo</button></div>
    <div className="strat-actions" role="group" aria-label="Modalità Orizzonte">
      {Object.entries(modes).map(([id, label]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => changeMode(id as Mode)}>{label}</button>)}
    </div>
    <div className="strat-filters">
      <label>Area<select value={area} onChange={(event) => { setArea(event.target.value); setOffset(0); }}><option value="">Tutte</option><option value="none">Indipendenti</option>{data?.areas.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></label>
      <label>Contenuto<select value={kind} onChange={(event) => { setKind(event.target.value); setOffset(0); }}><option value="">Tutti</option>{Object.entries(types).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label className="strat-check"><input type="checkbox" checked={archived} onChange={(event) => { setArchived(event.target.checked); setOffset(0); }} /> Mostra obiettivi archiviati</label>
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
      <p>{types[item.kind]} · {states[item.status as keyof typeof states] ?? item.status} · {item.kind === "goal" ? goalTiming(item) : item.targetDate ?? "Senza data"}</p>
      <p>{item.areaIds.map((id) => data?.areas.find((entry) => entry.id === id)?.title ?? id).join(" · ") || "Indipendente"}</p>
      <div className="strat-actions">
        {item.kind === "goal" && item.status !== "ARCHIVED" && <button type="button" onClick={() => setEditing(true)}>Modifica obiettivo</button>}
        {item.areaIds[0] && <a href={`#/settori/${item.areaIds[0]}?entity=${item.kind === "milestone" ? "milestones" : item.kind + "s"}&id=${item.id}`}>Apri nell’area ↗</a>}
        {item.kind === "goal" && <a href={`#/mission/new?goal=${item.id}`}>Nuova missione ↗</a>}
      </div>
      {item.kind === "goal" && <GoalLife key={item.id} item={item} goals={goals} select={select} archived={archived} />}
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
  if (mode === "timeline") return <ol className="strat-timeline">{page.map((item) => <li key={item.id}><span>{goalTiming(item)}</span>{node(item)}</li>)}</ol>;
  if (mode === "orbit") return <div className="strat-orbits">
    <div className="strat-present">Presente <time>{today}</time></div>
    {groups.map((group) => <div className="strat-orbit" key={group.label}>
      <strong>{group.label}</strong><div>{page.filter((item) => item.targetDate && group.test((Date.parse(item.targetDate) - Date.parse(today)) / 86400000)).map((item) => <span key={item.id}>{node(item)}</span>)}</div>
    </div>)}
    {(Object.keys(goalHorizons) as (keyof typeof goalHorizons)[]).map((key) => {
      const items = page.filter((item) => !item.targetDate && item.horizon === key);
      return items.length ? <div className="strat-orbit" key={key}><strong>{goalHorizons[key]} · periodo indicativo</strong><div>{items.map((item) => <span key={item.id}>{node(item)}</span>)}</div></div> : null;
    })}
    <div className="strat-orbit"><strong>Senza scadenza</strong><div>{page.filter((item) => !item.targetDate && !item.horizon).map((item) => <span key={item.id}>{node(item)}</span>)}</div></div>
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
    try { await save({ title: fields.get("title"), targetDate: fields.get("date") || null, horizon: fields.get("horizon") || null, status: fields.get("status"), areaIds: fields.getAll("area"), reason: fields.get("reason") || undefined, direction: fields.get("direction") === "on" }); }
    finally { setBusy(false); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    <h3>{item ? "Modifica obiettivo" : "Nuovo obiettivo"}</h3>
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Data precisa (facoltativa)<input name="date" type="date" defaultValue={item?.targetDate ?? ""} /></label>
    <label>Periodo indicativo<select name="horizon" defaultValue={item?.horizon ?? ""}><option value="">Nessuno</option>{Object.entries(goalHorizons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <p className="strat-wide"><small>Senza data né periodo l’obiettivo resta senza scadenza: nessuna data viene inventata.</small></p>
    <label>Stato<select name="status" defaultValue={item?.status}>{editableStates.map((key) => <option key={key} value={key}>{states[key]}</option>)}</select></label>
    {item && <><label>Motivo della modifica (facoltativo)<input name="reason" maxLength={1000} /></label>
    <label className="strat-check"><input type="checkbox" name="direction" /> Cambio di direzione, non un fallimento</label></>}
    <fieldset className="strat-wide"><legend>Aree (facoltative)</legend>{areas.map((area) => <label key={area.id}><input type="checkbox" name="area" value={area.id} defaultChecked={item?.areaIds.includes(area.id)} /> {area.title}</label>)}</fieldset>
    <div className="strat-actions"><button disabled={busy}>Salva obiettivo</button><button type="button" onClick={cancel}>Annulla</button></div>
  </form>;
}
