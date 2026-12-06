
import { useState, type FormEvent } from "react";
import type { HorizonData, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";

type Range = { low: number; expected: number; high: number };
type Variant = { adverse: number; central: number; favorable: number };
type Risk = { cause: string; consequence: string; impact: number; probability: number | null; prevention: string; contingency: string; stopCondition: string };
type Scenario = {
  from: string; to: string; assumptions: string;
  temporal: Record<string, Range | null> | null;
  economic: (Record<string, Range | null> & { currency?: string }) | null;
  strategic: { change: string; goalId?: string | null; opportunity: string; constraint: string } | null;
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

export function Scenarios() {
  const [offset, setOffset] = useState(0);
  const list = useMissionData<{ items: StrategicRecord<Scenario>[]; fingerprint: string | null; hasMore: boolean }>(`/strategic/records?kind=scenario&offset=${offset}`);
  const [edit, setEdit] = useState<{ record: StrategicRecord<Scenario>; duplicate: boolean }>();
  const [compared, setCompared] = useState<StrategicRecord<Scenario>[]>([]);
  const [notice, setNotice] = useState("");
  const [formKey, setFormKey] = useState(0);
  async function save(title: string, data: object) {
    const record = edit?.duplicate ? undefined : edit?.record;
    await missionRequest(record ? `/strategic/records/${record.id}` : "/strategic/records", {
      method: record ? "PATCH" : "POST", body: JSON.stringify({ kind: "scenario", title, version: record?.version, data }),
    });
    setEdit(undefined); setFormKey((key) => key + 1); setOffset(0); setNotice("Scenario salvato.");
    announceMissionChange();
  }
  return <section className="strat-surface">
    <h2>Scenario Lab</h2>
    <ScenarioForm key={formKey} initial={edit?.record} duplicate={edit?.duplicate ?? false} save={save} cancel={() => { setEdit(undefined); setFormKey((key) => key + 1); }} />
    {notice && <p role="status">{notice}</p>}
    {list.error && <p role="alert">{list.error}</p>}
    <ul className="strat-list">{list.data?.items.map((record) => <li key={record.id}>
      <strong>{record.title}</strong><small>Versione {record.version}</small>
      {record.data.baseline !== list.data?.fingerprint && <p>Il piano di partenza è cambiato.</p>}
      <details><summary>Risultati</summary><Outcome data={record.data} /></details>
      <div className="strat-actions">
        <button type="button" onClick={() => { setEdit({ record, duplicate: false }); setFormKey((key) => key + 1); setNotice(""); }}>Modifica</button>
        <button type="button" onClick={() => { setEdit({ record, duplicate: true }); setFormKey((key) => key + 1); setNotice(""); }}>Duplica</button>
        <button type="button" aria-pressed={compared.some((item) => item.id === record.id)} onClick={() => setCompared((previous) => previous.some((item) => item.id === record.id) ? previous.filter((item) => item.id !== record.id) : [...previous.slice(-1), record])}>Confronta</button>
      </div>
    </li>)}</ul>
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!list.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
    {compared.length === 2 && <section aria-label="Confronto scenari"><h3>Confronto</h3><div className="strat-compare">{compared.map((record) => <div key={record.id}><h4>{record.title} · V{record.version}</h4><Outcome data={record.data} /></div>)}</div></section>}
  </section>;
}
function ScenarioForm({ initial, duplicate, save, cancel }: {
  initial?: StrategicRecord<Scenario>; duplicate: boolean; save: (title: string, data: object) => Promise<void>; cancel: () => void;
}) {
  const [temporal, time] = useState(Boolean(initial?.data.temporal ?? !initial));
  const [economic, money] = useState(Boolean(initial?.data.economic));
  const [strategic, strategy] = useState(Boolean(initial?.data.strategic));
  const horizon = useMissionData<HorizonData>(strategic ? "/strategic/horizon" : null);
  const [advanced, setAdvanced] = useState(Boolean(initial?.data.risks.length));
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
        temporal: temporal ? read(Object.keys(timeFields)) : null,
        economic: economic ? { ...read(Object.keys(moneyFields), true), currency: "EUR" } : null,
        strategic: strategic ? { change: fields.get("change"), goalId: fields.get("goalId"), opportunity: fields.get("opportunity"), constraint: fields.get("constraint") } : null,
        risks,
      };
      if (saving) await save(String(fields.get("title")), data);
      else setPreview(await missionRequest<Scenario>("/strategic/simulate", { method: "POST", body: JSON.stringify(data) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Analisi non riuscita."); }
    finally { setBusy(false); }
  }
  return <form className="strat-form" onChange={() => setPreview(undefined)} onSubmit={(event) => void submit(event)}>
    <h3>{initial ? duplicate ? "Duplica scenario" : "Modifica scenario" : "Nuovo scenario"}</h3>
    <label>Titolo<input name="title" required defaultValue={initial && (duplicate ? `${initial.title.slice(0, 150)} (copia)` : initial.title)} maxLength={160} /></label>
    <label>Dal<input name="from" type="date" required defaultValue={initial?.data.from} /></label>
    <label>Al<input name="to" type="date" required defaultValue={initial?.data.to} /></label>
    <fieldset className="strat-wide"><legend>Dimensioni da analizzare</legend>
      <label><input type="checkbox" checked={temporal} onChange={(event) => time(event.target.checked)} /> Tempo</label>
      <label><input type="checkbox" checked={economic} onChange={(event) => money(event.target.checked)} /> Economia</label>
      <label><input type="checkbox" checked={strategic} onChange={(event) => strategy(event.target.checked)} /> Strategia</label>
      <label><input type="checkbox" checked={advanced} onChange={(event) => setAdvanced(event.target.checked)} /> Analisi avanzata</label>
    </fieldset>
    {(temporal || economic) && <p className="strat-wide">Totali del periodo. Lascia vuoti i dati sconosciuti e inserisci 0 quando il valore è zero. Per un intervallo usa minimo / centrale / massimo.</p>}
    {temporal && <fieldset className="strat-wide"><legend>Tempo · minuti</legend>{Object.entries(timeFields).map(([id, label]) => <label key={id}>{label}<input name={id} defaultValue={formatRange(initial?.data.temporal?.[id], false)} /></label>)}</fieldset>}
    {economic && <fieldset className="strat-wide"><legend>Economia · EUR</legend>{Object.entries(moneyFields).map(([id, label]) => <label key={id}>{label}<input name={id} defaultValue={formatRange(initial?.data.economic?.[id], true)} /></label>)}</fieldset>}
    {strategic && <fieldset className="strat-wide"><legend>Strategia</legend>
      <label>Obiettivo di partenza<select name="goalId" defaultValue={initial?.data.strategic?.goalId ?? ""}>
        <option value="">Nessuno</option>
        {horizon.data?.entities.filter((entry) => entry.kind === "goal").map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>
      <label>Cambiamento simulato<textarea name="change" required defaultValue={initial?.data.strategic?.change} /></label>
      <label>Opportunità<textarea name="opportunity" defaultValue={initial?.data.strategic?.opportunity} /></label>
      <label>Vincolo<textarea name="constraint" defaultValue={initial?.data.strategic?.constraint} /></label>
    </fieldset>}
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
function Outcome({ data }: { data: Scenario }) {
  function row(label: string, active: boolean, value: Variant | null, format: (n: number) => string) {
    return <tr><th scope="row">{label}</th>{active && value
      ? [value.adverse, value.central, value.favorable].map((n, i) => <td key={i}>{format(n)}</td>)
      : <td colSpan={3}>{active ? "Informazioni mancanti" : "Dimensione non analizzata"}</td>}</tr>;
  }
  return <div className="strat-outcome"><p>{data.from} → {data.to}</p>
    <table><thead><tr><th>Risultato</th><th>Sfavorevole</th><th>Centrale</th><th>Favorevole</th></tr></thead><tbody>
      {row("Tempo residuo", !!data.temporal, data.results.timeMinutes, (n) => n + " min")}
      {row("Saldo finale", !!data.economic, data.results.endingCents, (n) => euro.format(n / 100))}
      {row("Margine sulla riserva", !!data.economic, data.results.reserveMarginCents, (n) => euro.format(n / 100))}
    </tbody></table>
    <p>{data.strategic ? `Strategia · ${data.strategic.change}` : "Strategia · dimensione non analizzata"}</p>
    {!!data.affectedGoals?.length && <ul aria-label="Dipendenze da rivalutare">{data.affectedGoals.map((goal) => <li key={goal.id}>{goal.title} · dipendenza {goal.direct ? "diretta" : "indiretta"}</li>)}</ul>}
    {data.assumptions && <p>Ipotesi · {data.assumptions}</p>}
    {data.risks.length > 0 && <table><caption>Matrice dei rischi</caption><thead><tr><th>Causa e conseguenza</th><th>Impatto</th><th>Probabilità</th></tr></thead><tbody>{data.risks.map((risk, i) => <tr key={i}><td>{risk.cause} → {risk.consequence}</td><td>{["", "Basso", "Medio", "Alto"][risk.impact]}</td><td>{risk.probability === null ? "Sconosciuta" : `${risk.probability}%`}</td></tr>)}</tbody></table>}
    <ul>{data.limitations?.map((limit) => <li key={limit}>{limit}</li>)}</ul>
  </div>;
}
