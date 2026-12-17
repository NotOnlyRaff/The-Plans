import { useId, useState, type FormEvent } from "react";
import type { BriefcaseFinanceSummary, BriefcaseFinanceTotals, BriefcaseFlow, BriefcaseMovement, FinanceScope, FinanceTarget } from "@the-plan/contracts/briefcase-finance";
import type { EconomicAccount, EconomicEntry } from "@the-plan/contracts/economic";
import { formatMoney, inputMoney, parseMoney } from "../../../economic/money";
import { missionRequest, mutateMission, useMissionData } from "../../../missions/missionClient";
import "./briefcase-finance.css";

type Props = {
  scope: FinanceScope;
  targets: FinanceTarget[];
  initialTargetId?: string;
  onOpenScenario?: () => void;
};
type Page<T> = { items: T[]; hasMore: boolean };
type EditorState = { mode: "create" | "assign" | "edit" | "reconcile"; record?: BriefcaseMovement; day?: string };
const stateLabel: Record<EconomicEntry["state"], string> = { actual: "Effettivo", planned: "Previsto", estimated: "Stimato", cancelled: "Annullato" };
const cadenceLabel = { once: "Una volta", weekly: "Ogni settimana", monthly: "Ogni mese", yearly: "Ogni anno" };
const careerCategories = ["Stipendio", "Bonus", "Premi", "Straordinari", "Compensi aggiuntivi", "Rimborsi", "Benefit", "Trasporti", "Attrezzature", "Formazione", "Certificazioni", "Abbonamenti"];
const projectCategories = ["Vendite", "Compensi", "Prestazioni freelance", "Servizi", "Investimento iniziale", "Hardware", "Software", "Abbonamenti", "Hosting", "Server", "API", "Crediti AI", "Licenze", "Domini", "Pubblicità", "Formazione", "Attrezzature"];

function todayRome() { return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(new Date()); }
const dateLabel = (day: string) => new Date(day + "T12:00:00Z").toLocaleDateString("it-IT", { timeZone: "Europe/Rome" });

function period(preset: string) {
  const [year, month] = todayRome().split("-").map(Number);
  const span = preset === "year" ? 12 : preset === "quarter" ? 3 : 1;
  const start = Math.floor((month! - 1) / span) * span;
  return {
    from: new Date(Date.UTC(year!, start, 1)).toISOString().slice(0, 10),
    to: new Date(Date.UTC(year!, start + span, 0)).toISOString().slice(0, 10),
  };
}

function earlierPeriod(dates: { from: string; to: string }, preset: string) {
  const start = new Date(dates.from + "T00:00:00Z");
  const previousEnd = new Date(+start - 86400000);
  const span = preset === "month" ? 1 : preset === "quarter" ? 3 : preset === "year" ? 12 : 0;
  if (span) start.setUTCMonth(start.getUTCMonth() - span);
  else start.setTime(+start - (+new Date(dates.to + "T00:00:00Z") - +start + 86400000));
  return { from: start.toISOString().slice(0, 10), to: previousEnd.toISOString().slice(0, 10) };
}

