import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import type { TaskStatus } from "@the-plan/contracts";
import type { SavingsContribution, SavingsHistory, SavingsKind, SavingsMission, SavingsOverview, SavingsSource } from "@the-plan/contracts/savings";
import { announceMissionChange, mutateMission, useMissionData, versionConflict } from "../missions/missionClient";
import { inputMoney } from "../economic/money";
import { romeDate } from "../temporal/dates";
import { balanceLabel, correctionLabels, dayLabel, euro, paceLabel, parseAmount, plainAmount } from "./format";
import "./savings.css";

/**
 * Sprint 09.5.B · «Obiettivo economico» di una missione, uguale nel Dossier, nella scheda dei mondi e in THE BRIEFCASE.
 * Vive dentro i form delle schede: non è un form, i campi non hanno `name` e i suoi pulsanti non inviano la missione.
 * La cifra raccolta resta distinta dai passi; a cifra raggiunta il completamento è solo proposto.
 */
interface Props {
  taskId: string;
  status: TaskStatus;
  /** Completa la missione dalla scheda che ospita la sezione. Assente: il completamento non si propone qui. */
  onComplete?: () => void;
}
type Panel = { kind: SavingsKind } | { kind: "edit" } | { kind: "history" } | null;

export function SavingsGoal({ taskId, status, onComplete }: Props) {
  const { data, error } = useMissionData<{ savings: SavingsMission | null }>(`/savings/mission/${taskId}`);
  const titleId = useId();
  const savings = data?.savings;
  if (!data) return error ? <p className="sav-alert" role="alert">Obiettivo economico non disponibile. {error}</p> : <p className="sav-note" role="status">Caricamento dell’obiettivo economico…</p>;
  if (!savings) return status === "CANCELLED" ? null : <NewGoal taskId={taskId} />;
  return <div className="sav" role="group" aria-labelledby={titleId} data-reached={savings.reached || undefined}>
    <h3 id={titleId}>Obiettivo economico</h3>
    {error && <p className="sav-alert" role="alert">Dati non aggiornati. {error}</p>}
    <SavingsBar savings={savings} />
    {savings.reached && <p className="sav-reached" role="status"><strong>Obiettivo raggiunto</strong>
      {onComplete && status !== "COMPLETED" && status !== "CANCELLED" && <button type="button" onClick={onComplete}>Completa la missione</button>}</p>}
    <Ledger savings={savings} />
  </div>;
}

/** Barra, importi, scadenza e ritmo necessario: la stessa lettura in ogni superficie. */
export function SavingsBar({ savings }: { savings: SavingsMission }) {
  const { percent, targetCents } = savings;
  return <>
    <p className="sav-amount"><strong>{plainAmount(savings.savedCents)}</strong>{targetCents === null ? " € messi da parte" : <> / {euro(targetCents)} · {percent}%</>}</p>
    {percent !== null && <div className="sav-bar" role="progressbar" aria-label={`Cifra raccolta per ${savings.mission?.title ?? savings.title}`} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.min(100, percent)} aria-valuetext={`${euro(savings.savedCents)} su ${euro(targetCents!)}, ${percent}%`}><i style={{ width: `${Math.min(100, percent)}%` }} /></div>}
    <p className="sav-note">{[balanceLabel(savings), savings.due && `scadenza ${dayLabel(savings.due)}${savings.dueFromMission ? " (della missione)" : ""}`].filter(Boolean).join(" · ")}</p>
    {savings.pace && <p className="sav-note">{paceLabel(savings.pace)}</p>}
  </>;
}

const message = (reason: unknown) => reason instanceof Error ? reason.message : "Operazione non riuscita.";

/** Una sola scrittura alla volta; dopo un conflitto di versione i dati si rileggono e ciò che hai scritto resta nel modulo. */
function useWrite() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function write(action: () => Promise<unknown>) {
    if (busy) return false;
    setBusy(true); setError("");
    try { await action(); return true; }
    catch (reason) {
      setError(message(reason));
      if (versionConflict(reason)) announceMissionChange();
      return false;
    } finally { setBusy(false); }
  }
  return { busy, error, setError, write };
}

/** Gruppo di campi dentro il form della missione: Invio conferma qui, Esc chiude, e nessuno dei due arriva alla scheda. */
function Fields({ label, submit, cancel, busy, error, action, children }: {
  label: string; submit: () => void; cancel: () => void; busy: boolean; error: string; action: string; children: ReactNode;
}) {
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const tag = (event.target as HTMLElement).tagName;
    if (event.key === "Enter" && tag === "INPUT") { event.preventDefault(); event.stopPropagation(); if (!busy) submit(); }
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancel(); }
  }
  return <div className="sav-fields" role="group" aria-label={label} onKeyDown={keys}>
    {children}
    {error && <p className="sav-alert" role="alert">{error}</p>}
    <div className="sav-actions"><button type="button" className="sav-primary" disabled={busy} onClick={submit}>{busy ? "Salvataggio…" : action}</button>
      <button type="button" disabled={busy} onClick={cancel}>Annulla</button></div>
  </div>;
}

