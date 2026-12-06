import type { DecisionCondition } from "../../../../packages/contracts/decision-lab.js";
import type { HorizonData } from "../../../../packages/contracts/strategic.js";
import type { IndicatorStatus } from "../../../../packages/contracts/strategic-life.js";
import { useMissionData } from "../missions/missionClient";
import { newId, operators } from "./lifeLabels";

const sources = { date: "Data raggiunta", indicator: "Valore di un indicatore", "goal-status": "Stato di un obiettivo", "milestone-completed": "Traguardo completato" } as const;
const goalStatuses = { PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "Sospeso", COMPLETED: "Raggiunto", ARCHIVED: "Archiviato" } as const;
type Source = keyof typeof sources;

/** Re-evaluation conditions. They reuse the Decision Lab sources and operators; they are evaluated locally and never change the plan. */
export function ConditionEditor({ value, onChange, legend = "Condizioni di rivalutazione" }: { value: DecisionCondition[]; onChange: (next: DecisionCondition[]) => void; legend?: string }) {
  const horizon = useMissionData<HorizonData>("/strategic/horizon");
  const indicators = useMissionData<{ items: IndicatorStatus[] }>("/strategic/indicators");
  const entities = horizon.data?.entities ?? [];
  const update = (id: string, patch: Partial<DecisionCondition>) => onChange(value.map((row) => row.id === id ? { ...row, ...patch } : row));
  const reset = (id: string, source: Source): Partial<DecisionCondition> => ({ source, sourceId: null, operator: source === "indicator" || source === "date" ? "gte" : "eq",
    target: source === "goal-status" ? "COMPLETED" : source === "milestone-completed" ? true : source === "date" ? new Date().toLocaleDateString("sv-SE") : 0, ...(id ? {} : {}) });
  return <fieldset className="strat-wide"><legend>{legend}</legend>
    <small>Controllate in locale quando apri la pagina. Non modificano mai il piano: segnalano soltanto che è il momento di riflettere.</small>
    {value.map((row) => <div key={row.id} className="strat-condition">
      <label>Titolo<input value={row.title} maxLength={160} required onChange={(event) => update(row.id, { title: event.target.value })} /></label>
      <label>Osserva<select value={row.source} onChange={(event) => update(row.id, reset(row.id, event.target.value as Source))}>{Object.entries(sources).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {row.source === "indicator" && <label>Indicatore<select required value={row.sourceId ?? ""} onChange={(event) => update(row.id, { sourceId: event.target.value })}><option value="">Seleziona</option>
        {indicators.data?.items.filter((item) => item.mode === "quantitative").map((item) => <option key={item.id} value={item.id}>{item.goalTitle} · {item.title}</option>)}</select></label>}
      {row.source === "goal-status" && <label>Obiettivo<select required value={row.sourceId ?? ""} onChange={(event) => update(row.id, { sourceId: event.target.value })}><option value="">Seleziona</option>
        {entities.filter((item) => item.kind === "goal").map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      {row.source === "milestone-completed" && <label>Traguardo<select required value={row.sourceId ?? ""} onChange={(event) => update(row.id, { sourceId: event.target.value })}><option value="">Seleziona</option>
        {entities.filter((item) => item.kind === "milestone").map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      {(row.source === "indicator" || row.source === "date") && <label>Quando<select value={row.operator} onChange={(event) => update(row.id, { operator: event.target.value as DecisionCondition["operator"] })}>{operators.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      {row.source === "date" && <label>Data<input type="date" required value={String(row.target)} onChange={(event) => update(row.id, { target: event.target.value })} /></label>}
      {row.source === "indicator" && <label>Valore<input type="number" step="any" required value={String(row.target)} onChange={(event) => update(row.id, { target: Number(event.target.value) })} /></label>}
      {row.source === "goal-status" && <label>Stato<select value={String(row.target)} onChange={(event) => update(row.id, { target: event.target.value })}>{Object.entries(goalStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      {row.source === "milestone-completed" && <label>Stato<select value={String(row.target)} onChange={(event) => update(row.id, { target: event.target.value === "true" })}><option value="true">Completato</option><option value="false">Non completato</option></select></label>}
      <label>Che cosa rivalutare<input value={row.response} maxLength={4000} onChange={(event) => update(row.id, { response: event.target.value })} /></label>
      <button type="button" onClick={() => onChange(value.filter((entry) => entry.id !== row.id))}>Rimuovi condizione</button>
    </div>)}
    {value.length < 20 && <button type="button" onClick={() => onChange([...value, { id: newId(), title: "", source: "date", operator: "gte", target: new Date().toLocaleDateString("sv-SE"), alternativeId: null, sourceId: null, riskId: null, response: "" }])}>Aggiungi condizione</button>}
  </fieldset>;
}
