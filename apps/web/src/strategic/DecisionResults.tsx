
import type { DecisionDossier, DecisionRow } from "../../../../packages/contracts/decision-lab.js";
import { conditionLabels, labelRef, metrics, operators } from "./decisionFields";
import { RiskMatrix } from "./DecisionRisks";

const format = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 });
const read = (value: number | null | undefined, unit = "") => value == null ? "Sconosciuto" : format.format(value) + (unit ? " " + unit : "");
const eligibilities = { eligible: "Ammissibile", blocked: "Vincolo violato", unknown: "Ammissibilità indeterminata" };
const origin = { scenario: "Scenario", manual: "Manuale", unknown: "Sconosciuto" };

function Matrix({ data, rows, title }: { data: DecisionDossier; rows: DecisionRow[]; title: string }) {
  if (!data.criteria.length || !rows.length) return null;
  return <div className="strat-outcome" aria-label={title} tabIndex={0}><table>
    <caption>{title}</caption><thead><tr><th>Alternativa</th>
      {data.criteria.map((criterion) => <th key={criterion.id}>{criterion.title} · {criterion.metric ? metrics[criterion.metric][1] : criterion.unit}
        <small>Scala {criterion.low}–{criterion.high} · {criterion.direction === "higher" ? "valori alti" : "valori bassi"}
          {data.scoring && ` · peso ${criterion.weight}`}{criterion.required && ` · vincolo ${operators[criterion.required.operator]} ${criterion.required.value}`}</small></th>)}
      <th>Ammissibilità</th>{data.scoring && <th>Punteggio / 100</th>}</tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{data.alternatives.find((item) => item.id === row.id)?.title}</th>
      {row.cells.map((cell, index) => {
        const criterion = data.criteria[index]!;
        return <td key={cell.criterionId}>{read(cell.value)}
          {cell.value !== null && <small>{origin[cell.source]}{data.scoring && cell.normalized !== null && ` · ${read(cell.normalized)} / 100`}
            {cell.contribution !== null && ` · contributo ${read(cell.contribution)}`}</small>}
          {cell.threshold && <small>{conditionLabels[cell.threshold]}</small>}
          {data.alternatives.find((item) => item.id === row.id)?.ratings.find((item) => item.criterionId === criterion.id)?.evidence && <details>
            <summary>Evidenza</summary>{data.alternatives.find((item) => item.id === row.id)?.ratings.find((item) => item.criterionId === criterion.id)?.evidence}
          </details>}
        </td>;
      })}
      <td>{eligibilities[row.eligibility]}</td>{data.scoring && <td>{row.score == null ? "Non calcolato" : read(row.score)}</td>}</tr>)}</tbody>
  </table></div>;
}

