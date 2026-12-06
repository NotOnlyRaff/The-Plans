
import { useState } from "react";
import type { Cadence, EconomicAnalysis, EconomicChange, EconomicHypotheses, EconomicSnapshot } from "../../../../packages/contracts/economic.js";
import { missionRequest, useMissionData } from "../missions/missionClient";
import { formatMoney, inputMoney, parseEstimate, parseMoney } from "./money";

export interface EconomicDraft extends EconomicHypotheses {
  fingerprint?: string;
  reuse?: { id: string; version: number };
}
export function EconomicStudy({ draft, setDraft, snapshot, setSnapshot, from, to, advanced, timeChanges }: {
  draft: EconomicDraft; setDraft: (value: EconomicDraft) => void; snapshot?: EconomicSnapshot;
  setSnapshot: (value?: EconomicSnapshot) => void; from: string; to: string; advanced: boolean; timeChanges: number;
}) {
  const [notice, setNotice] = useState("");
  const [importing, setImporting] = useState(false);
  const [fields, setFields] = useState<HTMLFieldSetElement | null>(null);
  const [linkFields, setLinkFields] = useState<HTMLFieldSetElement | null>(null);
  const [debtFields, setDebtFields] = useState<HTMLFieldSetElement | null>(null);
  const [kind, setKind] = useState<EconomicChange["kind"]>("add");
  const [payoff, setPayoff] = useState(false);
  const [replaceLinked, setReplaceLinked] = useState(false);
  const [page, setPage] = useState(0);
  const current = snapshot?.from === from && snapshot?.to === to ? snapshot : undefined;
  const opening = draft.opening;
  const openingText = opening === null ? "" : opening.low === opening.high ? inputMoney(opening.central)
    : [opening.low, opening.central, opening.high].map(inputMoney).join(" / ");
  const sources = useMissionData<{ accounts: { id: string; title: string }[] }>(advanced && draft.selection.ledger ? "/economic/overview" : null);
  const forecast = current?.flows.filter((row) => row.state !== "actual" && !row.periodStart && !row.positionId) ?? [];
  const read = (box: HTMLFieldSetElement | null, name: string) => box?.querySelector<HTMLInputElement | HTMLSelectElement>('[name="' + name + '"]')?.value ?? "";
  function pick(selection: EconomicDraft["selection"]) {
    setDraft({ ...draft, selection, reuse: undefined, fingerprint: undefined });
    setSnapshot(undefined);
  }
  async function capture() {
    setImporting(true); setNotice("");
    try {
      const data = await missionRequest<EconomicSnapshot>("/economic/snapshot", { method: "POST", body: JSON.stringify({ from, to, selection: draft.selection }) });
      setSnapshot(data); setDraft({ ...draft, reuse: undefined, fingerprint: data.fingerprint }); setPage(0);
      setNotice("Fotografia economica acquisita.");
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
    finally { setImporting(false); }
  }
  function change() {
    setNotice("");
    try {
      const value = (name: string) => read(fields, name);
      let item: EconomicChange;
      if (kind === "add") {
        const amount = parseEstimate(value("economicAmount"));
        if (amount === null || !value("economicDay") || !value("economicTitle").trim()) throw Error("Indica nome, data e importo.");
        const cadence = value("economicCadence") as Cadence || "once";
        item = { kind, title: value("economicTitle"), direction: value("economicDirection") as "income" | "expense", day: value("economicDay"),
          until: value("economicUntil") || null, cadence, amount: typeof amount === "number" ? { low: amount, central: amount, high: amount } : amount };
      } else {
        const target = forecast.find((row) => row.key === value("economicTarget"));
        if (!target) throw Error("Seleziona un flusso della fotografia.");
        if (kind === "delay") {
          if (!value("economicDay")) throw Error("Indica la nuova data.");
          item = { kind, key: target.key, day: value("economicDay") };
        } else {
          const begin = value("effectiveFrom") || from, end = value("effectiveTo") || to;
          if (!begin || !end) throw Error("Indica il periodo di efficacia.");
          if (kind === "suspend") item = { kind, entryId: target.entryId, from: begin, to: end };
          else {
            const amount = parseEstimate(value("economicAmount"));
            if (amount === null) throw Error("Indica il nuovo importo.");
            item = { kind, entryId: target.entryId, from: begin, to: end, amount: typeof amount === "number" ? { low: amount, central: amount, high: amount } : amount };
          }
        }
      }
      setDraft({ ...draft, changes: [...draft.changes, item] });
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  }
  function addDebt() {
    try {
      const positionId = read(debtFields, "debt"), day = read(debtFields, "debtDay");
      const extraCents = payoff ? 0 : parseMoney(read(debtFields, "debtExtra"));
      if (!positionId || !day || extraCents === null || (!payoff && extraCents <= 0)) throw Error("Seleziona debito, data della rata e importo quando richiesto.");
      setDraft({ ...draft, debts: [...draft.debts, { positionId, day, extraCents, payoff, replaceLinked }] }); setNotice("");
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  }
  function link() {
    const time = read(linkFields, "timeIndex"), economy = read(linkFields, "economyIndex"), explanation = read(linkFields, "linkReason").trim();
    if (!time || !economy || !explanation) { setNotice("Seleziona entrambe le ipotesi e descrivi il collegamento."); return; }
    setDraft({ ...draft, links: [...draft.links, { timeChange: Number(time) - 1, economicChange: Number(economy) - 1, explanation }] });
    setNotice("");
  }
  return <section className="strat-time strat-wide" aria-label="Economic Intelligence">
    <h4>Economic Intelligence · EUR</h4>
    <div className="strat-filters">
      <label>Analisi economica<select value={draft.mode} onChange={(event) => {
        const mode = event.target.value as EconomicDraft["mode"];
        setDraft({ ...draft, mode, grouping: mode === "micro" ? "day" : "month" });
      }}><option value="macro">Macro</option><option value="micro">Micro</option><option value="dynamic">Dinamica</option></select></label>
      <label>Raggruppa saldi<select value={draft.grouping} onChange={(event) => setDraft({ ...draft, grouping: event.target.value as EconomicDraft["grouping"] })}>
        <option value="day">Giorno</option><option value="month">Mese</option><option value="year">Anno</option></select></label>
      <label>Liquidità iniziale ipotetica EUR<input name="studyOpening" defaultValue={openingText} /></label>
      <label>Riserva ipotetica EUR<input name="studyReserve" defaultValue={inputMoney(draft.reserveCents)} /></label>
    </div>
    <p>Gli importi possono essere singoli oppure minimo / centrale / massimo. Lascia vuoto il saldo ipotetico per usare quello della fotografia.</p>
    <fieldset><legend>Fonti economiche</legend>
      <label><input type="checkbox" checked={draft.selection.ledger} onChange={(event) => pick({ ...draft.selection, ledger: event.target.checked, accountIds: event.target.checked ? draft.selection.accountIds : [] })} /> Conti e flussi</label>
      <label><input type="checkbox" checked={draft.selection.positions} onChange={(event) => pick({ ...draft.selection, positions: event.target.checked })} /> Debiti, riserve e risparmio</label>
      <button type="button" disabled={!from || !to || importing} onClick={() => void capture()}>{current ? "Aggiorna fotografia economica" : "Importa fotografia economica"}</button>
    </fieldset>
    {advanced && draft.selection.ledger && <details><summary>Seleziona conti · nessuna selezione include tutti</summary>
      {(sources.data?.accounts ?? []).map((item) => <label key={item.id}><input type="checkbox" checked={draft.selection.accountIds.includes(item.id)} onChange={(event) =>
        pick({ ...draft.selection, accountIds: event.target.checked ? [...draft.selection.accountIds, item.id] : draft.selection.accountIds.filter((id) => id !== item.id) })} /> {item.title}</label>)}
      {sources.error && <p role="alert">{sources.error}</p>}
    </details>}
    {current && <details open={draft.mode === "micro" || undefined}><summary>Fotografia · {current.flows.length} flussi · {formatMoney(current.openingCents)} iniziali</summary>
      <div className="strat-outcome"><table><thead><tr><th>Data</th><th>Flusso</th><th>Importo</th><th>Stato</th></tr></thead><tbody>
        {current.flows.slice(page * 20, page * 20 + 20).map((item) => <tr key={item.key}><td>{item.day}</td><td>{item.title}</td><td>{formatMoney(item.cents)}</td><td>{flowStates[item.state]}</td></tr>)}
      </tbody></table></div>
      <div className="strat-actions"><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Precedenti</button>
        <button type="button" disabled={(page + 1) * 20 >= current.flows.length} onClick={() => setPage(page + 1)}>Successivi</button></div>
    </details>}
    <fieldset ref={setFields}><legend>Ipotesi economiche</legend>
      <label>Operazione<select value={kind} onChange={(event) => setKind(event.target.value as EconomicChange["kind"])}>
        <option value="add">Aggiungi flusso</option>
        {(advanced || draft.mode !== "macro") && <><option value="replace">Cambia importo da una data</option><option value="suspend">Sospendi per un periodo</option><option value="delay">Sposta scadenza</option></>}
      </select></label>
      {kind !== "add" ? <label>Previsione<select name="economicTarget"><option value="">Seleziona dalla fotografia</option>
        {forecast.map((row) => <option key={row.key} value={row.key}>{row.title} · {row.day}</option>)}</select></label>
        : <>
          <label>Nome ipotesi<input name="economicTitle" maxLength={160} /></label>
          <label>Direzione<select name="economicDirection"><option value="income">Entrata</option><option value="expense">Uscita</option></select></label>
          {(advanced || draft.mode === "dynamic") && <>
            <label>Ripetizione<select name="economicCadence"><option value="once">Una volta</option><option value="weekly">Settimanale</option><option value="monthly">Mensile</option><option value="yearly">Annuale</option></select></label>
            <label>Termine facoltativo<input type="date" name="economicUntil" /></label>
          </>}
        </>}
      {(kind === "add" || kind === "delay") && <label>Data ipotesi<input type="date" name="economicDay" /></label>}
      {(kind === "replace" || kind === "suspend") && <>
        <label>Efficace dal<input type="date" name="effectiveFrom" /></label><label>Efficace fino al<input type="date" name="effectiveTo" /></label>
      </>}
      {(kind === "add" || kind === "replace") && <label>Importo ipotesi EUR<input name="economicAmount" /></label>}
      <button type="button" disabled={draft.changes.length >= 150} onClick={change}>Aggiungi ipotesi economica</button>
    </fieldset>
    {advanced && !!current?.positions.some((row) => row.kind === "debt") && <fieldset ref={setDebtFields}><legend>Rimborso teorico</legend>
      <label>Debito<select name="debt"><option value="">Seleziona</option>{current.positions.filter((row) => row.kind === "debt").map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>Data rata<input type="date" name="debtDay" /></label>
      <label><input type="checkbox" checked={payoff} onChange={(event) => setPayoff(event.target.checked)} /> Estinzione teorica</label>
      {!payoff && <label>Extra EUR<input name="debtExtra" /></label>}
      <label><input type="checkbox" checked={replaceLinked} onChange={(event) => setReplaceLinked(event.target.checked)} /> Sostituisci le rate previste collegate nella variante</label>
      <button type="button" disabled={draft.debts.length >= 60} onClick={addDebt}>Aggiungi rimborso</button>
    </fieldset>}
    {advanced && timeChanges > 0 && draft.changes.length > 0 && <fieldset ref={setLinkFields}><legend>Collegamento esplicito a un’ipotesi temporale</legend>
      <label>Modifica temporale<select name="timeIndex"><option value="">Seleziona</option>{Array.from({ length: timeChanges }, (_, index) => <option key={index} value={index + 1}>Modifica {index + 1}</option>)}</select></label>
      <label>Ipotesi economica<select name="economyIndex"><option value="">Seleziona</option>{draft.changes.map((item, index) => <option key={index} value={index + 1}>{index + 1} · {item.kind === "add" ? item.title : actionLabels[item.kind]}</option>)}</select></label>
      <label>Relazione<input name="linkReason" maxLength={500} /></label><button type="button" disabled={draft.links.length >= 50} onClick={link}>Collega ipotesi</button>
    </fieldset>}
    {notice && <p role="status">{notice}</p>}
    <ul className="strat-list">
      {draft.changes.map((item, index) => <li key={"change" + index}>{index + 1} · {actionLabels[item.kind]} · {item.kind === "add" ? item.title + " · " + item.day + " · " + formatMoney(item.amount.central) : item.kind === "delay" ? item.day : item.from + " → " + item.to}
        <button type="button" onClick={() => setDraft({ ...draft, changes: draft.changes.filter((_, n) => n !== index),
          links: draft.links.filter((link) => link.economicChange !== index).map((link) => ({ ...link, economicChange: link.economicChange > index ? link.economicChange - 1 : link.economicChange })) })}>Rimuovi ipotesi</button></li>)}
      {draft.debts.map((item, index) => <li key={"debt" + index}>{item.day} · {item.payoff ? "Estinzione" : formatMoney(item.extraCents)} · {current?.positions.find((row) => row.id === item.positionId)?.title ?? "Debito"}
        <button type="button" onClick={() => setDraft({ ...draft, debts: draft.debts.filter((_, n) => n !== index) })}>Rimuovi rimborso</button></li>)}
      {draft.links.map((item, index) => <li key={"link" + index}>Tempo {item.timeChange + 1} ↔ Economia {item.economicChange + 1} · {item.explanation}
        <button type="button" onClick={() => setDraft({ ...draft, links: draft.links.filter((_, n) => n !== index) })}>Rimuovi collegamento</button></li>)}
    </ul>
  </section>;
}
const actionLabels = { add: "Aggiungi", replace: "Sostituisci importo", suspend: "Sospendi", delay: "Sposta" };
const flowStates = { actual: "Effettivo", planned: "Previsto", estimated: "Stimato", cancelled: "Annullato", hypothesis: "Ipotetico" };

export function EconomicOutcome({ data }: { data: EconomicAnalysis }) {
  const [page, setPage] = useState(0), [flowPage, setFlowPage] = useState(0);
  const comparison = [["Fotografia", data.original], ["Prudente", data.prudent], ["Favorevole", data.favorable], ["Sfavorevole", data.adverse]] as const;
  return <section className="strat-time" aria-label="Risultati economici">
    <h4>Liquidità proiettata · EUR</h4>
    <div className="strat-outcome"><table><thead><tr><th>Variante</th><th>Iniziale</th><th>Finale</th><th>Minimo</th><th>Prima sotto riserva</th><th>Prima negativa</th></tr></thead>
      <tbody>{comparison.map(([title, item]) => <tr key={title}><th scope="row">{title}</th>
        <td>{formatMoney(item.opening)}</td><td>{formatMoney(item.closing)}</td><td>{formatMoney(item.minimum)}</td>
        <td>{item.firstBelowReserve ?? "—"}</td><td>{item.firstNegative ?? "—"}</td></tr>)}</tbody></table>
    </div>
    <p>Riserva · {formatMoney(data.reserveCents)}. Ipotesi prudente: valori centrali inseriti.</p>
    <details><summary>Entrate, uscite e categorie</summary>
      <p>Effettive · {formatMoney(data.prudent.actualIncome)} entrate · {formatMoney(data.prudent.actualExpense)} uscite.</p>
      <p>Previste, stimate o ipotetiche · {formatMoney(data.prudent.expectedIncome)} entrate · {formatMoney(data.prudent.expectedExpense)} uscite.</p>
      <ul>{Object.entries(data.prudent.byCategory).map(([category, item]) => <li key={category}>{category} · +{formatMoney(item.income)} / −{formatMoney(item.expense)}</li>)}</ul>
    </details>
    <details><summary>Andamento prudente</summary><div className="strat-outcome"><table><thead><tr><th>Periodo</th><th>Entrate</th><th>Uscite</th><th>Flusso netto</th><th>Chiusura</th><th>Minimo</th></tr></thead>
      <tbody>{data.prudent.periods.slice(page * 20, page * 20 + 20).map((item) => <tr key={item.from}><td>{item.from} → {item.to}</td>
        <td>{formatMoney(item.inflow)}</td><td>{formatMoney(item.outflow)}</td><td>{formatMoney(item.net)}</td><td>{formatMoney(item.closing)}</td><td>{formatMoney(item.low)}</td></tr>)}</tbody></table></div>
      <div className="strat-actions"><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Precedenti</button><button type="button" disabled={(page + 1) * 20 >= data.prudent.periods.length} onClick={() => setPage(page + 1)}>Successivi</button></div>
    </details>
    <details><summary>Flussi della variante prudente</summary><ul className="strat-list">{data.flows.slice(flowPage * 20, flowPage * 20 + 20).map((item) => <li key={item.key}>
      {item.day} · {item.title} · {formatMoney(item.cents)} · {flowStates[item.state]}
    </li>)}</ul><div className="strat-actions"><button type="button" disabled={!flowPage} onClick={() => setFlowPage(flowPage - 1)}>Precedenti</button>
      <button type="button" disabled={(flowPage + 1) * 20 >= data.flows.length} onClick={() => setFlowPage(flowPage + 1)}>Successivi</button></div></details>
    {!!data.debts.length && <details><summary>Debiti simulati</summary>{data.debts.map(({ baseline, alternative }) => <p key={alternative.positionId}>
      {data.snapshot.positions.find((item) => item.id === alternative.positionId)?.title} · ultima rata {baseline.end ?? "—"} → {alternative.end ?? "—"} · interessi {formatMoney(baseline.totalInterest)} → {formatMoney(alternative.totalInterest)}
    </p>)}</details>}
    {!!data.savings.length && <details><summary>Risparmio previsto</summary>{data.savings.map((item) => <p key={item.id}>{item.title} · {formatMoney(item.earmarked)} / {formatMoney(item.target)}
      {" · target "}{item.reached ? "già raggiunto" : item.firstTarget ?? "non calcolabile nel periodo"} · contributo necessario {formatMoney(item.nextContribution)}{item.late ? " · in ritardo rispetto al target" : ""}</p>)}</details>}
    {!!data.input.links.length && <details><summary>Relazioni tra le dimensioni</summary><ul>{data.input.links.map((item, index) => <li key={index}>
      Tempo {item.timeChange + 1} ↔ Economia {item.economicChange + 1} · {item.explanation}
    </li>)}</ul></details>}
    <ul>{data.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
  </section>;
}
