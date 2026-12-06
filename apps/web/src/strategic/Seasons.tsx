import { useState, type FormEvent } from "react";
import type { HorizonData, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { DecisionCondition } from "../../../../packages/contracts/decision-lab.js";
import type { SeasonData, SeasonMode, SeasonRule, SeasonSituation } from "../../../../packages/contracts/strategic-life.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { ConditionEditor } from "./lifeFields";
import { conditionLabels, message, newId, operators, romeToday, seasonMetrics } from "./lifeLabels";

const modeLabels: Record<SeasonMode, string> = { Focus: "Focus · poche priorità, tutto il resto in secondo piano", Balance: "Balance · equilibrio tra più aree",
  Growth: "Growth · crescita e sperimentazione", Recovery: "Recovery · recupero e riposo protetto", Transition: "Transition · cambiamento in corso", Custom: "Custom · libera" };
const roles = { minimum: "Minimo da garantire", limit: "Limite da non superare", qualitative: "Nota qualitativa" } as const;
type Stored = StrategicRecord & { data: Partial<SeasonData> & { from: string; to: string; mode: SeasonMode } };
const text = (data: Partial<SeasonData>, key: "priorities" | "resources" | "availability" | "constraints" | "observations") => data[key] ?? "";

export function Seasons() {
  const [offset, setOffset] = useState(0);
  const records = useMissionData<{ items: Stored[]; hasMore: boolean }>(`/strategic/records?kind=season&offset=${offset}`);
  const [editing, setEditing] = useState<Stored | "new">();
  const [error, setError] = useState("");
  const today = romeToday();
  async function archive(entry: Stored) {
    setError("");
    try {
      await missionRequest(`/strategic/records/${entry.id}`, { method: "PATCH", body: JSON.stringify({ version: entry.version, status: entry.status === "archived" ? "active" : "archived" }) });
      announceMissionChange();
    } catch (failure) { setError(message(failure)); }
  }
  return <section className="strat-surface" aria-label="Stagioni strategiche">
    <div className="strat-actions"><h2>Stagioni strategiche</h2><button type="button" onClick={() => setEditing("new")}>Nuova stagione</button></div>
    <p><small>Una stagione descrive come vuoi vivere un periodo. Attivarla non modifica mai calendario, missioni o piano: li confronta soltanto con ciò che hai dichiarato.</small></p>
    {(error || records.error) && <p role="alert">{error || records.error}</p>}
    {editing && <SeasonForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? undefined : editing} done={() => { setEditing(undefined); announceMissionChange(); }} />}
    <ul className="strat-list">{records.data?.items.map((entry) => {
      const current = entry.status !== "archived" && entry.data.from <= today && today <= entry.data.to;
      return <li key={entry.id}>
        <strong>{entry.title}{current && <span className="strat-badge">In corso</span>}</strong>
        <small>{entry.data.mode} · {entry.data.from} → {entry.data.to} · {entry.status === "archived" ? "Archiviata" : "Attiva"}</small>
        <SeasonSituationView id={entry.id} version={entry.version} />
        <div className="strat-actions">
          <button type="button" onClick={() => setEditing(entry)}>Modifica</button>
          <button type="button" onClick={() => void archive(entry)}>{entry.status === "archived" ? "Riattiva" : "Archivia"}</button>
        </div>
      </li>;
    })}</ul>
    {records.data && !records.data.items.length && <p>Nessuna stagione. Creane una per dare una forma al prossimo periodo.</p>}
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!records.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </section>;
}

