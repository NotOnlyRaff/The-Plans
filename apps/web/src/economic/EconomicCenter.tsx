
import { useState, type FormEvent } from "react";
import type { DebtResult, EconomicAccount, EconomicEntry, EconomicFlow, EconomicPosition } from "@the-plan/contracts/economic";
import type { HorizonData } from "@the-plan/contracts/strategic";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { projectionHref } from "../missions/navigationContext";
import { formatMoney, inputMoney, parseMoney } from "./money";

const sections = { overview: "Situazione", accounts: "Conti e contanti", entries: "Flussi e saldi", positions: "Debiti, crediti e risparmio" };
const entryKinds = { observation: "Saldo osservato", income: "Entrata", expense: "Uscita", transfer: "Trasferimento", "aggregate-income": "Totale entrate", "aggregate-expense": "Totale uscite" };
const states = { actual: "Effettivo", planned: "Previsto", estimated: "Stimato", cancelled: "Annullato" };
const positionKinds = { debt: "Debito", receivable: "Credito da ricevere", savings: "Accantonamento / obiettivo", reserve: "Riserva minima" };
const cadences = { once: "Una volta", weekly: "Settimanale", monthly: "Mensile", yearly: "Annuale" };
type Entity = Exclude<keyof typeof sections, "overview">;
type RecordItem = EconomicAccount | EconomicEntry | EconomicPosition;
type Page<T> = { items: T[]; hasMore: boolean };
interface Overview {
  from: string; to: string; today: string;
  liquid: number | null; free: number | null; assets: number | null; debts: number | null; netWorth: number | null;
  receivable: number | null; earmarked: number | null; reserve: number | null;
  actualIncome: number; actualExpense: number; expectedIncome: number; expectedExpense: number; expectedSaving: number;
  upcoming: EconomicFlow[]; accounts: (EconomicAccount & { openingCents: number | null })[];
  categories: Record<string, { income: number; expense: number }>; warnings: string[];
}

export function EconomicCenter({ onAnalyze }: { onAnalyze: () => void }) {
  const [section, setSection] = useState<keyof typeof sections>("overview");
  return <section className="strat-surface" aria-label="Economic Center">
    <div className="strat-actions"><h2>Economic Center</h2><button type="button" onClick={onAnalyze}>Simula nello Scenario Lab</button></div>
    <div className="strat-actions" role="group" aria-label="Sezioni economiche">
      {Object.entries(sections).map(([id, label]) => <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id as keyof typeof sections)}>{label}</button>)}
    </div>
    {section === "overview" ? <EconomyOverview /> : <LedgerList key={section} entity={section} />}
  </section>;
}
function EconomyOverview() {
  const result = useMissionData<Overview>("/economic/overview");
  if (result.error) return <p role="alert">{result.error}</p>;
  const data = result.data;
  if (!data) return <p role="status">Caricamento situazione…</p>;
  const items = {
    "Liquidità registrata": data.liquid, "Liquidità libera dopo riserva e fondi": data.free,
    "Patrimonio registrato": data.assets, "Crediti da ricevere": data.receivable, "Debiti residui": data.debts, "Patrimonio netto": data.netWorth,
    "Accantonato": data.earmarked, "Riserva minima": data.reserve,
    "Entrate effettive": data.actualIncome, "Uscite effettive": data.actualExpense, "Entrate previste": data.expectedIncome,
    "Uscite previste": data.expectedExpense, "Saldo mensile stimato dei flussi registrati": data.expectedSaving,
  };
  return <>
    <p>Flussi del mese · {data.from} → {data.to}. Saldi al {data.today}.</p>
    <dl className="econ-stats">{Object.entries(items).map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>)}</dl>
    <details><summary>Saldi per conto</summary><ul>{data.accounts.map((item) => <li key={item.id}>{item.title} · {formatMoney(item.openingCents)}</li>)}</ul></details>
    <details><summary>Distribuzione per categoria</summary><ul>{Object.entries(data.categories).map(([key, value]) => <li key={key}>{key} · +{formatMoney(value.income)} / −{formatMoney(value.expense)}</li>)}</ul></details>
    <h3>Prossimi flussi · 30 giorni</h3>
    {data.upcoming.length ? <ul className="strat-list">{data.upcoming.map((item) => <li key={item.key}>{item.day} · {item.title} · {formatMoney(item.cents)} · {states[item.state as EconomicEntry["state"]]}</li>)}</ul> : <p>Nessun flusso futuro registrato nel periodo.</p>}
    <ul className="econ-notes">{data.warnings.map((item) => <li key={item}>{item}</li>)}</ul>
  </>;
}

