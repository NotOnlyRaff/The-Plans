
import type { DecisionCondition, DecisionDossierInput, DecisionSensitivity, DecisionTreeNode } from "../../../../packages/contracts/decision-lab.js";
import type { ImpactSnapshot } from "../../../../packages/contracts/strategic-impact.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { useMissionData } from "../missions/missionClient";
import { DateField, itemsOf, metrics, NumberField, operators, optionsOf, SelectField, TextField } from "./decisionFields";

export const methods = {
  path: "Backcasting e percorso critico", tree: "Albero decisionale", conditions: "Condizioni e piani alternativi",
  sensitivity: "Sensibilità", notes: "SWOT, pre-mortem e Red Team",
};
const noteKinds = { strength: "SWOT · Forza", weakness: "SWOT · Debolezza", opportunity: "SWOT · Opportunità",
  threat: "SWOT · Minaccia", failure: "Pre-mortem · Causa di fallimento", objection: "Red Team · Obiezione" };
const scenarioConditions = { ...Object.fromEntries(Object.entries(metrics).map(([id, [label, unit]]) => [id, label + " · " + unit])),
  "constraint-violations": "Vincoli temporali violati", "source-changed": "Versione dello scenario cambiata" };
const conditionSources = { ...scenarioConditions, date: "Data corrente", indicator: "Indicatore quantitativo", "goal-status": "Stato obiettivo",
  "milestone-completed": "Traguardo completato" } as Record<DecisionCondition["source"], string>;
const axes = { weight: "Peso del criterio", rating: "Valutazione manuale", "time-allocation": "Tempo aggiuntivo · min",
  "economic-opening": "Liquidità di apertura · EUR" };
type Props = { draft: DecisionDossierInput; update: (patch: Partial<DecisionDossierInput>) => void };
const nodeKinds = { decision: "Decisione", event: "Evento o condizione", outcome: "Risultato terminale" };

export function DecisionMethods({ method, draft, update }: Props & { method: keyof typeof methods }) {
  if (method === "path") return <PathEditor draft={draft} update={update} />;
  if (method === "tree") return <TreeEditor draft={draft} update={update} />;
  if (method === "conditions") return <ConditionsEditor draft={draft} update={update} />;
  if (method === "sensitivity") return <SensitivityEditor draft={draft} update={update} />;
  return <NotesEditor draft={draft} update={update} />;
}