function NewGoal({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false);
  return open ? <GoalForm taskId={taskId} close={() => setOpen(false)} /> : <button type="button" className="sav-add" onClick={() => setOpen(true)}>Aggiungi una cifra obiettivo</button>;
}

function GoalForm({ taskId, close }: { taskId: string; close: () => void }) {
  const overview = useMissionData<SavingsOverview>("/savings");
  const [target, setTarget] = useState("");
  const [due, setDue] = useState("");
  const [opening, setOpening] = useState("");
  const [existing, setExisting] = useState("");
  const { busy, error, setError, write } = useWrite();
  const unlinked = overview.data?.unlinked ?? [];
  const linked = unlinked.find((item) => item.positionId === existing);
  async function submit() {
    let body: object;
    try {
      const targetCents = target.trim() || !linked?.targetCents ? parseAmount(target) : linked.targetCents;
      body = linked ? { positionId: linked.positionId, version: linked.version, targetCents } : { targetCents, due: due || null, openingCents: opening.trim() && !/^0+$/u.test(opening.trim()) ? parseAmount(opening) : 0 };
    } catch (reason) { setError(message(reason)); return; }
    if (await write(() => mutateMission(`/savings/mission/${taskId}`, "POST", body))) close();
  }
  return <div className="sav"><h3>Obiettivo economico</h3>
    <Fields label="Nuova cifra obiettivo" submit={() => void submit()} cancel={close} busy={busy} error={error} action="Aggiungi obiettivo">
      <div className="sav-grid">
        <label>Cifra da raggiungere (€)<input autoFocus inputMode="decimal" autoComplete="off" placeholder={linked?.targetCents ? plainAmount(linked.targetCents) : "1.000"} value={target} onChange={(event) => setTarget(event.target.value)} /></label>
        {!linked && <><label>Già messi da parte (€, facoltativo)<input inputMode="decimal" autoComplete="off" placeholder="0" value={opening} onChange={(event) => setOpening(event.target.value)} /></label>
          <label>Entro il (facoltativo)<input type="date" value={due} onChange={(event) => setDue(event.target.value)} /></label></>}
        {unlinked.length > 0 && <label>Usa un risparmio già registrato<select value={existing} onChange={(event) => setExisting(event.target.value)}>
          <option value="">No, comincia da qui</option>{unlinked.map((item) => <option key={item.positionId} value={item.positionId}>{item.title} · {euro(item.savedCents)}</option>)}</select></label>}
      </div>
      <p className="sav-note">{linked ? "Il valore attuale diventa il saldo iniziale e resta lo stesso nel Centro Economico." : "Senza una data vale la scadenza della missione."}</p>
    </Fields></div>;
}

/** Versamenti, prelievi, storico e modifica dell'obiettivo. */
function Ledger({ savings }: { savings: SavingsMission }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState("");
  const toggle = (next: NonNullable<Panel>) => { setNotice(""); setPanel(panel?.kind === next.kind ? null : next); };
  const done = (text: string) => { setPanel(null); setNotice(text); };
  return <>
    <div className="sav-actions">
      <button type="button" className="sav-primary" aria-expanded={panel?.kind === "deposit"} onClick={() => toggle({ kind: "deposit" })}>+ Versamento</button>
      <button type="button" aria-expanded={panel?.kind === "withdrawal"} disabled={!savings.savedCents} onClick={() => toggle({ kind: "withdrawal" })}>Prelievo</button>
      <button type="button" aria-expanded={panel?.kind === "history"} onClick={() => toggle({ kind: "history" })}>Storico</button>
      <button type="button" aria-expanded={panel?.kind === "edit"} onClick={() => toggle({ kind: "edit" })}>Modifica obiettivo</button>
    </div>
    {notice && <p className="sav-note" role="status">{notice}</p>}
    {(panel?.kind === "deposit" || panel?.kind === "withdrawal") && <Movement key={panel.kind} kind={panel.kind} savings={savings} done={done} cancel={() => setPanel(null)} />}
    {panel?.kind === "edit" && <EditGoal savings={savings} done={done} cancel={() => setPanel(null)} />}
    {panel?.kind === "history" && <History savings={savings} />}
  </>;
}

