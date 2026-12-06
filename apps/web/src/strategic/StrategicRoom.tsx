
import { useState } from "react";
import { Vision } from "./Vision";
import { Horizon } from "./Horizon";
import { Scenarios } from "./Scenarios";
import { Journal } from "./Journal";
import { EconomicCenter } from "../economic/EconomicCenter";
import "./strategic.css";

const sections = { horizon: "Orizzonte", vision: "Visione", economy: "Economia", scenarios: "Scenario Lab", season: "Stagioni", review: "Revisioni", decision: "Decisioni" };

export function StrategicRoom() {
  const [section, setSection] = useState<keyof typeof sections>("horizon");
  const [economicScenario, setEconomicScenario] = useState(false);
  return <main className="strat-room">
    <header className="strat-heading">
      <h1 id="page-title" tabIndex={-1}>Strategic Intelligence Room</h1>
      <nav className="strat-actions" aria-label="Pianificazione strategica">
        {Object.entries(sections).map(([id, label]) => <button key={id} type="button" aria-pressed={section === id} onClick={() => {
          setEconomicScenario(false);
          setSection(id as keyof typeof sections);
        }}>{label}</button>)}
      </nav>
    </header>
    {section === "horizon" && <Horizon />}
    {section === "vision" && <Vision />}
    {section === "economy" && <EconomicCenter onAnalyze={() => { setEconomicScenario(true); setSection("scenarios"); }} />}
    {section === "scenarios" && <Scenarios startWithEconomy={economicScenario} />}
    {(section === "season" || section === "review" || section === "decision") && <Journal key={section} kind={section} />}
  </main>;
}