export function DecisionResults({ data }: { data: DecisionDossier }) {
  const sources = new Map(data.result.scenarios.map((scenario) => [labelRef(scenario), scenario]));
  const periods = new Set(data.result.scenarios.map((item) => item.from + ":" + item.to));
  const path = data.result.path;
  const steps = new Map(data.steps.map((step) => [step.id, step]));
  const nodes = new Map(data.tree.map((node) => [node.id, node]));
  return <section className="decision-flow" aria-label="Risultati del dossier">
    {periods.size > 1 && <p role="status">Le alternative coprono periodi diversi. I totali usano il periodo originale di ciascuno scenario.</p>}
    {data.alternatives.some((entry) => entry.scenario) && <div className="strat-outcome" tabIndex={0} aria-label="Conseguenze per dimensione">
      <table><caption>Conseguenze e risorse delle alternative</caption>
        <thead><tr><th>Alternativa</th><th>Tempo</th><th>Economia</th><th>Strategia</th></tr></thead>
        <tbody>{data.alternatives.map((alternative) => {
          const scenario = alternative.scenario ? sources.get(labelRef(alternative.scenario)) : undefined;
          return <tr key={alternative.id}><th scope="row">{alternative.title}{scenario && <small>
            <a target="_blank" rel="noopener" href={`#/strategy?section=scenarios&record=${scenario.id}&version=${scenario.version}`}>{scenario.title} · V{scenario.version} ↗</a>
            <br />{scenario.from} → {scenario.to}</small>}</th>
            <td>{scenario?.time ? <>Residuo {read(scenario.metrics["time-free"], "min")}<br />Occupato {read(scenario.metrics["time-occupied"], "min")}<br />
              Sovrapposto {read(scenario.metrics["time-overlap"], "min")}<br />Vincoli violati {read(scenario.constraints)}</> : "Dimensione non analizzata"}</td>
            <td>{scenario?.economy ? <>Finale {read(scenario.metrics["economic-closing"], "EUR")}<br />Minimo {read(scenario.metrics["economic-minimum"], "EUR")}
              {scenario.reserveBreach && <><br />Sotto riserva dal {scenario.reserveBreach}</>}</> : "Dimensione non analizzata"}</td>
            <td>{scenario?.strategy ? <>Entità interessate · {read(scenario.metrics["strategic-affected"])}</> : "Dimensione non analizzata"}</td></tr>;
        })}</tbody>
      </table>
    </div>}
    {data.result.scenarios.flatMap((scenario) => scenario.warnings.length ? [<details key={labelRef(scenario)}>
      <summary>Ipotesi e limiti · {scenario.title} V{scenario.version}</summary><ul>{scenario.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
    </details>] : [])}
    {data.result.scenarios.flatMap((scenario) => scenario.changes && (scenario.changes.occupiedMinutes !== null || scenario.changes.closingEuros !== null
      || scenario.changes.displaced.length || scenario.changes.opportunities.length || scenario.changes.constraints.length) ? [<details key={labelRef(scenario)}>
        <summary>Variazioni rispetto alla fotografia · {scenario.title} V{scenario.version}</summary>
        {scenario.changes.occupiedMinutes !== null && <p>Δ tempo occupato · {read(scenario.changes.occupiedMinutes, "min")}</p>}
        {scenario.changes.closingEuros !== null && <p>Δ saldo finale · {read(scenario.changes.closingEuros, "EUR")}</p>}
        {scenario.changes.displaced.map((item, index) => <p key={index}>Impegno rimosso · {item}</p>)}
        {scenario.changes.opportunities.map((item, index) => <p key={index}>Opportunità dichiarata · {item}</p>)}
        {scenario.changes.constraints.map((item, index) => <p key={index}>Vincolo o risorsa dichiarata · {item}</p>)}
      </details>] : [])}
    <Matrix data={data} rows={data.result.matrix} title="Matrice decisionale" />
    {data.alternatives.some((item) => item.opportunity || item.reversal || item.reversalCents !== null || item.reversalMinutes !== null) && <details>
      <summary>Costo opportunità e reversibilità</summary>
      <ul className="strat-list">{data.alternatives.map((item) => <li key={item.id}><strong>{item.title}</strong>
        <p>Rinuncia dichiarata · {item.opportunity || "Sconosciuta"}</p><p>Ripristino · {read(item.reversalMinutes, "min")} · {read(item.reversalCents === null ? null : item.reversalCents / 100, "EUR")}</p>
        {item.reversal && <p>{item.reversal}</p>}</li>)}</ul>
    </details>}
    <RiskMatrix risks={data.risks} />
    {data.result.conditions.length > 0 && <section><h4>Condizioni e indicatori</h4>
      <ul className="strat-list">{data.result.conditions.map((item) => {
        const condition = data.conditions.find((entry) => entry.id === item.id)!;
        return <li key={item.id}><strong>{condition.title} · {conditionLabels[item.status]}</strong>
          <small>Osservato: {item.observed === null ? "Sconosciuto" : typeof item.observed === "boolean" ? item.observed ? "Sì" : "No" : String(item.observed)} · Soglia {operators[condition.operator]} {typeof condition.target === "boolean" ? condition.target ? "Sì" : "No" : condition.target}</small>
          {condition.response && <p>{condition.response}</p>}</li>;
      })}</ul></section>}
    {path.status !== "empty" && <section className="decision-flow">
      <h4>Backcasting e percorso critico</h4>
      {path.status !== "ok" ? <p>{path.status === "cycle" ? "Ciclo o passaggi a valle del ciclo" : "Durate mancanti"}: {path.unresolved.map((id) => steps.get(id)?.title).join(", ")}</p>
        : <><p>Durata teorica · {path.duration} min. La fattibilità nel calendario richiede l’analisi per orari.</p>
          <div className="strat-outcome" tabIndex={0} aria-label="Tempi del percorso critico"><table>
            <thead><tr><th>Passaggio</th><th>Anticipato</th><th>Posticipato</th><th>Margine</th><th>Data desiderata</th><th>Avvio a ritroso</th></tr></thead>
            <tbody>{path.steps.map((item) => <tr key={item.id}><th>{steps.get(item.id)?.title}{item.critical && " · Critico"}</th>
              <td>{item.start}–{item.finish} min</td><td>{item.latestStart}–{item.latestFinish} min</td><td>{item.slack} min</td>
              <td>{steps.get(item.id)?.desiredDate ?? "—"}</td><td>{item.backcast ?? "—"}</td></tr>)}</tbody>
          </table></div></>}
    </section>}
    {data.result.tree.length > 0 && <section><h4>Albero decisionale</h4><ul className="strat-list">
      {data.result.tree.map((result) => {
        const node = nodes.get(result.id)!;
        return <li key={result.id}><strong>{node.title}</strong>
          {node.parentId && <small>Ramo di {nodes.get(node.parentId)?.title}{node.probabilityBps !== null && ` · ${node.probabilityBps / 100}%`}</small>}
          {node.condition && <p>{node.condition}</p>}
          <span>{result.expected !== null ? `${node.kind === "event" ? "Valore atteso" : "Valore dichiarato"} · ${read(result.expected, result.unit ?? "")}` : result.reason}</span>
        </li>;
      })}
    </ul></section>}
    {data.result.sensitivity.length > 0 && <section className="decision-flow"><h4>Analisi di sensibilità</h4>
      {data.result.sensitivity.map((item) => <details key={item.variant} open={item.variant === "Riferimento"}><summary>{item.variant} ·
        {" "}{read(item.input === null || data.sensitivity?.axis !== "economic-opening" ? item.input : item.input / 100)} → {read(item.observed, item.metric ? metrics[item.metric][1] : "")}
        {item.delta !== null && ` · Δ ${read(item.delta)}`}{item.reserveBreach && ` · sotto riserva dal ${item.reserveBreach}`}</summary>
        <Matrix data={data.sensitivity?.axis === "weight" && item.input !== null ? { ...data,
          criteria: data.criteria.map((criterion) => criterion.id === data.sensitivity?.criterionId ? { ...criterion, weight: item.input! } : criterion) } : data}
          rows={item.rows} title={item.variant} />
      </details>)}
    </section>}
    {data.notes.length > 0 && <section><h4>SWOT, pre-mortem e Red Team</h4><ul className="strat-list">
      {data.notes.map((item) => <li key={item.id}><strong>{{ strength: "Forza", weakness: "Debolezza", opportunity: "Opportunità", threat: "Minaccia",
        failure: "Possibile causa di fallimento", objection: "Obiezione" }[item.kind]}</strong>
        <p>{item.statement}</p>{item.evidence && <p>Evidenza · {item.evidence}</p>}{item.response && <p>Risposta · {item.response}</p>}</li>)}
    </ul></section>}
    {data.conclusion && <section><h4>Conclusione</h4><p className="strat-text">{data.conclusion}</p></section>}
    {data.decision && <section><h4>Decisione registrata</h4><p className="strat-text">{data.decision}</p></section>}
    {data.revisit && <p>Rivalutazione · {data.revisit}</p>}
  </section>;
}
