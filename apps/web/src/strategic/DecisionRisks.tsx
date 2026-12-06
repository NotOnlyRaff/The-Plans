
import { useState } from "react";
import type { DecisionDossierInput, DecisionRisk, Probability } from "../../../../packages/contracts/decision-lab.js";
import type { HorizonData } from "../../../../packages/contracts/strategic.js";
import { useMissionData } from "../missions/missionClient";
import { DateField, EditorGroup, itemsOf, NumberField, optionsOf, riskLevels, SelectField, TextField } from "./decisionFields";

const states = { open: "Aperto", monitoring: "In monitoraggio", closed: "Chiuso" };
const probabilities = { unknown: "Sconosciuta", estimated: "Stimata qualitativamente", known: "Numerica dichiarata" };
type Props = { draft: DecisionDossierInput; update: (patch: Partial<DecisionDossierInput>) => void };

function ProbabilityEditor({ label, probability, set }: { label: string; probability: Probability; set: (value: Probability) => void }) {
  const [mode, setMode] = useState(probability.kind);
  return <>
    <SelectField label={label} value={mode} options={optionsOf(probabilities)} set={(kind) => {
      setMode(kind);
      if (kind !== probability.kind) set({ kind: "unknown" });
    }} />
    {mode === "known" && <NumberField label={label + " · %"} min={0} max={100} value={probability.kind === "known" ? probability.percent : null}
      set={(percent) => set(percent === null ? { kind: "unknown" } : { kind: "known", percent })} />}
    {mode === "estimated" && <SelectField label={label + " · livello"} value={probability.kind === "estimated" ? probability.level : ""}
      options={optionsOf(riskLevels)} empty="Scegli livello" set={(level) => set(level ? { kind: "estimated", level } : { kind: "unknown" })} />}
  </>;
}