function Movement({ kind, savings, done, cancel }: { kind: SavingsKind; savings: SavingsMission; done: (text: string) => void; cancel: () => void }) {
  const deposit = kind === "deposit";
  const today = romeDate(new Date());
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const [fromEntry, setFromEntry] = useState(false);
  const [entryId, setEntryId] = useState("");
  const sources = useMissionData<{ items: SavingsSource[] }>(fromEntry ? "/savings/sources" : null);
  const { busy, error, setError, write } = useWrite();
  const source = sources.data?.items.find((item) => item.entryId === entryId);
  async function submit() {
    let cents: number;
    try {
      cents = parseAmount(amount);
      if (fromEntry && !source) throw Error("Scegli l’entrata da cui arriva il versamento.");
      if (!day) throw Error("Indica la data.");
    } catch (reason) { setError(message(reason)); return; }
    const body = { version: savings.version, kind, cents, day, note, ...(source ? { sourceEntryId: source.entryId } : {}) };
    if (await write(() => mutateMission(`/savings/${savings.positionId}/contributions`, "POST", body))) done(`${deposit ? "Versamento" : "Prelievo"} di ${euro(cents)} registrato.`);
  }
  return <Fields label={deposit ? "Nuovo versamento" : "Nuovo prelievo"} submit={() => void submit()} cancel={cancel} busy={busy} error={error} action={deposit ? "Registra versamento" : "Registra prelievo"}>
    <div className="sav-grid">
      <label>Importo (€)<input autoFocus inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label>Data<input type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} /></label>
      <label className="sav-wide">Nota (facoltativa)<input maxLength={500} autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} /></label>
    </div>
    {deposit && <label className="sav-check"><input type="checkbox" checked={fromEntry} onChange={(event) => { setFromEntry(event.target.checked); setEntryId(""); }} />Viene da un’entrata già registrata</label>}
    {fromEntry && (sources.data ? sources.data.items.length ? <label>Entrata<select value={entryId} onChange={(event) => {
      const next = sources.data?.items.find((item) => item.entryId === event.target.value);
      setEntryId(event.target.value);
      if (next) setDay(next.day);
    }}><option value="">Scegli</option>{sources.data.items.map((item) => <option key={item.entryId} value={item.entryId}>{item.title} · {dayLabel(item.day)} · disponibili {euro(item.remainingCents)}</option>)}</select></label>
      : <p className="sav-note">Nessuna entrata effettiva con una parte ancora disponibile.</p>
      : <p className={sources.error ? "sav-alert" : "sav-note"} role={sources.error ? "alert" : "status"}>{sources.error ?? "Caricamento delle entrate…"}</p>)}
    {fromEntry && <p className="sav-note">L’entrata non cambia e non viene contata due volte.</p>}
  </Fields>;
}

function EditGoal({ savings, done, cancel }: { savings: SavingsMission; done: (text: string) => void; cancel: () => void }) {
  const [target, setTarget] = useState(inputMoney(savings.targetCents).replace(".", ","));
  const [due, setDue] = useState(savings.dueFromMission ? "" : savings.due ?? "");
  const [unlink, setUnlink] = useState(false);
  const { busy, error, setError, write } = useWrite();
  async function submit() {
    let targetCents: number;
    try { targetCents = parseAmount(target); } catch (reason) { setError(message(reason)); return; }
    if (await write(() => mutateMission(`/savings/${savings.positionId}`, "PATCH", { version: savings.version, targetCents, due: due || null }))) done("Obiettivo aggiornato.");
  }
  return <Fields label="Modifica obiettivo" submit={() => void submit()} cancel={cancel} busy={busy} error={error} action="Salva obiettivo">
    <div className="sav-grid">
      <label>Cifra da raggiungere (€)<input autoFocus inputMode="decimal" autoComplete="off" value={target} onChange={(event) => setTarget(event.target.value)} /></label>
      <label>Entro il (facoltativo)<input type="date" value={due} onChange={(event) => setDue(event.target.value)} /></label>
    </div>
    {unlink ? <div className="sav-confirm" role="alertdialog" aria-label="Scollegare il risparmio dalla missione?">
      <p>La missione resta senza cifra obiettivo. Saldo e storico restano nel Centro Economico.</p>
      <div className="sav-actions"><button type="button" autoFocus disabled={busy} onClick={() => void write(() => mutateMission(`/savings/${savings.positionId}/unlink`, "POST", { version: savings.version }))}>Scollega</button>
        <button type="button" onClick={() => setUnlink(false)}>Tieni collegato</button></div>
    </div> : <button type="button" className="sav-link" onClick={() => setUnlink(true)}>Scollega dalla missione</button>}
  </Fields>;
}