function SeasonSituationView({ id, version }: { id: string; version: number }) {
  const [open, setOpen] = useState(false);
  const situation = useMissionData<SeasonSituation>(open ? `/strategic/seasons/${id}/situation?v=${version}` : null);
  const data = situation.data;
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Situazione: desiderato, pianificato, osservato</summary>
    {open && situation.loading && <p role="status">Calcolo della situazione…</p>}
    {open && situation.error && <p role="alert">{situation.error}</p>}
    {open && data && <>
      {data.clipped && <p><small>Il periodo è più lungo di un anno: sono mostrati i primi 365 giorni.</small></p>}
      {!!data.incompatibilities.length && <ul aria-label="Incompatibilità">{data.incompatibilities.map((entry) => <li key={entry} role="status">⚠ {entry}</li>)}</ul>}
      {!!data.unavailable.length && <ul>{data.unavailable.map((entry) => <li key={entry}>{entry}</li>)}</ul>}
      <h4>Desiderato</h4>
      <p>{data.desired.mode}{data.desired.weeklyMinutes !== null ? ` · ${data.desired.weeklyMinutes} min a settimana` : ""}{data.desired.monthlyBudgetEur !== null ? ` · ${data.desired.monthlyBudgetEur} € al mese` : ""}{data.desired.frequencies.length ? ` · ${data.desired.frequencies.map((row) => `${row.title} ${row.times}/${row.per === "week" ? "sett." : "mese"}`).join(", ")}` : ""}</p>
      <h4>Pianificato</h4>
      {data.planned ? <p>Occupato {data.planned.occupiedMinutes} min · pianificato {data.planned.plannedMinutes} min · dichiarato {data.planned.declaredMinutes === null ? "non configurato" : `${data.planned.declaredMinutes} min`} · residuo {data.planned.freeMinutes === null ? "non calcolabile" : `${data.planned.freeMinutes} min`} · sovrapposizioni {data.planned.overlapMinutes} min</p> : <p>Non disponibile.</p>}
      {data.economy && <p>Liquidità minima prevista {data.economy.minimumEur === null ? "non calcolabile" : `${data.economy.minimumEur} €`} · finale {data.economy.closingEur === null ? "non calcolabile" : `${data.economy.closingEur} €`}{data.economy.firstBelowReserve ? ` · sotto la riserva dal ${data.economy.firstBelowReserve}` : ""}</p>}
      <h4>Osservato</h4>
      {data.observed ? <p>Completato nel calendario {data.observed.completedScheduledMinutes} min{data.observed.frequencies.length ? ` · ${data.observed.frequencies.map((row) => `${row.title} ${row.completed}/${row.required}`).join(", ")}` : ""}</p> : <p>Non disponibile.</p>}
      {!!data.rules.length && <><h4>Regole</h4><ul>{data.rules.map(({ rule, status, observed }) => <li key={rule.id}>{rule.title} · {status === "manual" ? "da valutare a mano" : <span className={`strat-status-${status}`}>{conditionLabels[status]}</span>}{observed !== null ? ` · osservato ${observed}` : ""}</li>)}</ul></>}
      {!!data.reevaluation.length && <><h4>Rivalutazione</h4><ul>{data.reevaluation.map((row) => <li key={row.condition.id}>{row.condition.title} · <span className={`strat-status-${row.status}`}>{conditionLabels[row.status]}</span>{row.status === "met" && row.condition.response ? ` · ${row.condition.response}` : ""}</li>)}</ul></>}
    </>}
  </details>;
}

