
import { useState } from "react";
import { Vision } from "./Vision";
import { Horizon } from "./Horizon";
import { Outcome, Scenarios, type Scenario } from "./Scenarios";
import { Journal } from "./Journal";
import { DecisionLab } from "./DecisionLab";
import { EconomicCenter } from "../economic/EconomicCenter";
import { useMissionData } from "../missions/missionClient";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import "./strategic.css";

const sections = { horizon: "Orizzonte", vision: "Visione", economy: "Economia", scenarios: "Scenario Lab", lab: "Decision Lab", season: "Stagioni", review: "Revisioni", decision: "Decisioni" };

export function StrategicRoom({ route }: { route: string }) {
  const parameters = new URLSearchParams(route.split("?")[1]);
  const initial = parameters.get("section") ?? "horizon";
  const [section, setSection] = useState<keyof typeof sections>(Object.hasOwn(sections, initial) ? initial as keyof typeof sections : "horizon");
  const [source, setSource] = useState(parameters.get("record"));
  const [economicScenario, setEconomicScenario] = useState(false);
  return <main className="strat-room">
    <header className="strat-heading">
      <h1 id="page-title" tabIndex={-1}>Strategic Intelligence Room</h1>
      <nav className="strat-actions" aria-label="Pianificazione strategica">
        {Object.entries(sections).map(([id, label]) => <button key={id} type="button" aria-pressed={section === id} onClick={() => {
          setEconomicScenario(false);
          setSource(null);
          setSection(id as keyof typeof sections);
        }}>{label}</button>)}
      </nav>
    </header>
    {section === "horizon" && <Horizon initialEntity={parameters.get("entity") ?? undefined} />}
    {section === "vision" && <Vision />}
    {section === "economy" && <EconomicCenter onAnalyze={() => { setEconomicScenario(true); setSection("scenarios"); }} />}
    {source && (section === "scenarios" || section === "decision") && <SourceRecord id={source} version={parameters.get("version")} section={section} close={() => setSource(null)} />}
    {section === "scenarios" && !source && <Scenarios startWithEconomy={economicScenario} />}
    {section === "lab" && <DecisionLab />}
    {(section === "season" || section === "review" || section === "decision" && !source) && <Journal key={section} kind={section} />}
  </main>;
}

const journalLabels = { date: "Data", decision: "Decisione presa", expected: "Risultati attesi", observed: "Conseguenze osservate",
  context: "Contesto", reasons: "Motivazioni", alternatives: "Alternative", evidence: "Informazioni disponibili", assumptions: "Ipotesi", risks: "Rischi", lessons: "Lezioni apprese" };
function SourceRecord({ id, version, section, close }: { id: string; version: string | null; section: "scenarios" | "decision"; close: () => void }) {
  const source = useMissionData<StrategicRecord & { currentVersion: number }>(`/strategic/records/${encodeURIComponent(id)}${version ? `?version=${encodeURIComponent(version)}` : ""}`);
  const row = source.data;
  const kind = section === "scenarios" ? "scenario" : "decision";
  return <section className="strat-surface">
    <div className="strat-actions"><button type="button" onClick={close}>Apri elenco</button></div>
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
