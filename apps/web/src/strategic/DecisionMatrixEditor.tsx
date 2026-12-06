
import type { DecisionDossierInput } from "../../../../packages/contracts/decision-lab.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { EditorGroup, metrics, newAlternative, NumberField, operators, optionsOf, RecordPicker, SelectField, TextField } from "./decisionFields";

interface MatrixProps {
  draft: DecisionDossierInput;
  update: (patch: Partial<DecisionDossierInput>) => void;
  scenarios: StrategicRecord[];
}

export function DecisionMatrixEditor({ draft, update, scenarios }: MatrixProps) {
  function removeAlternative(id: string) {
    update({ alternatives: draft.alternatives.filter((item) => item.id !== id),
      risks: draft.risks.map((item) => item.alternativeId === id ? { ...item, alternativeId: null } : item),
      notes: draft.notes.map((item) => item.alternativeId === id ? { ...item, alternativeId: null } : item),
      conditions: draft.conditions.map((item) => item.alternativeId === id ? { ...item, alternativeId: null } : item),
      sensitivity: draft.sensitivity?.alternativeId === id ? null : draft.sensitivity });
  }
  return <div className="decision-flow">
    <EditorGroup title="Alternative">
      {draft.alternatives.map((alternative, index) => {
        const set = (patch: Partial<typeof alternative>) => update({ alternatives: draft.alternatives.map((item) => item.id === alternative.id ? { ...item, ...patch } : item) });
        return <fieldset className="decision-item" key={alternative.id}>
          <legend>Alternativa {index + 1}</legend>
          <div className="decision-grid">
            <TextField label="Nome alternativa" required value={alternative.title} set={(title) => set({ title })} />
            <RecordPicker kind="scenario" label="Scenario collegato" value={alternative.scenario} records={scenarios} set={(scenario) => set({ scenario })} />
          </div>
          {draft.criteria.length > 0 && <details><summary>Valutazioni manuali</summary><div className="decision-flow">
            {draft.criteria.map((criterion) => {
              const rating = alternative.ratings.find((entry) => entry.criterionId === criterion.id);
              function revise(patch: { value?: number | null; evidence?: string }) {
                set({ ratings: [...alternative.ratings.filter((entry) => entry.criterionId !== criterion.id),
                  { criterionId: criterion.id, value: rating?.value ?? null, evidence: rating?.evidence ?? "", ...patch }] });
              }
              return <div key={criterion.id} className="decision-grid">
                <NumberField label={criterion.title + " · " + (criterion.metric ? metrics[criterion.metric][1] : criterion.unit)} value={rating?.value ?? null} set={(value) => revise({ value })} />
                <TextField label="Evidenza della valutazione" value={rating?.evidence ?? ""} set={(evidence) => revise({ evidence })} />
              </div>;
            })}
          </div></details>}
          {draft.mode === "advanced" && <details><summary>Costo opportunità e reversibilità</summary><div className="decision-grid">
            <TextField label="Benefici a cui rinunceresti" long value={alternative.opportunity} set={(opportunity) => set({ opportunity })} />
            <TextField label="Condizioni, dipendenze ed effetti permanenti del ritorno" long value={alternative.reversal} set={(reversal) => set({ reversal })} />
            <NumberField label="Tempo di ripristino · min" step={1} min={0} value={alternative.reversalMinutes} set={(reversalMinutes) => set({ reversalMinutes })} />
            <NumberField label="Costo di ripristino · EUR" step={.01} min={0} value={alternative.reversalCents === null ? null : alternative.reversalCents / 100}
              set={(value) => set({ reversalCents: value === null ? null : Math.round(value * 100) })} />
          </div></details>}
          <button type="button" onClick={() => removeAlternative(alternative.id)}>Rimuovi alternativa</button>
        </fieldset>;
      })}
      <button type="button" onClick={() => update({ alternatives: [...draft.alternatives, newAlternative()] })}>Aggiungi alternativa</button>
    </EditorGroup>
    <EditorGroup title="Criteri di confronto">
      <label className="decision-check"><input type="checkbox" checked={draft.scoring} onChange={(event) => update({ scoring: event.target.checked })} /> Calcola un punteggio relativo</label>
      {draft.criteria.map((criterion, index) => {
        const set = (patch: Partial<typeof criterion>) => update({ criteria: draft.criteria.map((item) => item.id === criterion.id ? { ...item, ...patch } : item) });
        return <fieldset className="decision-item" key={criterion.id}>
          <legend>Criterio {index + 1}</legend>
          <div className="decision-grid">
            <TextField label="Nome criterio" required value={criterion.title} set={(title) => set({ title })} />
            <SelectField label="Tipo di criterio" value={criterion.kind} options={[["quantitative", "Quantitativo"], ["qualitative", "Qualitativo"]]} set={(kind) => set({ kind, metric: kind === "qualitative" ? null : criterion.metric })} />
            {criterion.kind === "quantitative" && <SelectField label="Misura dallo scenario" value={criterion.metric ?? ""} empty="Valutazione manuale"
              options={optionsOf(Object.fromEntries(Object.entries(metrics).map(([id, [label, unit]]) => [id, label + " · " + unit])) as Record<keyof typeof metrics, string>)}
              set={(metric) => set({ metric: metric || null })} />}
            {!criterion.metric && <TextField label="Unità o scala" required value={criterion.unit} set={(unit) => set({ unit })} />}
            <NumberField label="Minimo della scala" value={criterion.low} set={(low) => set({ low: low ?? 0 })} />
            <NumberField label="Massimo della scala" value={criterion.high} set={(high) => set({ high: high ?? 0 })} />
            <SelectField label="Direzione preferita" value={criterion.direction} options={[["higher", "Valori alti"], ["lower", "Valori bassi"]]} set={(direction) => set({ direction })} />
            {draft.scoring && <NumberField label="Peso" min={0} max={1000} value={criterion.weight} set={(weight) => set({ weight: weight ?? 0 })} />}
            <label className="decision-check"><input type="checkbox" checked={criterion.required !== null} onChange={(event) => set({ required: event.target.checked ? { operator: "gte", value: 0 } : null })} /> Vincolo inderogabile</label>
            {criterion.required && <>
              <SelectField label="Operatore del vincolo" value={criterion.required.operator} options={optionsOf(operators)}
                set={(operator) => set({ required: { value: criterion.required!.value, operator } })} />
              <NumberField label="Soglia del vincolo" value={criterion.required.value}
                set={(value) => set({ required: { operator: criterion.required!.operator, value: value ?? 0 } })} />
            </>}
          </div>
          <button type="button" onClick={() => update({ criteria: draft.criteria.filter((item) => item.id !== criterion.id),
            alternatives: draft.alternatives.map((entry) => ({ ...entry, ratings: entry.ratings.filter((rating) => rating.criterionId !== criterion.id) })),
            sensitivity: draft.sensitivity?.criterionId === criterion.id ? null : draft.sensitivity })}>Rimuovi criterio</button>
        </fieldset>;
      })}
      <button type="button" onClick={() => update({ criteria: [...draft.criteria, { id: crypto.randomUUID(), title: "", kind: "quantitative", unit: "punti",
        metric: null, low: 0, high: 10, direction: "higher", weight: 1, required: null }] })}>Aggiungi criterio</button>
    </EditorGroup>
  </div>;
}