function LedgerList({ entity }: { entity: Entity }) {
  const [offset, setOffset] = useState(0);
  const items = useMissionData<Page<RecordItem>>(`/economic/${entity}?offset=${offset}`);
  const accounts = useMissionData<Overview>(entity === "entries" ? "/economic/overview" : null);
  const positions = useMissionData<Page<EconomicPosition>>(entity === "entries" ? "/economic/positions" : null);
  const [editing, setEditing] = useState<RecordItem>();
  const [reconcile, setReconcile] = useState<EconomicEntry>();
  const [formKey, setFormKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string>();
  const log = useMissionData<{ version: number; at: string; snapshot: RecordItem }[]>(history ? `/economic/${entity}/${history}/history` : null);
  async function save(value: object, record = editing) {
    setBusy(true); setNotice("");
    try {
      await missionRequest(`/economic/${entity}` + (record ? "/" + record.id : ""), {
        method: record ? "PATCH" : "POST", body: JSON.stringify({ ...value, version: record?.version }),
      });
      setEditing(undefined); setReconcile(undefined); setFormKey((key) => key + 1); announceMissionChange(); setNotice("Salvato.");
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  return <>
    <RecordForm key={formKey} entity={entity} editing={editing} reconcile={reconcile} accounts={accounts.data?.accounts ?? []}
      positions={positions.data?.items ?? []} save={save} busy={busy} onError={setNotice}
      cancel={() => { setEditing(undefined); setReconcile(undefined); setFormKey((key) => key + 1); }} />
    {notice && <p role="status">{notice}</p>}
    {(items.error || accounts.error || positions.error) && <p role="alert">{items.error || accounts.error || positions.error}</p>}
    <ul className="strat-list">{items.data?.items.map((item) => {
      const flow = "cadence" in item ? item : undefined;
      const position = "targetCents" in item ? item : undefined;
      return <li key={item.id}><strong>{item.title}</strong>
        <small>{flow ? [entryKinds[flow.kind], states[flow.state], flow.day, flow.cadence === "once" ? "" : cadences[flow.cadence],
          flow.category, formatMoney(flow.cents)].filter(Boolean).join(" · ")
          : position ? `${positionKinds[position.kind]} · ${formatMoney(position.cents)}${position.targetCents !== null ? " / " + formatMoney(position.targetCents) : ""}`
          : item.kind === "cash" ? "Contanti" : "Conto"}</small>
        {position?.taskId && <a href={projectionHref(position.taskId)}>Missione «{position.taskTitle}»</a>}
        <div className="strat-actions">
          <button type="button" onClick={() => { setEditing(item); setReconcile(undefined); setFormKey((key) => key + 1); }}>Modifica</button>
          {flow && ["planned", "estimated"].includes(flow.state) && !flow.sourceId && !flow.kind.startsWith("aggregate-") && <button type="button" onClick={() => {
            setEditing(undefined); setReconcile(flow); setFormKey((key) => key + 1);
          }}>Riconcilia o crea eccezione</button>}
          {flow && flow.state !== "cancelled" && <button type="button" disabled={busy} onClick={() => void save({ ...flow, state: "cancelled" }, flow)}>Annulla movimento</button>}
          <button type="button" aria-expanded={history === item.id} onClick={() => setHistory(history === item.id ? undefined : item.id)}>Storico</button>
        </div>
        {history === item.id && <ul>{log.data?.map((row) => <li key={row.version}>V{row.version} · {row.snapshot.title} · {new Date(row.at).toLocaleString("it-IT")}
          {"cents" in row.snapshot ? " · " + formatMoney(row.snapshot.cents) : ""}</li>)}</ul>}
        {position?.kind === "debt" && <DebtDetails id={position.id} />}
      </li>;
    })}</ul>
    <div className="strat-actions"><button type="button" disabled={!offset} onClick={() => setOffset(offset - 50)}>Precedenti</button>
      <button type="button" disabled={!items.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </>;
}

function RecordForm({ entity, editing, reconcile, accounts, positions, save, busy, onError, cancel }: {
  entity: Entity; editing?: RecordItem; reconcile?: EconomicEntry; accounts: EconomicAccount[]; positions: EconomicPosition[];
  save: (value: object) => Promise<void>; busy: boolean; onError: (message: string) => void; cancel: () => void;
}) {
  const item = editing ?? reconcile;
  const [kind, setKind] = useState(item?.kind ?? { accounts: "account", entries: "income", positions: "debt" }[entity]);
  const flow = item && "cadence" in item ? item : undefined;
  const position = item && "targetCents" in item ? item : undefined;
  // Sprint 09.5.B · con un registro dei versamenti il saldo non si scrive a mano (anche il server lo rifiuta).
  const ledger = position?.openingCents != null;
  const [state, setState] = useState(reconcile ? "actual" : flow?.state ?? "actual");
  const [cadence, setCadence] = useState(reconcile ? "once" : flow?.cadence ?? "once");
  const [linked, setLinked] = useState(false);
  const horizon = useMissionData<HorizonData>(linked ? "/strategic/horizon" : null);
  const [taskQuery, setTaskQuery] = useState("");
  const missions = useMissionData<{ id: string; title: string }[]>(linked && entity === "entries" && taskQuery.trim()
    ? `/tasks?limit=20&q=${encodeURIComponent(taskQuery.trim())}` : null);
  const aggregate = kind.startsWith("aggregate-");
  const kinds = entity === "accounts" ? { account: "Conto", cash: "Contanti" } : entity === "entries" ? entryKinds : positionKinds;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const money = (key: string) => parseMoney(fields[key]);
      const asNumber = (key: string) => fields[key] ? parseMoney(fields[key]) : null;
      const base = { title: fields.title, kind };
      if (entity === "accounts") void save(base);
      else if (entity === "entries") void save({ ...base, state: kind === "observation" && state !== "cancelled" ? "actual" : state,
        day: fields.day, until: fields.until, cadence: state === "actual" || reconcile || kind === "observation" || aggregate ? "once" : cadence,
        cents: money("amount"), category: fields.category, accountId: aggregate ? null : fields.accountId,
        toAccountId: kind === "transfer" ? fields.toAccountId : null,
        sourceId: reconcile?.id ?? flow?.sourceId, occurrenceDay: reconcile ? fields.occurrenceDay : flow?.occurrenceDay,
        positionId: fields.positionId ?? flow?.positionId, goalId: fields.goalId ?? flow?.goalId,
        projectId: fields.projectId ?? flow?.projectId, taskId: fields.taskId ?? flow?.taskId });
      else void save({ ...base, cents: money("amount"), targetCents: money("targetCents"), due: fields.due, monthlyCents: money("monthlyCents"),
        firstDue: fields.firstDue, initialCents: money("initialCents"), feesCents: money("feesCents"),
        nominalBps: asNumber("nominalBps"), aprBps: asNumber("aprBps"), datePrecision: fields.datePrecision, goalId: fields.goalId ?? position?.goalId });
    } catch (reason) { onError(reason instanceof Error ? reason.message : String(reason)); }
  }
  const moneyField = (name: string, label: string, value?: number | null, required = false) =>
    <label key={name}>{label}<input inputMode="decimal" name={name} defaultValue={inputMoney(value)} required={required} /></label>;
  return <form className="strat-form" onSubmit={submit}>
    <h3>{reconcile ? "Riconciliazione o eccezione" : editing ? "Modifica" : "Nuovo record"}</h3>
    <label>Titolo<input name="title" defaultValue={item?.title} maxLength={160} required /></label>
    <label>Tipo<select value={kind} disabled={Boolean(item) && entity !== "accounts"} onChange={(event) => setKind(event.target.value)}>{Object.entries(kinds).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
    {entity === "entries" && <>
      {moneyField("amount", kind === "observation" ? "Saldo EUR (anche negativo)" : "Importo EUR", flow?.cents, true)}
      <label>{aggregate ? "Inizio periodo" : "Data"}<input name="day" type="date" defaultValue={reconcile ? undefined : flow?.day} required /></label>
      {(kind !== "observation" || editing) && <label>Stato<select value={state} onChange={(event) => {
        setState(event.target.value as EconomicEntry["state"]);
        if (event.target.value === "actual") setCadence("once");
      }}>
        {Object.entries(states).filter(([key]) => kind !== "observation" || key === "actual" || key === "cancelled")
          .map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      {!aggregate && <label>{kind === "transfer" ? "Conto di partenza" : "Conto"}<select name="accountId" defaultValue={flow?.accountId ?? ""} required>
        <option value="">Seleziona</option>{accounts.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>}
      {kind === "transfer" && <label>Conto di destinazione<select name="toAccountId" defaultValue={flow?.toAccountId ?? ""} required>
        <option value="">Seleziona</option>{accounts.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>}
      {!(["observation", "transfer"].includes(kind)) && <label>Categoria<input name="category" defaultValue={flow?.category} required maxLength={60} /></label>}
      {!aggregate && !reconcile && !flow?.sourceId && (state === "planned" || state === "estimated") && kind !== "observation" && <label>Ricorrenza<select value={cadence} onChange={(event) => setCadence(event.target.value as EconomicEntry["cadence"])}>
        {Object.entries(cadences).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      {(aggregate || (cadence !== "once" && !reconcile && state !== "actual")) && <label>Fine periodo<input name="until" type="date" required={aggregate} defaultValue={flow?.until ?? undefined} /></label>}
      {reconcile && <label>Data dell’occorrenza prevista<input name="occurrenceDay" type="date" defaultValue={reconcile.cadence === "once" ? reconcile.day : undefined} required /></label>}
      {(kind === "income" || kind === "expense") && <label>Debito o credito collegato<select name="positionId" defaultValue={flow?.positionId ?? ""}>
        <option value="">Nessuno</option>{positions.filter((entry) => entry.kind === (kind === "income" ? "receivable" : "debt")).map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select></label>}
    </>}
    {entity === "positions" && <>
      {ledger ? <label>Accantonato EUR<input name="amount" defaultValue={inputMoney(position?.cents)} readOnly aria-describedby="econ-ledger-note" />
        <small id="econ-ledger-note">Deriva dai versamenti: si aggiorna dalla missione o da THE BRIEFCASE.</small></label> : moneyField("amount", kind === "debt" ? "Capitale residuo EUR" : kind === "savings" ? "Accantonato EUR" : "Importo EUR", position?.cents)}
      {(kind === "savings" || kind === "reserve") && moneyField("targetCents", "Soglia / target EUR", position?.targetCents)}
      <label>Scadenza facoltativa<input name="due" type="date" defaultValue={position?.due ?? undefined} /></label>
      <label>Precisione data<select name="datePrecision" defaultValue={position?.datePrecision}><option value="exact">Precisa</option><option value="indicative">Indicativa</option></select></label>
      {(kind === "debt" || kind === "savings") && <details className="strat-wide"><summary>{kind === "debt" ? "Dati contrattuali per il calcolo teorico" : "Ritmo di accantonamento"}</summary>
        <div className="strat-filters">
          {moneyField("monthlyCents", kind === "debt" ? "Rata mensile EUR" : "Contributo mensile EUR", position?.monthlyCents)}
          <label>Prossima data<input type="date" name="firstDue" defaultValue={position?.firstDue ?? undefined} /></label>
          {kind === "debt" && <>
            {moneyField("initialCents", "Capitale iniziale EUR", position?.initialCents)}
            {moneyField("nominalBps", "Tasso nominale annuo %", position?.nominalBps)}
            {moneyField("aprBps", "TAEG contrattuale %", position?.aprBps)}
            {moneyField("feesCents", "Costi per rata EUR", position?.feesCents)}
          </>}
        </div>
      </details>}
    </>}
    {(entity === "entries" || entity === "positions" && ["savings", "reserve"].includes(kind)) && <details className="strat-wide" onToggle={(event) => { if (event.currentTarget.open) setLinked(true); }}><summary>Collegamenti strategici</summary>
      {linked && <>
        <label>Obiettivo<select name="goalId" defaultValue={flow?.goalId ?? position?.goalId ?? ""}><option value="">Nessuno</option>
          {horizon.data?.entities.filter((entry) => entry.kind === "goal").map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
          {(flow?.goalId ?? position?.goalId) && !horizon.data?.entities.some((entry) => entry.id === (flow?.goalId ?? position?.goalId)) && <option value={flow?.goalId ?? position?.goalId ?? ""}>Obiettivo già collegato</option>}
        </select></label>
        {entity === "entries" && <>
          <label>Progetto<select name="projectId" defaultValue={flow?.projectId ?? ""}><option value="">Nessuno</option>
            {horizon.data?.entities.filter((entry) => entry.kind === "project").map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
            {flow?.projectId && !horizon.data?.entities.some((entry) => entry.id === flow.projectId) && <option value={flow.projectId}>Progetto già collegato</option>}
          </select></label>
          <label>Cerca missione<input type="search" value={taskQuery} onChange={(event) => setTaskQuery(event.target.value)} /></label>
          <label>Missione<select name="taskId" defaultValue={flow?.taskId ?? ""}><option value="">Nessuna</option>
            {missions.data?.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
            {flow?.taskId && !missions.data?.some((entry) => entry.id === flow.taskId) && <option value={flow.taskId}>Missione già collegata</option>}
          </select></label>
        </>}
      </>}
    </details>}
    <div className="strat-actions strat-wide"><button disabled={busy}>Salva record economico</button>
      {(editing || reconcile) && <button type="button" onClick={cancel}>Annulla modifica</button>}</div>
  </form>;
}

function DebtDetails({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const data = useMissionData<DebtResult>(open ? `/economic/debt/${id}/amortization` : null);
  const [page, setPage] = useState(0);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Ammortamento teorico</summary>
    {data.error && <p role="alert">{data.error}</p>}
    {data.data && <>
      {data.data.limitation && <p>{data.data.limitation}</p>}
      <p>Ultima rata · {data.data.end ?? "—"}. Interessi · {formatMoney(data.data.totalInterest)}.</p>
      <div className="strat-outcome"><table><thead><tr><th>Data</th><th>Rata</th><th>Capitale</th><th>Interessi</th><th>Costi</th><th>Residuo</th></tr></thead><tbody>
        {data.data.payments.slice(page * 20, page * 20 + 20).map((row) => <tr key={row.day}><td>{row.day}</td><td>{formatMoney(row.payment)}</td>
          <td>{formatMoney(row.principal)}</td><td>{formatMoney(row.interest)}</td><td>{formatMoney(row.fee)}</td><td>{formatMoney(row.remaining)}</td></tr>)}
      </tbody></table></div>
      <div className="strat-actions"><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Precedenti</button><button type="button" disabled={(page + 1) * 20 >= data.data.payments.length} onClick={() => setPage(page + 1)}>Successivi</button></div>
    </>}
  </details>;
}
