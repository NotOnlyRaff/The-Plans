import { useState, type FormEvent } from "react";
import type { EconomicPosition } from "../../../../packages/contracts/economic.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { IndicatorStatus } from "../../../../packages/contracts/strategic-life.js";
import { formatMoney } from "../economic/money";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { conditionLabels, evidenceLabels, message, natureLabels, operatorLabels, romeToday } from "./lifeLabels";

const modes = { quantitative: "Quantitativo", qualitative: "Qualitativo", milestones: "Traguardi reali", frequency: "Costanza" } as const;
type Mode = keyof typeof modes;
type ListResult = { items: IndicatorStatus[]; truncated: boolean };

export function GoalIndicators({ goalId, readOnly = false }: { goalId: string; readOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const savings = useMissionData<EconomicPosition | null>(open ? `/economic/goal/${goalId}/savings` : null);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Indicatori</summary>
    {open && <>
      {savings.error && <p role="alert">{savings.error}</p>}
      {savings.data && <p><strong>{savings.data.title}</strong> · {formatMoney(savings.data.cents)} / {formatMoney(savings.data.targetCents)} · Dato dall’Economic Center</p>}
      <IndicatorEditor goalId={goalId} readOnly={readOnly} />
    </>}
  </details>;
}

/** Every active indicator of every goal in one place, grouped by goal. */
export function IndicatorsOverview() {
  const list = useMissionData<ListResult>("/strategic/indicators");
  const goals = new Map<string, { title: string; items: IndicatorStatus[] }>();
  for (const item of list.data?.items ?? []) goals.set(item.goalId, { title: item.goalTitle, items: [...(goals.get(item.goalId)?.items ?? []), item] });
  return <section className="strat-surface" aria-label="Indicatori">
    <h2>Indicatori</h2>
    <p><small>Gli indicatori descrivono la situazione, non la giudicano. Completare missioni non equivale a raggiungere un obiettivo: qui contano i risultati osservati.</small></p>
    {list.error && <p role="alert">{list.error}</p>}
    {list.loading && !list.data && <p role="status">Caricamento…</p>}
    {list.data && !list.data.items.length && <p>Nessun indicatore. Aggiungine uno dal dettaglio di un obiettivo in Orizzonte.</p>}
    {list.data?.truncated && <p>Mostrati i primi 200 indicatori.</p>}
    {[...goals].map(([goalId, group]) => <section key={goalId}><h3>{group.title}</h3><IndicatorEditor goalId={goalId} readOnly={false} preloaded={group.items} /></section>)}
  </section>;
}

function describe(item: IndicatorStatus) {
  if (item.mode === "milestones") return item.derived ? (item.derived.total ? `${item.derived.completed} / ${item.derived.total} traguardi completati` : "Nessun traguardo collegato") : "Traguardi non disponibili";
  if (item.mode === "frequency") return item.derived ? (item.derived.total ? `${item.derived.completed} / ${item.derived.total} sessioni questa settimana` : "Nessuna frequenza registrata per la settimana") : "Frequenza non disponibile";
  if (item.mode === "qualitative") return item.evidence === "missing" ? "Informazione mancante" : item.observation ?? "";
  if (item.current === null) return `Valore corrente non disponibile · da ${item.initial} verso ${item.target} ${item.unit}`;
  return `${item.initial} → ${item.current} / ${item.target} ${item.unit}${item.remaining !== null ? (item.reached ? " · traguardo raggiunto" : ` · mancano ${Math.round(item.remaining * 1000) / 1000} ${item.unit}`) : ""}`;
}

function IndicatorEditor({ goalId, readOnly, preloaded }: { goalId: string; readOnly: boolean; preloaded?: IndicatorStatus[] }) {
  const list = useMissionData<ListResult>(preloaded ? null : `/strategic/indicators?goalId=${goalId}`);
  const items = preloaded ?? list.data?.items ?? [];
  const [editing, setEditing] = useState<IndicatorStatus>();
  const [creating, setCreating] = useState(false);
  const [historyId, setHistoryId] = useState<string>();
  const [error, setError] = useState("");
  return <div>
    {(list.error || error) && <p role="alert">{list.error || error}</p>}
    <ul className="strat-list">{items.map((item) => <li key={item.id}>
      <strong>{item.title}</strong>
      <small>{modes[item.mode]} · {natureLabels[item.nature]} · {evidenceLabels[item.evidence]}{item.leading ? " · anticipatore" : ""}</small>
      <p>{describe(item)}</p>
      {item.measuredAt && <small>Rilevato il {item.measuredAt}{item.every ? ` · atteso ${item.every === "week" ? "ogni settimana" : "ogni mese"}` : ""}{item.stale ? ` · rilevazione scaduta${item.nextExpected ? ` dal ${item.nextExpected}` : ""}` : ""}</small>}
      {!item.measuredAt && item.stale && <small>Nessuna rilevazione registrata</small>}
      {item.thresholds.map((threshold, index) => <small key={index}>Soglia {operatorLabels[threshold.operator]} {threshold.value}: {conditionLabels[threshold.status]}{threshold.response ? ` · ${threshold.response}` : ""}</small>)}
      {item.goalOverdue && <small>La data dell’obiettivo ({item.goalTargetDate}) è passata e il traguardo non risulta raggiunto.</small>}
      <div className="strat-actions">
        {!readOnly && (item.mode === "quantitative" || item.mode === "qualitative") && <button type="button" onClick={() => { setEditing(item); setCreating(false); }}>Nuova rilevazione</button>}
        <button type="button" aria-expanded={historyId === item.id} onClick={() => setHistoryId(historyId === item.id ? undefined : item.id)}>Storico ({item.measurements})</button>
        {!readOnly && <button type="button" onClick={async () => {
          try { await missionRequest(`/strategic/records/${item.id}`, { method: "PATCH", body: JSON.stringify({ version: item.version, status: "archived" }) }); announceMissionChange(); }
          catch (failure) { setError(message(failure)); }
        }}>Archivia indicatore</button>}
      </div>
      {historyId === item.id && <History id={item.id} />}
    </li>)}</ul>
    {!readOnly && !editing && !creating && <button type="button" onClick={() => setCreating(true)}>Aggiungi indicatore</button>}
    {(editing || creating) && <IndicatorForm key={editing?.id ?? "new"} goalId={goalId} item={editing} done={() => { setEditing(undefined); setCreating(false); announceMissionChange(); }} />}
  </div>;
}

function History({ id }: { id: string }) {
  const history = useMissionData<{ version: number; snapshot: StrategicRecord }[]>(`/strategic/records/${id}/history`);
  return <ol className="strat-history" aria-label="Storico delle rilevazioni">{history.data?.map((row) => {
    const data = row.snapshot.data as Record<string, unknown>;
    const value = data.mode === "qualitative" ? String(data.observation ?? "") : data.mode === "quantitative" ? (data.current === undefined ? "dato mancante" : `${data.current} ${data.unit}`) : "";
    return <li key={row.version}>V{row.version} · {String(data.measuredAt ?? "senza data")} · {value}{data.evidence ? ` · ${evidenceLabels[data.evidence as keyof typeof evidenceLabels] ?? ""}` : ""}</li>;
  })}</ol>;
}

function IndicatorForm({ goalId, item, done }: { goalId: string; item?: IndicatorStatus; done: () => void }) {
  const [mode, setMode] = useState<Mode>(item?.mode ?? "quantitative");
  const [evidence, setEvidence] = useState<string>(item?.evidence ?? "actual");
  const [thresholds, setThresholds] = useState(item?.thresholds.map(({ operator, value, response }) => ({ operator, value: String(value), response })) ?? []);
  const [error, setError] = useState("");
  const derived = mode === "milestones" || mode === "frequency";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (name: string) => String(fields.get(name) ?? "");
    const number = (name: string) => text(name) === "" ? undefined : Number(text(name));
    const data = { mode, nature: text("nature") || "result", evidence: derived ? "actual" : evidence, leading: fields.get("leading") === "on", measuredAt: text("measuredAt") || null,
      every: text("every") || null, observation: mode === "qualitative" ? text("observation") : undefined,
      ...(mode === "quantitative" ? { unit: text("unit"), initial: number("initial"), current: evidence === "missing" ? undefined : number("current"), target: number("target"),
        thresholds: thresholds.filter((row) => row.value !== "").map((row) => ({ operator: row.operator, value: Number(row.value), response: row.response })) } : {}) };
    try {
      await missionRequest(item ? `/strategic/records/${item.id}` : "/strategic/records", { method: item ? "PATCH" : "POST",
        body: JSON.stringify({ kind: "indicator", goalId, version: item?.version, title: text("title"), data }) });
      done();
    } catch (failure) { setError(message(failure, "Salvataggio non riuscito.")); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    <h4 className="strat-wide">{item ? "Nuova rilevazione" : "Nuovo indicatore"}</h4>
    {error && <p role="alert" className="strat-wide">{error}</p>}
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Tipo<select value={mode} disabled={Boolean(item)} onChange={(event) => setMode(event.target.value as Mode)}>{Object.entries(modes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    {derived && <p className="strat-wide"><small>{mode === "milestones" ? "Legge i traguardi dell’obiettivo e dei suoi progetti." : "Legge le sessioni completate delle missioni collegate."} Nessun valore da inserire.</small></p>}
    {!derived && <>
      <label>Che cosa misura<select name="nature" defaultValue={item?.nature ?? "result"}>{Object.entries(natureLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Natura del dato<select value={evidence} onChange={(event) => setEvidence(event.target.value)}>{Object.entries(evidenceLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Rilevato il<input type="date" name="measuredAt" defaultValue={romeToday()} /></label>
      <label>Frequenza attesa<select name="every" defaultValue={item?.every ?? ""}><option value="">Nessuna</option><option value="week">Ogni settimana</option><option value="month">Ogni mese</option></select></label>
    </>}
    {mode === "quantitative" && <>
      {([["initial", "Valore iniziale"], ["current", "Valore corrente"], ["target", "Valore da raggiungere"]] as const).map(([key, label]) =>
        <label key={key}>{label}<input type="number" step="any" name={key} required={key !== "current" || evidence !== "missing"} disabled={key === "current" && evidence === "missing"} defaultValue={item?.[key] ?? undefined} /></label>)}
      <label>Unità<input name="unit" required maxLength={30} defaultValue={item?.unit ?? ""} /></label>
      <fieldset className="strat-wide"><legend>Soglie di rivalutazione (facoltative)</legend>
        {thresholds.map((row, index) => <div key={index} className="strat-actions">
          <select aria-label="Operatore" value={row.operator} onChange={(event) => setThresholds(thresholds.map((entry, at) => at === index ? { ...entry, operator: event.target.value as typeof row.operator } : entry))}>{Object.entries(operatorLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
          <input aria-label="Valore della soglia" type="number" step="any" value={row.value} onChange={(event) => setThresholds(thresholds.map((entry, at) => at === index ? { ...entry, value: event.target.value } : entry))} />
          <input aria-label="Che cosa fare" placeholder="Che cosa rivalutare" value={row.response} onChange={(event) => setThresholds(thresholds.map((entry, at) => at === index ? { ...entry, response: event.target.value } : entry))} />
          <button type="button" onClick={() => setThresholds(thresholds.filter((_, at) => at !== index))}>Rimuovi</button>
        </div>)}
        {thresholds.length < 5 && <button type="button" onClick={() => setThresholds([...thresholds, { operator: "lt", value: "", response: "" }])}>Aggiungi soglia</button>}
      </fieldset>
    </>}
    {mode === "qualitative" && <label className="strat-wide">Osservazione<textarea name="observation" required={evidence !== "missing"} defaultValue={item?.observation ?? ""} /></label>}
    {!derived && <label className="strat-check strat-wide"><input type="checkbox" name="leading" defaultChecked={item?.leading} /> Indicatore anticipatore (segnala presto un cambiamento)</label>}
    <div className="strat-actions"><button>{item ? "Salva rilevazione" : "Aggiungi indicatore"}</button><button type="button" onClick={done}>Annulla</button></div>
  </form>;
}
