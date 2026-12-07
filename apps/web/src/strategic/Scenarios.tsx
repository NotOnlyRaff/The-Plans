
import { lazy, Suspense, useState, type FormEvent } from "react";
import type { HorizonData, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import type { TimeAnalysis, TimeSnapshot } from "../../../../packages/contracts/strategic-time.js";
import type { EconomicAnalysis, EconomicSnapshot } from "../../../../packages/contracts/economic.js";
import { EconomicOutcome, EconomicStudy, type EconomicDraft } from "../economic/EconomicStudy";
import { formatMoney, parseEstimate, parseMoney } from "../economic/money";
import { newStudy, TemporalOutcome, TemporalStudy, type StudyDraft } from "./TemporalStudy";
import type { ImpactAnalysis, ImpactSnapshot } from "../../../../packages/contracts/strategic-impact.js";
import { ImpactOutcome, ImpactStudy, type ImpactDraft } from "./ImpactStudy";

type Range = { low: number; expected: number; high: number };
type Variant = { adverse: number; central: number; favorable: number };
type Risk = { cause: string; consequence: string; impact: number; probability: number | null; prevention: string; contingency: string; stopCondition: string };
export type Scenario = {
  from: string; to: string; assumptions: string;
  temporal: Record<string, Range | null> | null;
  temporalAnalysis?: TimeAnalysis;
  economic: (Record<string, Range | null> & { currency?: string }) | null;
  economicAnalysis?: EconomicAnalysis;
  strategic: { change: string; goalId?: string | null; opportunity: string; constraint: string } | null;
  strategicAnalysis?: ImpactAnalysis;
  affectedGoals?: { id: string; title: string; direct: boolean }[];
  risks: Risk[];
  baseline?: string; limitations: string[];
  results: { timeMinutes: Variant | null; endingCents: Variant | null; reserveMarginCents: Variant | null };
};
const timeFields = { available: "Capacità totale", fixed: "Impegni fissi", flexible: "Impegni flessibili", rest: "Riposo", travel: "Spostamenti", buffer: "Margine imprevisti" };
const moneyFields = { opening: "Liquidità iniziale", income: "Entrate totali", expense: "Uscite totali", reserve: "Riserva minima" };
const euro = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
function parseRange(value: FormDataEntryValue | null, money: boolean) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const values = raw.split("/").map((part) => {
    const number = part.trim().replace(",", ".");
    if (!(money ? /^-?\d+(?:\.\d{1,2})?$/u : /^\d+$/u).test(number)) throw new Error("Usa un valore numerico oppure minimo / centrale / massimo.");
    if (!money) return Number(number);
    const [whole, fraction = ""] = number.replace(/^-/, "").split(".");
    return (Number(whole) * 100 + Number(fraction.padEnd(2, "0"))) * (number.startsWith("-") ? -1 : 1);
  });
  if (values.length === 1) return values[0];
  if (values.length !== 3) throw new Error("Indica tre valori per ogni intervallo.");
  return { low: values[0], expected: values[1], high: values[2] };
}
function formatRange(value: Range | null | undefined, money: boolean) {
  if (!value) return "";
  const divisor = money ? 100 : 1;
  return value.low === value.high ? String(value.expected / divisor) : [value.low, value.expected, value.high].map((n) => n / divisor).join(" / ");
}

const GuidedAnalysis = lazy(() => import("./GuidedAnalysis").then((module) => ({ default: module.GuidedAnalysis })));

/** Sprint 06.5 · three modes on the same engine: quick and advanced (the scenario form) and guided (with JARVIS). */
function LabModes({ guided, onChange }: { guided: boolean; onChange: (guided: boolean) => void }) {
  return <div className="strat-actions" role="group" aria-label="Modalità di analisi">
    <button type="button" aria-pressed={!guided} onClick={() => onChange(false)}>Analisi rapida o avanzata</button>
    <button type="button" aria-pressed={guided} onClick={() => onChange(true)}>Analisi guidata</button>
  </div>;
}

