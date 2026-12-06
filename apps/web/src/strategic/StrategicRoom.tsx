import { useState } from "react";
import { Vision } from "./Vision";
import { Horizon } from "./Horizon";
import { Outcome, Scenarios, type Scenario } from "./Scenarios";
import { Journal } from "./Journal";
import { DecisionLab } from "./DecisionLab";
import { IndicatorsOverview } from "./Indicators";
import { Seasons } from "./Seasons";
import { Reviews, useSignalCount } from "./Reviews";
import { EconomicCenter } from "../economic/EconomicCenter";
import { useMissionData } from "../missions/missionClient";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import "./strategic.css";

export const strategicSections = { horizon: "Orizzonte", vision: "Visione", indicators: "Indicatori", economy: "Economia", scenarios: "Scenario Lab", lab: "Decision Lab", season: "Stagioni", review: "Revisioni", decision: "Decisioni" } as const;
export type StrategicSection = keyof typeof strategicSections;

/** Every strategic surface lives here once; the Command Center projections open the same component. */
export function StrategicSurface({ section, parameters = new URLSearchParams(), onAnalyze, startWithEconomy = false, close }: { section: StrategicSection; parameters?: URLSearchParams; onAnalyze?: () => void; startWithEconomy?: boolean; close?: () => void }) {
  const source = parameters.get("record");
  switch (section) {
    case "horizon": return <Horizon initialEntity={parameters.get("entity") ?? undefined} />;
    case "vision": return <Vision />;
    case "indicators": return <IndicatorsOverview />;
    case "economy": return <EconomicCenter onAnalyze={onAnalyze ?? (() => undefined)} />;
    case "scenarios": return source ? <SourceRecord id={source} version={parameters.get("version")} section="scenarios" close={close} /> : <Scenarios startWithEconomy={startWithEconomy} />;
    case "lab": return <DecisionLab />;
    case "season": return <Seasons />;
    case "review": return <Reviews initialRecord={source ?? undefined} />;
    case "decision": return source ? <SourceRecord id={source} version={parameters.get("version")} section="decision" close={close} /> : <Journal />;
  }
}

export function StrategicRoom({ route }: { route: string }) {
  const parameters = new URLSearchParams(route.split("?")[1]);
  const initial = parameters.get("section") ?? "horizon";
  const [section, setSection] = useState<StrategicSection>(Object.hasOwn(strategicSections, initial) ? initial as StrategicSection : "horizon");
  const [source, setSource] = useState(parameters.get("record"));
  const [economicScenario, setEconomicScenario] = useState(false);
  const signals = useSignalCount();
  const shown = new URLSearchParams(section === initial ? parameters : undefined);
  if (source) shown.set("record", source); else shown.delete("record");
  return <main className="strat-room">
    <header className="strat-heading">
      <h1 id="page-title" tabIndex={-1}>Strategic Intelligence Room</h1>
      <nav className="strat-actions" aria-label="Pianificazione strategica">
        {Object.entries(strategicSections).map(([id, label]) => <button key={id} type="button" aria-pressed={section === id} onClick={() => {
          setEconomicScenario(false);
          setSource(null);
          setSection(id as StrategicSection);
        }}>{label}{id === "review" && signals > 0 && <span className="strat-badge" aria-label={`${signals} segnalazioni da rivedere`}>{signals}</span>}</button>)}
      </nav>
    </header>
    <StrategicSurface section={section} parameters={shown} startWithEconomy={economicScenario} onAnalyze={() => { setEconomicScenario(true); setSection("scenarios"); }}
      close={source && (section === "scenarios" || section === "decision") ? () => setSource(null) : undefined} />
  </main>;
}

const journalLabels = { date: "Data", decision: "Decisione presa", expected: "Risultati attesi", observed: "Conseguenze osservate",
  context: "Contesto", reasons: "Motivazioni", alternatives: "Alternative", evidence: "Informazioni disponibili", assumptions: "Ipotesi", risks: "Rischi", lessons: "Lezioni apprese" };
function SourceRecord({ id, version, section, close }: { id: string; version: string | null; section: "scenarios" | "decision"; close?: () => void }) {
  const source = useMissionData<StrategicRecord & { currentVersion: number }>(`/strategic/records/${encodeURIComponent(id)}${version ? `?version=${encodeURIComponent(version)}` : ""}`);
  const row = source.data;
  const kind = section === "scenarios" ? "scenario" : "decision";
  return <section className="strat-surface">
    {close && <div className="strat-actions"><button type="button" onClick={close}>Apri elenco</button></div>}
    {source.loading && <p role="status">Caricamento della versione…</p>}
    {(source.error || row && row.kind !== kind) && <p role="alert">{source.error ?? "Collegamento non disponibile."}</p>}
    {row?.kind === kind && <><h2>{row.title} · V{row.version}</h2>
      {row.currentVersion !== row.version && <p>La versione attuale è V{row.currentVersion}.</p>}
      {row.kind === "scenario" ? <Outcome data={row.data as unknown as Scenario} /> : <dl>
        {Object.entries(journalLabels).map(([field, label]) => row.data[field] ? <div key={field}><dt>{label}</dt><dd className="strat-text">{String(row.data[field])}</dd></div> : null)}
      </dl>}
    </>}
  </section>;
}