const pageSize = 20;
function History({ savings }: { savings: SavingsMission }) {
  const [limit, setLimit] = useState(pageSize);
  const history = useMissionData<SavingsHistory>(`/savings/${savings.positionId}/contributions?limit=${limit}`);
  const [editing, setEditing] = useState<string>();
  const data = history.data;
  if (!data) return <p className={history.error ? "sav-alert" : "sav-note"} role={history.error ? "alert" : "status"}>{history.error ?? "Caricamento dello storico…"}</p>;
  return <div className="sav-history">
    {data.items.length ? <ul aria-label="Versamenti e prelievi">{data.items.map((item) => <li key={item.id} data-state={item.state}>
      {editing === item.id ? <Correction item={item} savings={data.savings} close={() => setEditing(undefined)} />
        : <Row item={item} savings={data.savings} edit={() => setEditing(item.id)} />}</li>)}</ul>
      : <p className="sav-note">Ancora nessun versamento. Il primo comparirà qui.</p>}
    {savings.openingCents > 0 && <p className="sav-note">Saldo iniziale: {euro(savings.openingCents)}</p>}
    {data.hasMore && limit < 100 && <button type="button" onClick={() => setLimit(Math.min(100, limit + pageSize))}>Mostra altri ({data.total - data.items.length})</button>}
    {data.hasMore && limit >= 100 && <p className="sav-note">Qui compaiono i 100 movimenti più recenti su {data.total}.</p>}
  </div>;
}

function Row({ item, savings, edit }: { item: SavingsContribution; savings: SavingsMission; edit: () => void }) {
  const [asking, setAsking] = useState(false);
  const { busy, error, write } = useWrite();
  const what = `${item.kind === "deposit" ? "versamento" : "prelievo"} di ${euro(item.cents)} del ${dayLabel(item.day)}`;
  return <>
    <div className="sav-row"><span><strong>{item.kind === "deposit" ? "+" : "−"} {euro(item.cents)}</strong> <time dateTime={item.day}>{dayLabel(item.day)}</time></span>
      {item.state === "active" ? !asking && <span className="sav-actions"><button type="button" aria-label={`Correggi il ${what}`} onClick={edit}>Correggi</button>
        <button type="button" aria-label={`Storna il ${what}`} onClick={() => setAsking(true)}>Storna</button></span>
        : <span className="sav-tag">Stornato{item.reversedAt && ` il ${dayLabel(romeDate(new Date(item.reversedAt)))}`}</span>}</div>
    {item.note && <p>{item.note}</p>}
    {item.source && <p className="sav-note">Da «{item.source.title}» del {dayLabel(item.source.day)}</p>}
    {correctionLabels(item).map((text, index) => <p key={index} className="sav-note">{text}</p>)}
    {asking && <div className="sav-confirm" role="alertdialog" aria-label={`Stornare il ${what}?`}>
      <p>La riga resta nello storico ma non conta più nel totale.</p>
      <div className="sav-actions"><button type="button" autoFocus disabled={busy} onClick={() => void write(() => mutateMission(`/savings/contributions/${item.id}/reverse`, "POST", { version: savings.version }))}>Storna</button>
        <button type="button" onClick={() => setAsking(false)}>Annulla</button></div></div>}
    {error && <p className="sav-alert" role="alert">{error}</p>}
  </>;
}

function Correction({ item, savings, close }: { item: SavingsContribution; savings: SavingsMission; close: () => void }) {
  const [amount, setAmount] = useState(inputMoney(item.cents).replace(".", ","));
  const [day, setDay] = useState(item.day);
  const [note, setNote] = useState(item.note);
  const { busy, error, setError, write } = useWrite();
  async function submit() {
    let cents: number;
    try { cents = parseAmount(amount); if (!day) throw Error("Indica la data."); } catch (reason) { setError(message(reason)); return; }
    if (cents === item.cents && day === item.day && note.trim() === item.note) { close(); return; }
    if (await write(() => mutateMission(`/savings/contributions/${item.id}/correct`, "POST", { version: savings.version, cents, day, note }))) close();
  }
  return <Fields label={item.kind === "deposit" ? "Correggi versamento" : "Correggi prelievo"} submit={() => void submit()} cancel={close} busy={busy} error={error} action="Salva correzione">
    <div className="sav-grid">
      <label>Importo (€)<input autoFocus inputMode="decimal" autoComplete="off" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <label>Data<input type="date" max={romeDate(new Date())} value={day} onChange={(event) => setDay(event.target.value)} /></label>
      <label className="sav-wide">Nota (facoltativa)<input maxLength={500} autoComplete="off" value={note} onChange={(event) => setNote(event.target.value)} /></label>
    </div>
  </Fields>;
}