function SeasonForm({ item, done }: { item?: Stored; done: () => void }) {
  const horizon = useMissionData<HorizonData>("/strategic/horizon");
  const goals = horizon.data?.entities.filter((entity) => entity.kind === "goal") ?? [];
  const data = item?.data;
  const [rules, setRules] = useState<SeasonRule[]>(data?.rules ?? []);
  const [conditions, setConditions] = useState<DecisionCondition[]>(data?.reevaluation ?? []);
  const [frequencies, setFrequencies] = useState<SeasonData["desiredFrequencies"]>(data?.desiredFrequencies ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const patchRule = (id: string, patch: Partial<SeasonRule>) => setRules(rules.map((rule) => rule.id === id ? { ...rule, ...patch } : rule));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    const optional = (name: string) => read(name) === "" ? null : Number(read(name));
    const body: SeasonData = {
      from: read("from"), to: read("to"), mode: read("mode") as SeasonMode,
      priorities: read("priorities"), resources: read("resources"), availability: read("availability"), constraints: read("constraints"), observations: read("observations"),
      focusAreas: data?.focusAreas ?? [], priorityOrder: data?.priorityOrder ?? [], goalIds: fields.getAll("goal").map(String), indicatorIds: data?.indicatorIds ?? [],
      resourcesAvailable: { weeklyMinutes: optional("weekly"), monthlyBudgetEur: optional("budget"), note: data?.resourcesAvailable?.note ?? "" },
      desiredFrequencies: frequencies, rules: rules.map((rule) => rule.role === "qualitative" ? { ...rule, metric: null, operator: null, value: null, domain: "qualitative" as const } : rule), reevaluation: conditions,
    };
    setBusy(true); setError("");
    try {
      await missionRequest(item ? `/strategic/records/${item.id}` : "/strategic/records", { method: item ? "PATCH" : "POST", body: JSON.stringify({ kind: "season", version: item?.version, title: read("title"), data: body }) });
      done();
    } catch (failure) { setError(message(failure, "Salvataggio non riuscito.")); }
    finally { setBusy(false); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    <h3>{item ? "Modifica stagione" : "Nuova stagione"}</h3>
    {error && <p role="alert" className="strat-wide">{error}</p>}
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Modalità<select name="mode" defaultValue={data?.mode ?? "Focus"}>{Object.entries(modeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label>Inizio<input type="date" name="from" required defaultValue={data?.from} /></label>
    <label>Fine<input type="date" name="to" required defaultValue={data?.to} /></label>
    <label>Ore disponibili a settimana (min)<input type="number" name="weekly" min={0} max={10080} defaultValue={data?.resourcesAvailable?.weeklyMinutes ?? ""} /></label>
    <label>Budget mensile (€)<input type="number" name="budget" min={0} step="any" defaultValue={data?.resourcesAvailable?.monthlyBudgetEur ?? ""} /></label>
    <fieldset className="strat-wide"><legend>Obiettivi al centro della stagione</legend>
      {goals.map((goal) => <label key={goal.id} className="strat-check"><input type="checkbox" name="goal" value={goal.id} defaultChecked={data?.goalIds?.includes(goal.id)} /> {goal.title}</label>)}
      {!goals.length && <small>Nessun obiettivo ancora.</small>}
    </fieldset>
    {(["priorities", "resources", "availability", "constraints", "observations"] as const).map((key) => <label key={key} className="strat-wide">{{ priorities: "Priorità desiderate", resources: "Risorse", availability: "Disponibilità", constraints: "Vincoli e condizioni minime (testo libero)", observations: "Valutazione qualitativa" }[key]}<textarea name={key} defaultValue={text(data ?? {}, key)} /></label>)}
    <fieldset className="strat-wide"><legend>Frequenze desiderate</legend>
      {frequencies.map((row) => <div key={row.id} className="strat-rule">
        <label>Attività<input value={row.title} required maxLength={160} onChange={(event) => setFrequencies(frequencies.map((entry) => entry.id === row.id ? { ...entry, title: event.target.value } : entry))} /></label>
        <label>Volte<input type="number" min={1} max={100} value={row.times} onChange={(event) => setFrequencies(frequencies.map((entry) => entry.id === row.id ? { ...entry, times: Number(event.target.value) } : entry))} /></label>
        <label>Ogni<select value={row.per} onChange={(event) => setFrequencies(frequencies.map((entry) => entry.id === row.id ? { ...entry, per: event.target.value as "week" | "month" } : entry))}><option value="week">settimana</option><option value="month">mese</option></select></label>
        <button type="button" onClick={() => setFrequencies(frequencies.filter((entry) => entry.id !== row.id))}>Rimuovi</button>
      </div>)}
      <button type="button" onClick={() => setFrequencies([...frequencies, { id: newId(), title: "", goalId: null, areaId: null, times: 1, per: "week" }])}>Aggiungi frequenza</button>
    </fieldset>
    <fieldset className="strat-wide"><legend>Vincoli misurabili (confrontati con le tue situazioni reali)</legend>
      {rules.map((rule) => <div key={rule.id} className="strat-rule">
        <label>Titolo<input value={rule.title} required maxLength={160} onChange={(event) => patchRule(rule.id, { title: event.target.value })} /></label>
        <label>Tipo<select value={rule.role} onChange={(event) => patchRule(rule.id, { role: event.target.value as SeasonRule["role"] })}>{Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        {rule.role !== "qualitative" && <>
          <label>Misura<select required value={rule.metric ?? ""} onChange={(event) => patchRule(rule.id, { metric: event.target.value as SeasonRule["metric"], operator: rule.operator ?? (rule.role === "minimum" ? "gte" : "lte"), value: rule.value ?? 0 })}><option value="">Seleziona</option>{Object.entries(seasonMetrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Confronto<select value={rule.operator ?? "gte"} onChange={(event) => patchRule(rule.id, { operator: event.target.value as SeasonRule["operator"] })}>{operators.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Valore<input type="number" step="any" required value={rule.value ?? 0} onChange={(event) => patchRule(rule.id, { value: Number(event.target.value) })} /></label>
        </>}
        <label>Nota<input value={rule.note} maxLength={1000} onChange={(event) => patchRule(rule.id, { note: event.target.value })} /></label>
        <button type="button" onClick={() => setRules(rules.filter((entry) => entry.id !== rule.id))}>Rimuovi</button>
      </div>)}
      <button type="button" onClick={() => setRules([...rules, { id: newId(), title: "", role: "minimum", domain: "time", metric: "time-free-minutes", operator: "gte", value: 0, note: "" }])}>Aggiungi vincolo</button>
    </fieldset>
    <ConditionEditor value={conditions} onChange={setConditions} legend="Condizioni per rivalutare la stagione" />
    <div className="strat-actions strat-wide"><button disabled={busy}>Salva stagione</button><button type="button" onClick={done}>Annulla</button></div>
  </form>;
}