function PathEditor({ draft, update }: Props) {
  const sources = useMissionData<ImpactSnapshot>(draft.steps.length ? "/strategic/impact/snapshot" : null);
  const items = itemsOf(sources.data?.nodes ?? []);
  return <div className="decision-flow">
    <p>Indica dipendenze e durate. Il percorso calcolato usa minuti consecutivi. La fattibilità per orario si verifica nello Scenario Lab.</p>
    <DateField label="Data finale desiderata" value={draft.desiredFinish} set={(desiredFinish) => update({ desiredFinish })} />
    {draft.steps.map((step, index) => {
      const revise = (patch: Partial<typeof step>) => update({ steps: draft.steps.map((entry) => entry.id === step.id ? { ...entry, ...patch } : entry) });
      return <fieldset key={step.id} className="decision-item"><legend>Passaggio {index + 1}</legend>
        <div className="decision-grid">
          <TextField label="Titolo passaggio" required value={step.title} set={(title) => revise({ title })} />
          <NumberField label="Durata teorica · min" step={1} min={0} value={step.minutes} set={(minutes) => revise({ minutes })} />
          <DateField label="Data desiderata del passaggio" value={step.desiredDate} set={(desiredDate) => revise({ desiredDate })} />
          <SelectField label="Entità originale" value={step.entityId ?? ""} empty="Nessuna"
            options={step.entityId && !items.some(([id]) => id === step.entityId) ? [[step.entityId, "Entità collegata"], ...items] : items}
            set={(value) => revise({ entityId: value || null })} />
          <label>Prerequisiti<select multiple size={Math.min(5, Math.max(2, draft.steps.length - 1))} value={step.prerequisites} onChange={(event) =>
            revise({ prerequisites: Array.from(event.target.selectedOptions, (option) => option.value) })}>
            {itemsOf(draft.steps.filter((entry) => entry.id !== step.id)).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
          </select></label>
        </div>
        <button type="button" onClick={() => update({ steps: draft.steps.filter((entry) => entry.id !== step.id)
          .map((entry) => ({ ...entry, prerequisites: entry.prerequisites.filter((id) => id !== step.id) })) })}>Rimuovi passaggio</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => update({ steps: [...draft.steps, { id: crypto.randomUUID(), title: "", minutes: null,
      prerequisites: [], desiredDate: null, entityId: null }] })}>Aggiungi passaggio</button>
  </div>;
}

function TreeEditor({ draft, update }: Props) {
  function add(parentId: string | null) {
    update({ tree: [...draft.tree, { id: crypto.randomUUID(), parentId, title: "", kind: parentId ? "outcome" : "decision", condition: "",
      probabilityBps: null, value: null, unit: "" }] });
  }
  function remove(id: string) {
    const ids = new Set([id]);
    for (const candidate of ids) for (const child of draft.tree) if (child.parentId === candidate) ids.add(child.id);
    update({ tree: draft.tree.filter((item) => !ids.has(item.id)) });
  }
  const byId = new Map(draft.tree.map((node) => [node.id, node]));
  return <div className="decision-flow">{!draft.tree.length && <button type="button" onClick={() => add(null)}>Crea radice</button>}
    {draft.tree.map((node, index) => {
      const parent = node.parentId ? byId.get(node.parentId) : undefined;
      const children = draft.tree.some((item) => item.parentId === node.id);
      const revise = (patch: Partial<DecisionTreeNode>) => update({ tree: draft.tree.map((entry) => entry.id === node.id ? { ...entry, ...patch } : entry) });
      return <fieldset key={node.id} className="decision-item"><legend>Nodo {index + 1} {parent?.title && `· ramo di ${parent.title}`}</legend>
        <div className="decision-grid">
          <TextField label="Titolo nodo" required value={node.title} set={(title) => revise({ title })} />
          <SelectField label="Tipo di nodo" value={node.kind} options={optionsOf(nodeKinds).filter(([id]) => !children || id !== "outcome")}
            set={(kind) => revise({ kind })} />
          <TextField label="Condizione o conseguenza" value={node.condition} set={(condition) => revise({ condition })} />
          {parent?.kind === "event" && <NumberField label="Probabilità del ramo · %" min={0} max={100} step={.01}
            value={node.probabilityBps === null ? null : node.probabilityBps / 100}
            set={(value) => revise({ probabilityBps: value === null ? null : Math.round(value * 100) })} />}
          {node.kind === "outcome" && <>
            <NumberField label="Valore terminale" value={node.value} set={(value) => revise({ value })} />
            <TextField label="Unità terminale" value={node.unit} set={(unit) => revise({ unit })} />
          </>}
        </div>
        <div className="strat-actions">
          {node.kind !== "outcome" && <button type="button" onClick={() => add(node.id)}>Aggiungi ramo</button>}
          <button type="button" onClick={() => remove(node.id)}>Rimuovi ramo e discendenti</button>
        </div>
      </fieldset>;
    })}
  </div>;
}

const isLogical = (source: DecisionCondition["source"]) => source === "milestone-completed" || source === "source-changed";
function ConditionsEditor({ draft, update }: Props) {
  const sources = useMissionData<ImpactSnapshot>(draft.conditions.some((item) => item.source === "goal-status" || item.source === "milestone-completed") ? "/strategic/impact/snapshot" : null);
  const indicators = useMissionData<{ items: StrategicRecord[] }>(draft.conditions.some((item) => item.source === "indicator") ? "/strategic/records?kind=indicator" : null);
  return <div className="decision-flow">
    {draft.conditions.map((condition, index) => {
      const revise = (patch: Partial<DecisionCondition>) => update({ conditions: draft.conditions.map((entry) => entry.id === condition.id ? { ...entry, ...patch } : entry) });
      const candidates = itemsOf(condition.source === "indicator" ? indicators.data?.items.filter((entry) => entry.data.mode === "quantitative") ?? []
        : sources.data?.nodes.filter((node) => node.kind === (condition.source === "goal-status" ? "goal" : "milestone")) ?? []);
      return <fieldset className="decision-item" key={condition.id}><legend>Condizione {index + 1}</legend>
        <div className="decision-grid">
          <TextField label="Nome condizione" value={condition.title} required set={(title) => revise({ title })} />
          <SelectField label="Fonte da valutare" value={condition.source} options={optionsOf(conditionSources)} set={(source) => revise({
            source, sourceId: null, operator: "eq", target: isLogical(source) ? true : source === "goal-status" ? "PLANNED" : source === "date" ? "" : 0,
          })} />
          {condition.source in scenarioConditions ? <SelectField label="Alternativa" value={condition.alternativeId ?? ""} empty="Scegli"
            options={itemsOf(draft.alternatives)} set={(value) => revise({ alternativeId: value || null })} />
            : ["goal-status", "milestone-completed", "indicator"].includes(condition.source) && <SelectField label="Fonte originale"
              value={condition.sourceId ?? ""} empty="Scegli" options={condition.sourceId && !candidates.some(([id]) => id === condition.sourceId)
                ? [[condition.sourceId, "Fonte collegata"], ...candidates] : candidates} set={(value) => revise({ sourceId: value || null })} />}
          {!isLogical(condition.source) && condition.source !== "goal-status" && <SelectField label="Operatore" value={condition.operator}
            options={optionsOf(operators)} set={(operator) => revise({ operator })} />}
          {condition.source === "date" ? <DateField label="Data soglia" value={String(condition.target)} set={(value) => revise({ target: value ?? "" })} />
            : condition.source === "goal-status" ? <SelectField label="Stato richiesto" value={String(condition.target)}
              options={[["PLANNED", "Pianificato"], ["ACTIVE", "Attivo"], ["PAUSED", "Sospeso"], ["COMPLETED", "Completato"], ["ARCHIVED", "Archiviato"]]}
              set={(value) => revise({ target: value })} />
              : isLogical(condition.source) ? <SelectField label="Esito richiesto" value={String(condition.target)} options={[["true", "Sì"], ["false", "No"]]}
                set={(value) => revise({ target: value === "true" })} />
                : <NumberField label="Soglia" value={Number(condition.target)} set={(value) => revise({ target: value ?? 0 })} />}
          <SelectField label="Rischio collegato" value={condition.riskId ?? ""} empty="Nessuno" options={itemsOf(draft.risks)} set={(value) => revise({ riskId: value || null })} />
          <TextField label="Risposta o strategia alternativa" long value={condition.response} set={(response) => revise({ response })} />
        </div>
        <button type="button" onClick={() => update({ conditions: draft.conditions.filter((item) => item.id !== condition.id) })}>Rimuovi condizione</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => update({ conditions: [...draft.conditions, { id: crypto.randomUUID(), title: "", source: "economic-minimum",
      operator: "lt", target: 0, alternativeId: draft.alternatives[0]?.id ?? null, sourceId: null, riskId: null, response: "" }] })}>Aggiungi condizione</button>
  </div>;
}

function SensitivityEditor({ draft, update }: Props) {
  const study = draft.sensitivity;
  function revise(patch: Partial<DecisionSensitivity>) { if (study) update({ sensitivity: { ...study, ...patch } }); }
  if (!draft.alternatives.length) return <p>Aggiungi un’alternativa per definire la variabile da osservare.</p>;
  if (!study) return <button type="button" onClick={() => update({ sensitivity: { alternativeId: draft.alternatives[0]!.id,
    criterionId: draft.criteria[0]?.id ?? null, axis: draft.criteria.length ? "weight" : "time-allocation", low: 0, high: 0 } })}>Configura sensibilità</button>;
  const unitFactor = study.axis === "economic-opening" ? 100 : 1;
  return <div className="decision-flow"><div className="decision-grid">
    <SelectField label="Variabile" value={study.axis} options={optionsOf(axes).filter(([key]) => draft.criteria.length > 0 || !["weight", "rating"].includes(key))}
      set={(axis) => revise({ axis, criterionId: draft.criteria[0]?.id ?? null, low: 0, high: 0 })} />
    <SelectField label="Alternativa di riferimento" value={study.alternativeId} options={itemsOf(draft.alternatives)} set={(alternativeId) => revise({ alternativeId })} />
    {(study.axis === "rating" || study.axis === "weight") && <SelectField label="Criterio da modificare" value={study.criterionId ?? ""}
      options={itemsOf(draft.criteria)} empty="Scegli" set={(value) => revise({ criterionId: value || null })} />}
    <NumberField label="Estremo inferiore" value={study.low / unitFactor} set={(value) => revise({ low: unitFactor === 1 ? value ?? 0 : Math.round((value ?? 0) * unitFactor) })} />
    <NumberField label="Estremo superiore" value={study.high / unitFactor} set={(value) => revise({ high: unitFactor === 1 ? value ?? 0 : Math.round((value ?? 0) * unitFactor) })} />
  </div><button type="button" onClick={() => update({ sensitivity: null })}>Rimuovi configurazione</button></div>;
}

function NotesEditor({ draft, update }: Props) {
  return <div className="decision-flow">
    {draft.notes.map((note, index) => {
      const revise = (patch: Partial<typeof note>) => update({ notes: draft.notes.map((item) => item.id === note.id ? { ...item, ...patch } : item) });
      return <fieldset key={note.id} className="decision-item"><legend>Osservazione {index + 1}</legend>
        <div className="decision-grid">
          <SelectField label="Metodo e categoria" value={note.kind} options={optionsOf(noteKinds)} set={(kind) => revise({ kind })} />
          <TextField label="Osservazione" long value={note.statement} set={(statement) => revise({ statement })} />
          <TextField label="Evidenza o informazione mancante" long value={note.evidence} set={(evidence) => revise({ evidence })} />
          <TextField label="Risposta o azione preventiva" long value={note.response} set={(response) => revise({ response })} />
          <SelectField label="Alternativa" value={note.alternativeId ?? ""} empty="Nessuna" options={itemsOf(draft.alternatives)} set={(value) => revise({ alternativeId: value || null })} />
          <SelectField label="Rischio" value={note.riskId ?? ""} empty="Nessuno" options={itemsOf(draft.risks)} set={(value) => revise({ riskId: value || null })} />
        </div>
        <button type="button" onClick={() => update({ notes: draft.notes.filter((item) => item.id !== note.id) })}>Rimuovi osservazione</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => update({ notes: [...draft.notes, { id: crypto.randomUUID(), kind: "strength",
      statement: "", evidence: "", response: "", alternativeId: null, riskId: null }] })}>Aggiungi osservazione</button>
  </div>;
}