export function DecisionRisks({ draft, update }: Props) {
  const hasRisks = draft.risks.length > 0;
  const horizon = useMissionData<HorizonData>(draft.mode === "advanced" && hasRisks ? "/strategic/horizon" : null);
  const goals = itemsOf(horizon.data?.entities.filter((item) => item.kind === "goal") ?? []);
  return <EditorGroup title="Rischi e strategie alternative">
    {draft.risks.map((risk, index) => {
      const revise = (patch: Partial<DecisionRisk>) => update({ risks: draft.risks.map((entry) => entry.id === risk.id ? { ...entry, ...patch } : entry) });
      return <fieldset key={risk.id} className="decision-item">
        <legend>Rischio {index + 1}</legend>
        <div className="decision-grid">
          <TextField label="Titolo del rischio" value={risk.title} required set={(title) => revise({ title })} />
          <SelectField label="Impatto" value={risk.impact} options={optionsOf(riskLevels)} set={(impact) => revise({ impact })} />
          <ProbabilityEditor label="Probabilità" probability={risk.probability} set={(probability) => revise({ probability })} />
          <TextField label="Misura preventiva" long value={risk.prevention} set={(prevention) => revise({ prevention })} />
        </div>
        <details><summary>Origine, conseguenze e rischio residuo</summary><div className="decision-grid">
          <TextField label="Causa" value={risk.cause} set={(cause) => revise({ cause })} />
          <TextField label="Conseguenza" value={risk.consequence} set={(consequence) => revise({ consequence })} />
          <TextField label="Fonte" value={risk.source} set={(source) => revise({ source })} />
          <SelectField label="Alternativa interessata" value={risk.alternativeId ?? ""} options={itemsOf(draft.alternatives)}
            empty="Intero dossier" set={(value) => revise({ alternativeId: value || null })} />
          {draft.mode === "advanced" && <SelectField label="Obiettivo interessato" value={risk.goalId ?? ""}
            options={risk.goalId && !goals.some(([key]) => key === risk.goalId) ? [[risk.goalId, "Obiettivo collegato"], ...goals] : goals}
            empty="Nessuno" set={(value) => revise({ goalId: value || null })} />}
          <TextField label="Piano alternativo" long value={risk.contingency} set={(contingency) => revise({ contingency })} />
          <DateField label="Checkpoint" value={risk.checkpoint} set={(checkpoint) => revise({ checkpoint })} />
          <SelectField label="Stato del rischio" value={risk.status} options={optionsOf(states)} set={(status) => revise({ status })} />
          <SelectField label="Impatto residuo" value={risk.residualImpact ?? ""} empty="Non ancora valutato" options={optionsOf(riskLevels)}
            set={(value) => revise({ residualImpact: value || null })} />
          <ProbabilityEditor label="Probabilità residua" probability={risk.residualProbability} set={(residualProbability) => revise({ residualProbability })} />
        </div></details>
        <button type="button" onClick={() => update({ risks: draft.risks.filter((entry) => entry.id !== risk.id),
          conditions: draft.conditions.map((entry) => entry.riskId === risk.id ? { ...entry, riskId: null } : entry),
          notes: draft.notes.map((entry) => entry.riskId === risk.id ? { ...entry, riskId: null } : entry) })}>Rimuovi rischio</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => update({ risks: [...draft.risks, { id: crypto.randomUUID(), title: "", cause: "", consequence: "", source: "",
      impact: "medium", probability: { kind: "unknown" }, residualImpact: null, residualProbability: { kind: "unknown" }, status: "open",
      prevention: "", contingency: "", checkpoint: null, alternativeId: null, goalId: null }] })}>Aggiungi rischio</button>
  </EditorGroup>;
}

export function RiskMatrix({ risks }: { risks: DecisionRisk[] }) {
  const [filter, setFilter] = useState("");
  const [residual, setResidual] = useState(false);
  if (!risks.length) return null;
  const options = optionsOf(states);
  const rows = risks.filter((risk) => !filter || risk.status === filter);
  const levels = optionsOf(riskLevels);
  function probabilityLabel(value: Probability) {
    return value.kind === "known" ? `${value.percent}% dichiarata` : value.kind === "estimated" ? `${riskLevels[value.level]} · stima` : "Sconosciuta";
  }
  return <section className="decision-flow">
    <h4>Matrice dei rischi</h4>
    <div className="strat-actions">
      <SelectField label="Filtra per stato" value={filter} empty="Tutti" options={options} set={setFilter} />
      <button type="button" aria-pressed={residual} onClick={() => setResidual(!residual)}>{residual ? "Valutazione residua" : "Valutazione iniziale"}</button>
    </div>
    <div className="strat-outcome" tabIndex={0} aria-label="Distribuzione dei rischi"><table>
      <thead><tr><th>Impatto</th>{levels.map(([key, title]) => <th key={key}>{title} · stima</th>)}<th>Probabilità dichiarata</th><th>Sconosciuta</th></tr></thead>
      <tbody>{[...levels, ["", "Non valutato"] as const].map(([level, title]) => {
        const matching = rows.filter((risk) => (residual ? risk.residualImpact ?? "" : risk.impact) === level);
        const probability = (risk: DecisionRisk) => residual ? risk.residualProbability : risk.probability;
        const names = (items: DecisionRisk[]) => items.map((item) => <p key={item.id}>{item.title} · {probabilityLabel(probability(item))}</p>);
        return <tr key={level}><th scope="row">{title}</th>
          {levels.map(([key]) => <td key={key}>{names(matching.filter((item) => { const p = probability(item); return p.kind === "estimated" && p.level === key; }))}</td>)}
          <td>{names(matching.filter((item) => probability(item).kind === "known"))}</td>
          <td>{names(matching.filter((item) => probability(item).kind === "unknown"))}</td></tr>;
      })}</tbody>
    </table></div>
    <ul className="strat-list">{rows.map((risk) => <li key={risk.id}>
      <strong>{risk.title} · {states[risk.status]}</strong>
      {risk.cause && <p>Causa · {risk.cause}</p>}{risk.consequence && <p>Conseguenza · {risk.consequence}</p>}
      {risk.source && <p>Fonte · {risk.source}</p>}{risk.prevention && <p>Prevenzione · {risk.prevention}</p>}
      {risk.contingency && <p>Piano alternativo · {risk.contingency}</p>}{risk.checkpoint && <p>Checkpoint · {risk.checkpoint}</p>}
    </li>)}</ul>
  </section>;
}