export function Scenarios({ startWithEconomy = false }: { startWithEconomy?: boolean }) {
  const [offset, setOffset] = useState(0);
  const list = useMissionData<{ items: StrategicRecord<Scenario>[]; fingerprint: string | null; hasMore: boolean }>(`/strategic/records?kind=scenario&offset=${offset}`);
  const [edit, setEdit] = useState<{ record: StrategicRecord<Scenario>; duplicate: boolean }>();
  const [compared, setCompared] = useState<StrategicRecord<Scenario>[]>([]);
  const [notice, setNotice] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [guided, setGuided] = useState(false);
  async function save(title: string, data: object) {
    const record = edit?.duplicate ? undefined : edit?.record;
    await missionRequest(record ? `/strategic/records/${record.id}` : "/strategic/records", {
      method: record ? "PATCH" : "POST", body: JSON.stringify({ kind: "scenario", title, version: record?.version, data }),
    });
    setEdit(undefined); setFormKey((key) => key + 1); setOffset(0); setNotice("Scenario salvato.");
    announceMissionChange();
  }
  if (guided) return <section className="strat-surface">
    <h2>Scenario Lab</h2>
    <LabModes guided onChange={setGuided} />
    <Suspense fallback={<p role="status">Apertura…</p>}><GuidedAnalysis /></Suspense>
  </section>;
  return <section className="strat-surface">
    <h2>Scenario Lab</h2>
    <LabModes guided={false} onChange={setGuided} />
    <ScenarioForm key={formKey} initial={edit?.record} startWithEconomy={startWithEconomy} duplicate={edit?.duplicate ?? false} save={save} cancel={() => { setEdit(undefined); setFormKey((key) => key + 1); }} />
    {notice && <p role="status">{notice}</p>}
    {list.error && <p role="alert">{list.error}</p>}
    <ul className="strat-list">{list.data?.items.map((record) => <li key={record.id}>
      <strong>{record.title}</strong><small>Versione {record.version}</small>
      {record.data.temporalAnalysis && <SnapshotFreshness id={record.id} dimension="time" />}
      {record.data.economicAnalysis && <SnapshotFreshness id={record.id} dimension="economic" />}
      {record.data.strategicAnalysis && <SnapshotFreshness id={record.id} dimension="impact" />}
      {!record.data.temporalAnalysis && !record.data.economicAnalysis && !record.data.strategicAnalysis && record.data.baseline !== list.data?.fingerprint && <p>Il piano di partenza è cambiato.</p>}
      <details><summary>Risultati</summary><Outcome data={record.data} /></details>
      <div className="strat-actions">
        <button type="button" onClick={() => { setEdit({ record, duplicate: false }); setFormKey((key) => key + 1); setNotice(""); }}>Modifica</button>
        <button type="button" onClick={() => { setEdit({ record, duplicate: true }); setFormKey((key) => key + 1); setNotice(""); }}>Duplica</button>
        <button type="button" aria-pressed={compared.some((item) => item.id === record.id)} onClick={() => setCompared((previous) => previous.some((item) => item.id === record.id) ? previous.filter((item) => item.id !== record.id) : [...previous.slice(-3), record])}>Confronta</button>
      </div>
    </li>)}</ul>
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!list.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
    {compared.length >= 2 && <section aria-label="Confronto scenari"><h3>Confronto</h3><TemporalComparison records={compared} /><EconomicComparison records={compared} /><div className="strat-compare">{compared.map((record) => <div key={record.id}><h4>{record.title} · V{record.version}</h4><Outcome data={record.data} /></div>)}</div></section>}
  </section>;
}
function ScenarioForm({ initial, startWithEconomy, duplicate, save, cancel }: {
  initial?: StrategicRecord<Scenario>; startWithEconomy: boolean; duplicate: boolean; save: (title: string, data: object) => Promise<void>; cancel: () => void;
}) {
  const [temporal, time] = useState(initial ? Boolean(initial.data.temporal) : !startWithEconomy);
  const [legacy, setLegacy] = useState(Boolean(initial?.data.temporal && !initial.data.temporalAnalysis));
  const [from, setFrom] = useState(initial?.data.from ?? "");
  const [to, setTo] = useState(initial?.data.to ?? "");
  const [snapshot, setSnapshot] = useState<TimeSnapshot | undefined>(initial?.data.temporalAnalysis?.snapshot);
  const [study, setStudy] = useState<StudyDraft>(() => initial?.data.temporalAnalysis
    ? { ...initial.data.temporalAnalysis.input, reuse: { id: initial.id, version: initial.version }, fingerprint: initial.data.temporalAnalysis.snapshot.fingerprint }
    : newStudy());
  const [economic, money] = useState(initial ? Boolean(initial.data.economic) : startWithEconomy);
  const [legacyEconomy, setLegacyEconomy] = useState(Boolean(initial?.data.economic && !initial.data.economicAnalysis));
  const [economicSnapshot, setEconomicSnapshot] = useState<EconomicSnapshot | undefined>(initial?.data.economicAnalysis?.snapshot);
  const [economicDraft, setEconomicDraft] = useState<EconomicDraft>(() => initial?.data.economicAnalysis
    ? { ...initial.data.economicAnalysis.input, reuse: { id: initial.id, version: initial.version }, fingerprint: initial.data.economicAnalysis.snapshot.fingerprint }
    : { mode: "macro", grouping: "month", selection: { ledger: true, positions: true, accountIds: [] }, opening: null, reserveCents: null, changes: [], debts: [], links: [] });
  const [strategic, strategy] = useState(Boolean(initial?.data.strategic));
  const [legacyStrategy, setLegacyStrategy] = useState(Boolean(initial?.data.strategic && !initial.data.strategicAnalysis));
  const horizon = useMissionData<HorizonData>(strategic && legacyStrategy ? "/strategic/horizon" : null);
  const [impactSnapshot, setImpactSnapshot] = useState<ImpactSnapshot | undefined>(initial?.data.strategicAnalysis?.snapshot);
  const [impact, setImpact] = useState<ImpactDraft>(() => initial?.data.strategicAnalysis
    ? { ...initial.data.strategicAnalysis.input, reuse: { id: initial.id, version: initial.version }, fingerprint: initial.data.strategicAnalysis.snapshot.fingerprint }
    : { changes: [], links: [] });
  const [advanced, setAdvanced] = useState(Boolean(initial?.data.risks.length || initial?.data.temporalAnalysis?.input.constraints.length));
  const [risks, setRisks] = useState(initial?.data.risks ?? []);
  const [preview, setPreview] = useState<Scenario>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const saving = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save";
    const read = (keys: string[], cents = false) => Object.fromEntries(keys.map((key) => [key, parseRange(fields.get(key), cents)]));
    setError(""); setBusy(true);
    try {
      const data = {
        from: fields.get("from"), to: fields.get("to"), assumptions: fields.get("assumptions"),
        temporal: temporal && legacy ? read(Object.keys(timeFields)) : null,
        temporalStudy: temporal && !legacy
          ? { ...study, fingerprint: study.fingerprint ?? preview?.temporalAnalysis?.snapshot.fingerprint }
          : null,
        economic: economic && legacyEconomy ? { ...read(Object.keys(moneyFields), true), currency: "EUR" } : null,
        economicStudy: economic && !legacyEconomy ? {
          ...economicDraft, opening: parseEstimate(String(fields.get("studyOpening") ?? "")), reserveCents: parseMoney(fields.get("studyReserve")),
          fingerprint: economicDraft.fingerprint ?? preview?.economicAnalysis?.snapshot.fingerprint,
        } : null,
        strategic: strategic ? { change: fields.get("change"), goalId: fields.get("goalId"), opportunity: fields.get("opportunity"), constraint: fields.get("constraint") } : null,
        strategicStudy: strategic && !legacyStrategy
          ? { ...impact, fingerprint: impact.fingerprint ?? preview?.strategicAnalysis?.snapshot.fingerprint } : null,
        risks,
      };
      if (saving) await save(String(fields.get("title")), data);
      else setPreview(await missionRequest<Scenario>("/strategic/simulate", { method: "POST", body: JSON.stringify(data) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Analisi non riuscita."); }
    finally { setBusy(false); }
  }
  function changeDates(value: string, field: "from" | "to") {
    if (field === "from") setFrom(value); else setTo(value);
    setSnapshot(undefined);
    setStudy((current) => ({ ...current, fingerprint: undefined, reuse: undefined }));
    setEconomicSnapshot(undefined);
    setEconomicDraft((current) => ({ ...current, fingerprint: undefined, reuse: undefined }));
  }
  return <form className="strat-form" onChange={() => setPreview(undefined)} onSubmit={(event) => void submit(event)}>
    <h3>{initial ? duplicate ? "Duplica scenario" : "Modifica scenario" : "Nuovo scenario"}</h3>
    <label>Titolo<input name="title" required defaultValue={initial && (duplicate ? `${initial.title.slice(0, 150)} (copia)` : initial.title)} maxLength={160} /></label>
    <label>Dal<input name="from" type="date" required value={from} onChange={(event) => changeDates(event.target.value, "from")} /></label>
    <label>Al<input name="to" type="date" required value={to} onChange={(event) => changeDates(event.target.value, "to")} /></label>
    <fieldset className="strat-wide"><legend>Dimensioni da analizzare</legend>
      <label><input type="checkbox" checked={temporal} onChange={(event) => {
        time(event.target.checked);
        if (!event.target.checked) {
          setEconomicDraft((current) => ({ ...current, links: [] }));
          setImpact((current) => ({ ...current, links: current.links.filter((link) => link.from !== "time") }));
        }
      }} /> Tempo</label>
      <label><input type="checkbox" checked={economic} onChange={(event) => {
        money(event.target.checked);
        if (!event.target.checked) setImpact((current) => ({ ...current, links: current.links.filter((link) => link.from !== "economy") }));
      }} /> Economia</label>
      <label><input type="checkbox" checked={strategic} onChange={(event) => strategy(event.target.checked)} /> Strategia</label>
      <label><input type="checkbox" checked={advanced} onChange={(event) => setAdvanced(event.target.checked)} /> Analisi avanzata</label>
    </fieldset>
    {economic && !legacyEconomy && <p className="strat-wide">Orizzonte condiviso: {temporal ? "fino a 366 giorni con Tempo attivo" : "fino a 1.830 giorni"}.</p>}
    {(temporal && legacy || economic && legacyEconomy) && <p className="strat-wide">Totali del periodo. Lascia vuoti i dati sconosciuti e inserisci 0 quando il valore è zero. Per un intervallo usa minimo / centrale / massimo.</p>}
    {temporal && legacy && <fieldset className="strat-wide"><legend>Tempo · totali dello scenario precedente</legend>{Object.entries(timeFields).map(([id, label]) => <label key={id}>{label}<input name={id} defaultValue={formatRange(initial?.data.temporal?.[id], false)} /></label>)}
      <button type="button" onClick={() => setLegacy(false)}>Usa Temporal Intelligence</button>
    </fieldset>}
    {temporal && !legacy && <TemporalStudy draft={study} setDraft={(value) => {
      if (value.changes.length < study.changes.length) setEconomicDraft((current) => ({ ...current, links: [] }));
      if (value.changes.length < study.changes.length) setImpact((current) => ({ ...current, links: current.links.filter((link) => link.from !== "time") }));
      setStudy(value); setPreview(undefined);
    }} snapshot={snapshot} setSnapshot={setSnapshot} from={from} to={to} advanced={advanced} />}
    {economic && legacyEconomy && <fieldset className="strat-wide"><legend>Economia · totali dello scenario precedente</legend>{Object.entries(moneyFields).map(([id, label]) => <label key={id}>{label}<input name={id} defaultValue={formatRange(initial?.data.economic?.[id], true)} /></label>)}
      <button type="button" onClick={() => setLegacyEconomy(false)}>Usa Economic Intelligence</button>
    </fieldset>}
    {economic && !legacyEconomy && <EconomicStudy draft={economicDraft} setDraft={(value) => {
      if (value.changes.length < economicDraft.changes.length) setImpact((current) => ({ ...current, links: current.links.filter((link) => link.from !== "economy") }));
      setEconomicDraft(value); setPreview(undefined);
    }}
      snapshot={economicSnapshot} setSnapshot={setEconomicSnapshot} from={from} to={to} advanced={advanced} timeChanges={temporal && !legacy ? study.changes.length : 0} />}
    {strategic && <fieldset className="strat-wide"><legend>Strategia</legend>
      {legacyStrategy && <label>Obiettivo di partenza<select name="goalId" defaultValue={initial?.data.strategic?.goalId ?? ""}>
        <option value="">Nessuno</option>
        {horizon.data?.entities.filter((entry) => entry.kind === "goal").map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>}
      <label>Cambiamento simulato<textarea name="change" required={legacyStrategy} defaultValue={initial?.data.strategic?.change} /></label>
      <label>Opportunità<textarea name="opportunity" defaultValue={initial?.data.strategic?.opportunity} /></label>
      <label>Vincolo<textarea name="constraint" defaultValue={initial?.data.strategic?.constraint} /></label>
      {legacyStrategy && <button type="button" onClick={() => setLegacyStrategy(false)}>Usa Strategic Impact Engine</button>}
    </fieldset>}
    {strategic && !legacyStrategy && <ImpactStudy draft={impact} set={(value) => { setImpact(value); setPreview(undefined); }}
      snapshot={impactSnapshot} setSnapshot={setImpactSnapshot} timeCount={temporal && !legacy ? study.changes.length : 0}
      economyCount={economic && !legacyEconomy ? economicDraft.changes.length : 0} />}
    <label className="strat-wide">Ipotesi<textarea name="assumptions" defaultValue={initial?.data.assumptions} /></label>
    {advanced && <section className="strat-wide"><h4>Rischi</h4>{risks.map((risk, index) => {
      const change = (patch: Partial<Risk>) => setRisks((old) => old.map((entry, pos) => pos === index ? { ...entry, ...patch } : entry));
      return <fieldset key={index}><legend>Rischio {index + 1}</legend>
        {Object.entries({ cause: "Causa", consequence: "Conseguenza", prevention: "Prevenzione", contingency: "Alternativa", stopCondition: "Condizione di arresto" }).map(([key, label]) =>
          <label key={key}>{label}<input value={String(risk[key as keyof Risk])} onChange={(event) => change({ [key]: event.target.value })} /></label>)}
        <label>Impatto<select value={risk.impact} onChange={(event) => change({ impact: Number(event.target.value) })}><option value="1">Basso</option><option value="2">Medio</option><option value="3">Alto</option></select></label>
        <label>Probabilità nota (%)<input type="number" min="0" max="100" value={risk.probability ?? ""} onChange={(event) => change({ probability: event.target.value === "" ? null : Number(event.target.value) })} /></label>
        <button type="button" onClick={() => { setPreview(undefined); setRisks((old) => old.filter((_, pos) => pos !== index)); }}>Rimuovi rischio</button>
      </fieldset>;
    })}
    <button type="button" disabled={risks.length >= 30} onClick={() => { setPreview(undefined); setRisks((old) => [...old, { cause: "", consequence: "", impact: 2, probability: null, prevention: "", contingency: "", stopCondition: "" }]); }}>Aggiungi rischio</button></section>}
    {error && <p className="strat-wide" role="alert">{error}</p>}
    <div className="strat-actions strat-wide">
      <button value="preview" disabled={busy}>Calcola anteprima</button><button value="save" disabled={busy}>Salva scenario</button>
      {initial && <button type="button" onClick={cancel}>Annulla</button>}
    </div>
    {preview && <section className="strat-wide" aria-label="Anteprima scenario"><Outcome data={preview} /></section>}
  </form>;
}
export function Outcome({ data }: { data: Scenario }) {
  function row(label: string, active: boolean, value: Variant | null, format: (n: number) => string) {
    return <tr><th scope="row">{label}</th>{active && value
      ? [value.adverse, value.central, value.favorable].map((n, i) => <td key={i}>{format(n)}</td>)
      : <td colSpan={3}>{active ? "Informazioni mancanti" : "Dimensione non analizzata"}</td>}</tr>;
  }
  return <div className="strat-outcome"><p>{data.from} → {data.to}</p>
    <table><thead><tr><th>Risultato</th><th>Sfavorevole</th><th>Centrale</th><th>Favorevole</th></tr></thead><tbody>
      {!data.temporalAnalysis && row("Tempo residuo", !!data.temporal, data.results.timeMinutes, (n) => n + " min")}
      {!data.economicAnalysis && row("Saldo finale", !!data.economic, data.results.endingCents, (n) => euro.format(n / 100))}
      {!data.economicAnalysis && row("Margine sulla riserva", !!data.economic, data.results.reserveMarginCents, (n) => euro.format(n / 100))}
    </tbody></table>
    {data.temporalAnalysis && <TemporalOutcome data={data.temporalAnalysis} />}
    {data.economicAnalysis && <EconomicOutcome data={data.economicAnalysis} />}
    <p>{data.strategic ? `Strategia · ${data.strategic.change}` : "Strategia · dimensione non analizzata"}</p>
    {data.strategic?.opportunity && <p>Opportunità · {data.strategic.opportunity}</p>}
    {data.strategic?.constraint && <p>Vincolo · {data.strategic.constraint}</p>}
    {data.strategicAnalysis && <ImpactOutcome data={data.strategicAnalysis} />}
    {!!data.affectedGoals?.length && <ul aria-label="Dipendenze da rivalutare">{data.affectedGoals.map((goal) => <li key={goal.id}>{goal.title} · dipendenza {goal.direct ? "diretta" : "indiretta"}</li>)}</ul>}
    {data.assumptions && <p>Ipotesi · {data.assumptions}</p>}
    {data.risks.length > 0 && <table><caption>Matrice dei rischi</caption><thead><tr><th>Causa e conseguenza</th><th>Impatto</th><th>Probabilità</th></tr></thead><tbody>{data.risks.map((risk, i) => <tr key={i}><td>{risk.cause} → {risk.consequence}</td><td>{["", "Basso", "Medio", "Alto"][risk.impact]}</td><td>{risk.probability === null ? "Sconosciuta" : `${risk.probability}%`}</td></tr>)}</tbody></table>}
    <ul>{data.limitations?.map((limit) => <li key={limit}>{limit}</li>)}</ul>
  </div>;
}

function SnapshotFreshness({ id, dimension }: { id: string; dimension: "time" | "economic" | "impact" }) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    try {
      const { changed } = await missionRequest<{ changed: boolean }>(`/strategic/${dimension}/${id}/freshness`);
      setNotice(changed ? "Il piano reale è cambiato dopo la fotografia." : "La fotografia corrisponde ancora alle fonti selezionate.");
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  return <div className="strat-actions"><button type="button" disabled={busy} onClick={() => void check()}>Verifica fotografia {{ time: "temporale", economic: "economica", impact: "strategica" }[dimension]}</button>{notice && <span role="status">{notice}</span>}</div>;
}

function EconomicComparison({ records }: { records: StrategicRecord<Scenario>[] }) {
  const alternatives = records.flatMap((record) => record.data.economicAnalysis ? [{ record, analysis: record.data.economicAnalysis }] : []);
  const base = alternatives[0]?.analysis;
  if (!base || alternatives.length < 2) return null;
  return <div className="strat-outcome"><table><caption>Confronto economico · variante prudente</caption>
    <thead><tr><th>Alternativa</th><th>Saldo finale</th><th>Δ saldo</th><th>Saldo minimo</th><th>Prima sotto riserva</th></tr></thead>
    <tbody>{alternatives.map(({ record, analysis }) => <tr key={record.id}><th scope="row">{record.title}</th>
      <td>{formatMoney(analysis.prudent.closing)}</td>
      <td>{analysis.snapshot.fingerprint !== base.snapshot.fingerprint ? "Fotografia diversa" :
        formatMoney(analysis.prudent.closing === null || base.prudent.closing === null ? null : analysis.prudent.closing - base.prudent.closing)}</td>
      <td>{formatMoney(analysis.prudent.minimum)}</td><td>{analysis.prudent.firstBelowReserve ?? "—"}</td></tr>)}</tbody>
  </table></div>;
}

function TemporalComparison({ records }: { records: StrategicRecord<Scenario>[] }) {
  const alternatives = records.flatMap((record) => record.data.temporalAnalysis ? [{ record, time: record.data.temporalAnalysis }] : []);
  const reference = alternatives[0]?.time;
  if (!reference || alternatives.length < 2) return null;
  const number = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 });
  return <div className="strat-outcome"><table><caption>Confronto temporale in minuti</caption>
    <thead><tr><th>Alternativa</th><th>Occupato</th><th>Residuo</th><th>Δ residuo</th><th>Sovrapposizioni</th><th>Vincoli da verificare</th></tr></thead>
    <tbody>{alternatives.map(({ record, time }) => {
      const comparable = time.snapshot.fingerprint === reference.snapshot.fingerprint;
      return <tr key={record.id}><th scope="row">{record.title}</th><td>{number.format(time.simulated.occupied)}</td>
        <td>{time.simulated.free === null ? "Sconosciuto" : number.format(time.simulated.free)}</td>
        <td>{!comparable ? "Fotografia diversa" : time.simulated.free === null || reference.simulated.free === null ? "—" : number.format(time.simulated.free - reference.simulated.free)}</td>
        <td>{number.format(time.simulated.overlap)}</td><td>{time.violations.length}</td></tr>;
    })}</tbody></table></div>;
}