export function BriefcaseFinance({ scope, targets, initialTargetId, onOpenScenario }: Props) {
  const headings = scope === "career" ? { label: "Career Finance", cash: "Saldo personale attribuito", choice: "Esperienza" }
    : { label: "Project Finance", cash: "Saldo di cassa attribuito", choice: "Progetto" };
  const [preset, setPreset] = useState("month");
  const [dates, setDates] = useState(() => period("month"));
  const [targetId, setTargetId] = useState(initialTargetId ?? "");
  const [company, setCompany] = useState("");
  const [category, setCategory] = useState("");
  const [state, setState] = useState("");
  const [offset, setOffset] = useState(0);
  const [compare, setCompare] = useState(false);
  const [existing, setExisting] = useState(false);
  const [editor, setEditor] = useState<EditorState>();
  const [history, setHistory] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = "/world/briefcase/finance/" + scope;
  const search = new URLSearchParams({ ...dates, targetId, category, company, state, offset: String(offset) });
  const validDates = dates.from && dates.to && dates.from <= dates.to;
  const result = useMissionData<BriefcaseFinanceSummary>(validDates ? path + "?" + search : null);
  const comparisonDates = compare && validDates ? earlierPeriod(dates, preset) : null;
  const previous = useMissionData<BriefcaseFinanceSummary>(comparisonDates ? path + "?" +
    new URLSearchParams({ ...comparisonDates, targetId, category, company, state }) : null);
  const log = useMissionData<{ version: number; at: string; snapshot: BriefcaseMovement }[]>(history ? "/economic/entries/" + history.split(":")[0] + "/history" : null);
  const companies = [...new Set(targets.map((target) => target.company).filter((name): name is string => Boolean(name)))];
  const visibleTargets = company ? targets.filter((item) => item.company === company) : targets;

  async function openEditor(entryId: string, mode: EditorState["mode"], day?: string) {
    setBusy(true);
    setError("");
    try {
      const record = await missionRequest<BriefcaseMovement>(path + "/movements/" + entryId);
      setEditor({ mode, record, day });
      setExisting(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function save(value: object, current: EditorState) {
    setBusy(true);
    setError("");
    setNotice("");
    const record = current.record;
    try {
      if (current.mode === "create" || current.mode === "reconcile") {
        await mutateMission(path + "/movements", "POST", value);
      } else if (record) {
        const base = path + "/movements/" + record.id;
        if (current.mode === "assign") await mutateMission(base + "/attribution", "PUT", { ...value, version: record.version });
        else await mutateMission(base, "PATCH", { ...value, version: record.version });
      }
      setEditor(undefined);
      setNotice("Movimento salvato in Economic Intelligence.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  return <section className="briefcase-finance" aria-label={headings.label}>
    <header className="briefcase-finance-header">
      <div><p>{scope === "career" ? "Entrate e spese del lavoro, per esperienza." : "Incassi e pagamenti, per progetto o consolidati."}</p></div>
      <div className="briefcase-finance-actions">
        <button type="button" disabled={!targets.length || busy} onClick={() => { setExisting(false); setEditor({ mode: "create" }); setError(""); }}>Registra movimento</button>
        <button type="button" disabled={!targets.length || busy} aria-expanded={existing} onClick={() => { setEditor(undefined); setExisting((open) => !open); }}>Collega esistente</button>
        {scope === "project" && onOpenScenario && <button type="button" onClick={onOpenScenario}>Apri Scenario Lab</button>}
      </div>
    </header>
    {!targets.length && <p>Crea {scope === "career" ? "un’esperienza professionale" : "un progetto nell’area Lavoro"} per iniziare ad attribuire i movimenti.</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {existing && <ExistingMovements disabled={busy} onSelect={(id) => void openEditor(id, "assign")} />}
    {editor && <MovementForm key={editor.mode + (editor.record?.id ?? "")} editor={editor} scope={scope} targets={targets}
      initialTargetId={targetId || initialTargetId} busy={busy} onSubmit={(value) => void save(value, editor)}
      onInvalid={setError} onCancel={() => { setError(""); setEditor(undefined); }} />}
    <div className="briefcase-finance-filters" role="group" aria-label="Filtri economici">
      {scope === "career" && companies.length > 0 && <label>Azienda<select value={company} onChange={(event) => {
        setCompany(event.target.value); setTargetId(""); setOffset(0);
      }}><option value="">Tutte</option>{companies.map((name) => <option key={name}>{name}</option>)}</select></label>}
      <label>{headings.choice}<select value={targetId} onChange={(event) => { setTargetId(event.target.value); setOffset(0); }}>
        <option value="">Tutti</option>{visibleTargets.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      <label>Periodo<select value={preset} onChange={(event) => {
        const value = event.target.value;
        setPreset(value); setOffset(0);
        if (value !== "custom") setDates(period(value));
      }}><option value="month">Mese corrente</option><option value="quarter">Trimestre corrente</option>
        <option value="year">Anno corrente</option><option value="custom">Personalizzato</option></select></label>
      {preset === "custom" && <>
        <label>Dal<input type="date" value={dates.from} onChange={(event) => { setDates({ ...dates, from: event.target.value }); setOffset(0); }} /></label>
        <label>Al<input type="date" value={dates.to} onChange={(event) => { setDates({ ...dates, to: event.target.value }); setOffset(0); }} /></label>
      </>}
      <label>Stato<select value={state} onChange={(event) => { setState(event.target.value); setOffset(0); }}>
        <option value="">Tutti</option>{Object.entries(stateLabel).filter(([key]) => key !== "cancelled").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <form onSubmit={(event) => {
        event.preventDefault();
        setCategory(String(new FormData(event.currentTarget).get("category") ?? "").trim());
        setOffset(0);
      }}>
        <label>Categoria<input maxLength={60} name="category" type="search" placeholder="Tutte le categorie" /></label>
        <button type="submit">Filtra</button>
      </form>
    </div>
    <p className="briefcase-finance-period">{dates.from && dates.to && <>{dateLabel(dates.from)} – {dateLabel(dates.to)} · EUR</>}</p>
    {!validDates && <p role="alert">Indica una data di inizio e una data di fine uguale o successiva.</p>}
    {result.loading && <p role="status">Caricamento dei dati economici…</p>}
    {result.error && <p role="alert">{result.error}</p>}
    {result.data && <>
      <FinanceCards scope={scope} totals={result.data.totals} cashLabel={headings.cash} />
      {result.data.warnings.map((warning) => <p role="status" key={warning}>{warning}</p>)}
      {result.data.months.length > 0 && <details>
        <summary>Andamento mensile</summary>
        <ul className="briefcase-finance-trend">{result.data.months.map((month) => <li key={month.month}>
          <strong>{month.month}</strong><span>Effettivo {formatMoney(month.actual)}</span><span>Futuro {formatMoney(month.future)}</span>
        </li>)}</ul>
      </details>}
      <details onToggle={(event) => setCompare(event.currentTarget.open)}>
        <summary>Confronto con il periodo precedente</summary>
        {previous.loading && <p role="status">Caricamento del confronto…</p>}
        {previous.error && <p role="alert">{previous.error}</p>}
        {comparisonDates && previous.data && <ul className="briefcase-finance-trend">
          <li><strong>{dateLabel(comparisonDates.from)} – {dateLabel(comparisonDates.to)}</strong>
            <span>Effettivo {formatMoney(previous.data.totals.cashBalance)}</span><span>Futuro {formatMoney(previous.data.totals.plannedBalance)}</span></li>
          <li><strong>{dateLabel(dates.from)} – {dateLabel(dates.to)}</strong>
            <span>Effettivo {formatMoney(result.data.totals.cashBalance)}</span><span>Futuro {formatMoney(result.data.totals.plannedBalance)}</span></li>
        </ul>}
      </details>
      {!targetId && result.data.comparison.length > 0 && <details>
        <summary>{scope === "career" ? "Confronto per esperienza" : "Confronto per progetto"}</summary>
        <ul className="briefcase-finance-trend">{result.data.comparison.map(({ targetId: id, totals }) => <li key={id}>
          <strong>{targets.find((item) => item.id === id)?.title ?? "Archivio"}</strong>
          <span>Effettivo {formatMoney(totals.cashBalance)}</span><span>Futuro {formatMoney(totals.plannedBalance)}</span>
        </li>)}</ul>
      </details>}
      <h3>Movimenti attribuiti</h3>
      {result.data.flows.length === 0 && <p>Nessun movimento attribuito per i filtri selezionati.</p>}
      <ul className="briefcase-finance-movements">{result.data.flows.map((flow) => <li key={flow.key}>
        <div>
          <strong>{flow.title}</strong>
          <small>{dateLabel(flow.day)} · {flow.category} · {stateLabel[flow.state as EconomicEntry["state"]]}</small>
          {flow.benefit && <small>Benefit · {flow.benefit}</small>}
        </div>
        <strong className={flow.kind === "income" ? "briefcase-income" : "briefcase-cost"}>{flow.kind === "income" ? "+" : "−"}{formatMoney(flow.cents)}</strong>
        <div className="briefcase-finance-actions">
          <button type="button" disabled={busy} onClick={() => void openEditor(flow.entryId, "edit")}>Modifica</button>
          {canReconcile(flow) && <button type="button" disabled={busy} onClick={() => void openEditor(flow.entryId, "reconcile", flow.day)}>Riconcilia</button>}
          <button type="button" aria-expanded={history === flow.key} onClick={() => setHistory(history === flow.key ? "" : flow.key)}>Storico</button>
        </div>
        {history === flow.key && <HistoryPanel result={log} />}
      </li>)}</ul>
      {(offset > 0 || result.data.hasMore) && <div className="briefcase-finance-actions" aria-label="Pagine dei movimenti">
        <button type="button" disabled={!offset} onClick={() => setOffset(offset - 50)}>Precedenti</button>
        <button type="button" disabled={!result.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button>
      </div>}
    </>}
  </section>;
}

function canReconcile(flow: BriefcaseFlow) {
  return !flow.sourceId && (flow.state === "planned" || flow.state === "estimated");
}

function HistoryPanel({ result }: { result: { data?: { version: number; at: string; snapshot: BriefcaseMovement }[]; loading: boolean; error?: string } }) {
  if (result.loading) return <p role="status">Caricamento dello storico…</p>;
  if (result.error) return <p role="alert">{result.error}</p>;
  return <ol>{result.data?.map(({ version, at, snapshot }) => <li key={version}>
    Revisione {version} · {new Date(at).toLocaleString("it-IT")} · {snapshot.title} · {formatMoney(snapshot.cents)}
  </li>)}</ol>;
}

function FinanceCards({ scope, totals, cashLabel }: { scope: FinanceScope; totals: BriefcaseFinanceTotals; cashLabel: string }) {
  const percent = (bps: number | null) => bps === null ? "Non calcolabile" : new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(bps / 100) + "%";
  const metrics = [
    [scope === "career" ? "Entrate effettive" : "Incassi effettivi", formatMoney(totals.actualIncome)],
    [scope === "career" ? "Spese effettive" : "Pagamenti effettivi", formatMoney(totals.actualExpense)],
    [cashLabel, formatMoney(totals.cashBalance)],
    ["Entrate previste", formatMoney(totals.plannedIncome)],
    ["Spese previste", formatMoney(totals.plannedExpense)],
    ["Saldo futuro (previsioni e stime)", formatMoney(totals.plannedBalance)],
  ];
  const extras = scope === "career" ? [
    ["Stipendi netti ricevuti", formatMoney(totals.salaryCents)], ["Lordo registrato", formatMoney(totals.grossCents)],
    ["Rimborsi inclusi nelle entrate", formatMoney(totals.reimbursedCents)],
    ["Entrate per ora con ore abbinate", formatMoney(totals.incomePerHourCents)],
  ] : [
    ["Investimenti pagati", formatMoney(totals.investmentCents)], ["Costi ricorrenti pagati", formatMoney(totals.recurringCostCents)],
    ["Margine di cassa nel periodo", percent(totals.marginBps)], ["Rendimento di cassa sull’investimento", percent(totals.roiBps)],
    ["Pareggio di cassa nel periodo", totals.breakEvenDay ? dateLabel(totals.breakEvenDay) : "Non rilevato"],
  ];
  return <>
    <dl className="briefcase-finance-totals">{metrics.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}</dl>
    <details><summary>{scope === "career" ? "Retribuzione e tempo" : "Investimenti e rendimento"}</summary>
      <dl className="briefcase-finance-totals">{[...extras, ["Entrate stimate", formatMoney(totals.estimatedIncome)],
        ["Spese stimate", formatMoney(totals.estimatedExpense)]].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}</dl>
    </details>
  </>;
}

function ExistingMovements({ disabled, onSelect }: { disabled: boolean; onSelect: (id: string) => void }) {
  const [offset, setOffset] = useState(0);
  const data = useMissionData<Page<EconomicEntry>>("/economic/entries?offset=" + offset);
  const entries = data.data?.items.filter((item) => (item.kind === "income" || item.kind === "expense") && item.state !== "cancelled") ?? [];
  return <section className="briefcase-finance-editor" aria-label="Collega un movimento esistente">
    <h3>Registro economico</h3>
    {data.loading && <p role="status">Caricamento del registro…</p>}
    {data.error && <p role="alert">{data.error}</p>}
    {!data.loading && entries.length === 0 && <p>Nessun movimento collegabile in questa pagina.</p>}
    <ul className="briefcase-finance-movements">{entries.map((item) => <li key={item.id}>
      <div><strong>{item.title}</strong><small>{dateLabel(item.day)} · {stateLabel[item.state]} · {formatMoney(item.cents)}</small></div>
      <button type="button" disabled={disabled} onClick={() => onSelect(item.id)}>Attribuisci</button>
    </li>)}</ul>
    <div className="briefcase-finance-actions"><button type="button" disabled={!offset} onClick={() => setOffset(offset - 50)}>Precedenti</button>
      <button type="button" disabled={!data.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </section>;
}

async function loadAccounts(path: string, init?: RequestInit) {
  const result: EconomicAccount[] = [];
  for (let offset = 0; ; offset += 50) {
    const page = await missionRequest<Page<EconomicAccount>>(path + "?offset=" + offset, init);
    result.push(...page.items);
    if (!page.hasMore) return result;
  }
}

function MovementForm({ editor, scope, targets, initialTargetId, busy, onSubmit, onInvalid, onCancel }: {
  editor: EditorState; scope: FinanceScope; targets: FinanceTarget[]; initialTargetId?: string; busy: boolean;
  onSubmit: (data: object) => void; onInvalid: (message: string) => void; onCancel: () => void;
}) {
  const existing = editor.record;
  const linkOnly = editor.mode === "assign";
  const reconcile = editor.mode === "reconcile";
  const [kind, setKind] = useState(existing?.kind ?? "income");
  const [state, setState] = useState(reconcile ? "actual" : existing?.state ?? "actual");
  const [category, setCategory] = useState(existing?.category ?? "");
  const [cadence, setCadence] = useState(reconcile ? "once" : existing?.cadence ?? "once");
  const [split, setSplit] = useState(Boolean(existing?.allocations?.length));
  const [shares, setShares] = useState<{ index: number; projectId: string; cents: number | null }[]>(() => existing?.allocations.length
    ? existing.allocations.map((item, index) => ({ index, projectId: item.projectId, cents: item.cents }))
    : [{ index: 0, projectId: initialTargetId ?? "", cents: null }, { index: 1, projectId: "", cents: null }]);
  const [accountCreator, setAccountCreator] = useState(false);
  const [chosenAccount, setChosenAccount] = useState(existing?.accountId ?? "");
  const [accountBusy, setAccountBusy] = useState(false);
  const accounts = useMissionData<EconomicAccount[]>(linkOnly ? null : "/economic/accounts", loadAccounts);
  const categoriesId = useId();
  const activeSplits = scope === "project" && kind === "expense" && split;
  const grossVisible = scope === "career" && kind === "income" && category.trim().toLocaleLowerCase("it-IT") === "stipendio";
  const targetOptions = targets.map((item) => <option value={item.id} key={item.id}>{item.title}{item.company ? " · " + item.company : ""}</option>);
  const title = { create: "Registra un movimento", assign: "Attribuisci il movimento", edit: "Modifica il movimento", reconcile: "Registra l’effettivo e riconcilia la previsione" }[editor.mode];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const fields = new FormData(event.currentTarget);
      const cents = linkOnly ? existing?.cents : parseMoney(fields.get("amount"));
      if (!cents || cents <= 0) throw Error("Inserisci un importo positivo.");
      const attribution = scope === "career"
        ? { experienceId: fields.get("target"), grossCents: grossVisible ? parseMoney(fields.get("gross")) : null,
          workMinutes: kind === "income" && fields.get("minutes") ? Number(fields.get("minutes")) : null, benefit: fields.get("benefit") }
        : { projectId: fields.get("target"), allocations: activeSplits ? shares.map(({ index }) => ({
          projectId: fields.get("project-" + index), cents: parseMoney(fields.get("share-" + index)),
        })) : null };
      if (linkOnly) return onSubmit(attribution);
      const movement = { ...existing,
        title: fields.get("title"), kind, state, category: fields.get("category"), cents,
        cadence: state === "actual" || reconcile ? "once" : cadence,
        until: state === "actual" || reconcile || cadence === "once" ? null : fields.get("until"),
        day: fields.get("day"), accountId: chosenAccount,
        sourceId: reconcile ? existing?.id : existing?.sourceId,
        occurrenceDay: reconcile ? editor.day : existing?.occurrenceDay };
      onSubmit({ movement, ...attribution });
    } catch (reason) { onInvalid(reason instanceof Error ? reason.message : String(reason)); }
  }

  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setAccountBusy(true);
    try {
      const account = await mutateMission<EconomicAccount>("/economic/accounts", "POST", { title: fields.get("title"), kind: fields.get("kind") });
      setChosenAccount(account.id);
      setAccountCreator(false);
    } catch (reason) { onInvalid(reason instanceof Error ? reason.message : String(reason)); }
    finally { setAccountBusy(false); }
  }

  return <section className="briefcase-finance-editor" aria-label={title}>
    <h3>{title}</h3>
    {linkOnly && existing && <p>{existing.title} · {formatMoney(existing.cents)} · {dateLabel(existing.day)}</p>}
    {reconcile && editor.day && <p>La registrazione sostituisce la previsione del {dateLabel(editor.day)}.</p>}
    {accountCreator && <form className="briefcase-finance-fields" onSubmit={(event) => void addAccount(event)}>
      <label>Nome del conto<input required maxLength={160} name="title" /></label>
      <label>Tipo di conto<select name="kind"><option value="account">Conto</option><option value="cash">Contanti</option></select></label>
      <button disabled={accountBusy}>Salva conto</button>
      <button type="button" onClick={() => setAccountCreator(false)}>Chiudi</button>
    </form>}
    <form className="briefcase-finance-fields" onSubmit={submit}>
      {!linkOnly && <>
        <label>Titolo<input name="title" maxLength={160} required defaultValue={existing?.title} /></label>
        <label>Tipo<select value={kind} disabled={Boolean(existing)} onChange={(event) => setKind(event.target.value as "income" | "expense")}>
          <option value="income">{scope === "career" ? "Entrata" : "Ricavo"}</option><option value="expense">Spesa</option>
        </select></label>
        <label>{grossVisible ? "Netto incassato o atteso in EUR" : "Importo in EUR"}<input name="amount" inputMode="decimal" required defaultValue={inputMoney(existing?.cents)} /></label>
        <label>Data<input name="day" type="date" required defaultValue={editor.day ?? existing?.day ?? todayRome()} /></label>
        <label>Conto<select required value={chosenAccount} disabled={reconcile} onChange={(event) => setChosenAccount(event.target.value)}>
          <option value="">Seleziona un conto</option>{accounts.data?.map((account) => <option key={account.id} value={account.id}>{account.title}</option>)}
          {chosenAccount && !accounts.data?.some((account) => account.id === chosenAccount) && <option value={chosenAccount}>Conto selezionato</option>}
        </select></label>
        {!accountCreator && !reconcile && <button type="button" onClick={() => setAccountCreator(true)}>Aggiungi conto</button>}
        <label>Categoria<input required value={category} onChange={(event) => setCategory(event.target.value)} name="category" list={categoriesId} maxLength={60} /></label>
        <datalist id={categoriesId}>{(scope === "career" ? careerCategories : projectCategories).map((label) => <option key={label} value={label} />)}</datalist>
        <label>Stato<select value={state} disabled={reconcile} onChange={(event) => setState(event.target.value as EconomicEntry["state"])}>
          {Object.entries(stateLabel).filter(([id]) => existing || id !== "cancelled").map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        {state !== "actual" && !reconcile && !existing?.sourceId && <>
          <label>Ricorrenza<select value={cadence} onChange={(event) => setCadence(event.target.value as EconomicEntry["cadence"])}>
            {Object.entries(cadenceLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          {cadence !== "once" && <label>Ricorre fino al<input name="until" type="date" defaultValue={existing?.until ?? ""} /></label>}
        </>}
        {accounts.error && <p role="alert">{accounts.error}</p>}
      </>}
      {scope === "project" && kind === "expense" && <label className="briefcase-finance-check"><input type="checkbox" checked={split} onChange={(event) => setSplit(event.target.checked)} /> Ripartisci il costo</label>}
      {activeSplits ? <fieldset className="briefcase-finance-splits">
        <legend>Quote per progetto</legend>
        <p>La somma delle quote deve corrispondere al totale del movimento.</p>
        {shares.map(({ index, projectId, cents }) => <div key={index} className="briefcase-finance-fields">
          <label>Progetto<select name={"project-" + index} defaultValue={projectId} required><option value="">Seleziona</option>{targetOptions}</select></label>
          <label>Quota in EUR<input name={"share-" + index} inputMode="decimal" defaultValue={inputMoney(cents)} required /></label>
          {shares.length > 2 && <button type="button" onClick={() => setShares(shares.filter((share) => share.index !== index))}>Rimuovi quota</button>}
        </div>)}
        {shares.length < 20 && <button type="button" onClick={() => setShares([...shares, { index: Math.max(...shares.map((share) => share.index)) + 1, projectId: "", cents: null }])}>Aggiungi quota</button>}
      </fieldset> : <label>{scope === "career" ? "Esperienza" : "Progetto"}<select name="target" required
        defaultValue={existing?.career?.experienceId ?? existing?.directProjectId ?? initialTargetId ?? ""}>
        <option value="">Seleziona</option>{targetOptions}
      </select></label>}
      {scope === "career" && <details className="briefcase-finance-splits"><summary>Retribuzione e dettagli facoltativi</summary>
        <div className="briefcase-finance-fields">
          {grossVisible && <label>Retribuzione lorda in EUR<input name="gross" inputMode="decimal" defaultValue={inputMoney(existing?.career?.grossCents)} /></label>}
          {kind === "income" && <label>Minuti di lavoro registrati<input name="minutes" type="number" step={1} min={1} max={527040} defaultValue={existing?.career?.workMinutes ?? undefined} /></label>}
          <label>Benefit non monetario<input name="benefit" maxLength={500} defaultValue={existing?.career?.benefit ?? undefined} /></label>
        </div>
      </details>}
      <div className="briefcase-finance-actions">
        <button type="submit" disabled={busy || accountBusy || (!linkOnly && !chosenAccount)}>{linkOnly ? "Salva attribuzione" : "Salva nel registro"}</button>
        <button type="button" disabled={busy} onClick={onCancel}>Annulla</button>
      </div>
    </form>
  </section>;
}
