
import type { ReactNode } from "react";
import type { DecisionAlternative, DecisionDossierInput, DecisionMetric, DecisionRef } from "../../../../packages/contracts/decision-lab.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { useMissionData } from "../missions/missionClient";

export const metrics: Record<DecisionMetric, [string, string]> = {
  "time-free": ["Disponibilità residua per orario", "min"], "time-margin": ["Margine aggregato dopo le ipotesi", "min"],
  "time-occupied": ["Tempo occupato", "min"], "time-overlap": ["Sovrapposizioni", "min"],
  "economic-minimum": ["Liquidità minima prudente", "EUR"], "economic-closing": ["Liquidità finale prudente", "EUR"],
  "strategic-affected": ["Entità interessate", "entità"],
};
export const operators = { eq: "=", lt: "<", lte: "≤", gte: "≥", gt: ">" };
export const riskLevels = { low: "Basso", medium: "Medio", high: "Alto" };
export const conditionLabels = { met: "Soddisfatta", unmet: "Non soddisfatta", unknown: "Indeterminata" };
export const labelRef = (ref: DecisionRef) => ref.id + ":" + ref.version;

export function blankDossier(mode: DecisionDossierInput["mode"] = "quick"): DecisionDossierInput {
  return { mode, scoring: false, description: "", problem: "", context: "", objectives: "", constraints: "",
    evidence: "", unknowns: "", assumptions: "", consequences: "", conclusion: "", decision: "", revisit: "",
    journal: null, alternatives: [], criteria: [], risks: [], conditions: [], steps: [], tree: [], notes: [], desiredFinish: null, sensitivity: null };
}
export function TextField({ label, value, set, long = false, required = false }: {
  label: string; value: string; set: (value: string) => void; long?: boolean; required?: boolean;
}) {
  return <label>{label}{long ? <textarea rows={2} value={value} onChange={(event) => set(event.target.value)} />
    : <input value={value} required={required} onChange={(event) => set(event.target.value)} />}</label>;
}
export function NumberField({ label, value, set, min, max, step = "any" }: {
  label: string; value: number | null; set: (value: number | null) => void; min?: number; max?: number; step?: number | "any";
}) {
  return <label>{label}<input type="number" step={step} min={min} max={max} value={value ?? ""}
    onChange={(event) => set(Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : null)} /></label>;
}
export function DateField({ label, value, set }: { label: string; value: string | null; set: (value: string | null) => void }) {
  return <label>{label}<input type="date" value={value ?? ""} onChange={(event) => set(event.target.value || null)} /></label>;
}
export function SelectField<T extends string>({ label, value, set, options, empty }: {
  label: string; value: T | ""; set: (value: T) => void; options: ReadonlyArray<readonly [T, string]>; empty?: string;
}) {
  return <label>{label}<select value={value} onChange={(event) => set(event.target.value as T)}>
    {empty && <option value="">{empty}</option>}
    {options.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
  </select></label>;
}
export const optionsOf = <T extends string>(source: Record<T, string>) => Object.entries(source) as [T, string][];
export const itemsOf = (items: { id: string; title: string }[]) => items.map((item) => [item.id, item.title || "Senza titolo"] as const);

export function RecordPicker({ kind, label, value, set, records }: {
  kind: "scenario" | "decision"; label: string; value: DecisionRef | null; set: (ref: DecisionRef | null) => void; records: StrategicRecord[];
}) {
  const match = records.some((item) => value && labelRef(item) === labelRef(value));
  const options = records.map((item) => [labelRef(item), `${item.title} · V${item.version}`] as const);
  const old = useMissionData<{ title: string; currentVersion: number }>(value && !match ? `/strategic/records/${value.id}?version=${value.version}` : null);
  if (value && !match) options.unshift([labelRef(value), `${old.data?.title ?? "Versione collegata"} · V${value.version}`]);
  return <div className="decision-flow">
    <SelectField label={label} value={value ? labelRef(value) : ""} empty="Nessun collegamento" options={options} set={(selected) => {
      const current = records.find((item) => labelRef(item) === selected);
      set(current ? { id: current.id, version: current.version } : null);
    }} />
    {value && <a target="_blank" rel="noopener" href={`#/strategy?section=${kind === "scenario" ? "scenarios" : "decision"}&record=${value.id}&version=${value.version}`}>Consulta {kind === "scenario" ? "scenario" : "diario"} · V{value.version} ↗</a>}
    {value && old.data && old.data.currentVersion !== value.version && <small>Disponibile una versione successiva. Questo collegamento conserva la versione iniziale.</small>}
  </div>;
}

export function EditorGroup({ title, children }: { title: string; children: ReactNode }) {
  return <section className="decision-group"><h4>{title}</h4>{children}</section>;
}
export function newAlternative(): DecisionAlternative {
  return { id: crypto.randomUUID(), title: "", scenario: null, ratings: [], opportunity: "", reversal: "", reversalMinutes: null, reversalCents: null };
}
