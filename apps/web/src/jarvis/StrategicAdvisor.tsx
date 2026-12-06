import { useState } from "react";
import type { StrategicMode } from "@the-plan/contracts/agent";
import { aiRequest } from "./aiClient";
import { strategicModeLabels } from "./strategicLabels";

const basisLabels = { fact: "Fatto", estimate: "Stima / previsione", hypothesis: "Ipotesi", missing: "Dato mancante" } as const;
type Dimension = "time" | "economy" | "strategy";
const dimensionLabels: Record<Dimension, string> = { time: "Tempo", economy: "Economia", strategy: "Strategia" };

interface Advice {
  mode: StrategicMode; label: string; dimensions: Dimension[]; from: string; to: string; denied: string[]; recommendation: string | null;
  findings: { text: string; basis: keyof typeof basisLabels; source: string }[]; generatedAt: string;
}

const day = (offset = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date(Date.now() + offset * 86400000));

/**
 * Sprint 06.5 · Strategic Advisor locale: motori deterministici, nessuna chiamata AI, nulla esce dal computer.
 * Rispetta le autorizzazioni di consultazione locale. Per un'interpretazione generativa si usa la chat con una modalità strategica.
 */
export function StrategicAdvisor({ onAsk }: { onAsk: (mode: StrategicMode, text: string) => void }) {
  const [mode, setMode] = useState<StrategicMode>("advisor");
  const [dimensions, setDimensions] = useState<Set<Dimension>>(new Set(["strategy", "time"]));
  const [period, setPeriod] = useState({ from: day(), to: day(30) });
  const [advice, setAdvice] = useState<Advice>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    if (!dimensions.size) { setError("Scegli almeno una dimensione."); return; }
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({ mode, dimensions: [...dimensions].join(","), from: period.from, to: period.to });
      setAdvice(await aiRequest<Advice>(`/ai/strategic/advisor?${params}`));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Analisi non riuscita."); }
    finally { setBusy(false); }
  }

  return <div className="jv-ai__panel jv-strategic" aria-label="Strategic Advisor">
    <p className="jv-ai__detail">Analisi locale e deterministica: nessuna chiamata AI, nessun dato inviato. Ogni elemento dichiara se è un fatto, una stima, un'ipotesi o un dato mancante.</p>
    <div className="jv-ai__modes" role="group" aria-label="Modalità strategica">
      {(Object.keys(strategicModeLabels) as StrategicMode[]).map((id) => <button key={id} type="button" aria-pressed={mode === id} title={strategicModeLabels[id].hint} onClick={() => setMode(id)}>{strategicModeLabels[id].label}</button>)}
    </div>
    <fieldset className="jv-strategic__dims"><legend>Dimensioni</legend>
      {(Object.keys(dimensionLabels) as Dimension[]).map((id) => <label key={id} className="jv-ai__check">
        <input type="checkbox" checked={dimensions.has(id)} onChange={(event) => { const next = new Set(dimensions); if (event.target.checked) next.add(id); else next.delete(id); setDimensions(next); }} />
        {dimensionLabels[id]}
      </label>)}
    </fieldset>
    <div className="jv-strategic__period">
      <label>Dal <input type="date" value={period.from} onChange={(event) => setPeriod({ ...period, from: event.target.value })} /></label>
      <label>Al <input type="date" value={period.to} onChange={(event) => setPeriod({ ...period, to: event.target.value })} /></label>
      <button type="button" onClick={() => void run()} disabled={busy}>{busy ? "Analisi…" : "Analizza"}</button>
    </div>
    {error && <p role="alert" className="jv-ai__alert">{error}</p>}
    {advice && <section aria-label="Risultato del consulente">
      <h4>{advice.label} · {advice.dimensions.map((id) => dimensionLabels[id]).join(" + ")}</h4>
      {advice.denied.length > 0 && <p className="jv-ai__warning">Non consultato per autorizzazione locale revocata: {advice.denied.join(", ")}.</p>}
      <ul className="jv-strategic__findings">{advice.findings.map((finding, index) => <li key={index} data-basis={finding.basis}>
        <span className="jv-strategic__basis">{basisLabels[finding.basis]}</span> {finding.text} <small>· {finding.source}</small>
      </li>)}</ul>
      {!advice.findings.length && <p className="jv-ai__detail">Nessun elemento da segnalare con i dati attuali.</p>}
      {advice.recommendation && <p><strong>Prossimo passo:</strong> {advice.recommendation}</p>}
      <button type="button" onClick={() => onAsk(advice.mode, `Analizza la mia situazione strategica (${advice.dimensions.map((id) => dimensionLabels[id]).join(", ")}) dal ${advice.from} al ${advice.to}.`)}>
        Chiedi a JARVIS in modalità {advice.label}
      </button>
    </section>}
  </div>;
}
