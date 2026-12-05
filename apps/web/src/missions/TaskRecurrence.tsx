import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import type { OccurrencePatch, OccurrenceResolution, RecurrenceKind, RecurrenceOccurrence, RecurrenceRule, RecurrenceRuleInput, RecurrenceRuleState, RecurrenceRuleUpdate } from "@the-plan/contracts";
import { useDraftForm, leaveEditor, discardDraft, useHasDraftsIn } from "./draftGuard";
import { announceMissionChange, missionRequest, RequestError, versionConflict } from "./missionClient";
import { ConflictPanel } from "./ConflictPanel";
import { changedFields, type FieldReaders } from "./conflict";
import "./task-recurrence.css";

type Props = { taskId: string; configRef: RefObject<HTMLDivElement | null>; actions: ReactNode };
type QueryState<T> = { path: string; value?: T; error?: string };
const ruleLabels: Record<RecurrenceKind, string> = {
  once: "Una sola volta",
  daily: "Ogni giorno",
  weekly: "Giorni fissi",
  monthly: "Ogni mese",
  "weekly-target": "Obiettivo settimanale senza giorni fissi",
};
const days = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const statuses = { pending: "Da fare", completed: "Completata", skipped: "Saltata" };
const ruleFields: FieldReaders<RecurrenceRule | null> = {
  Frequenza: (rule) => rule?.kind, "Data di inizio": (rule) => rule?.anchorDate, Intervallo: (rule) => rule?.interval,
  "Giorni fissi": (rule) => rule?.weekdays, "Sessioni a settimana": (rule) => rule?.timesPerWeek, Ora: (rule) => rule?.time,
  Fine: (rule) => rule?.endDate, "Massimo occorrenze": (rule) => rule?.maxOccurrences,
};
const occurrenceFields: FieldReaders<RecurrenceOccurrence> = {
  Stato: (entry) => entry.status, Data: (entry) => entry.scheduledDate, Ora: (entry) => entry.scheduledTime, Note: (entry) => entry.notes,
};
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" });
const displayDateFormat = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

function todayInRome() {
  const parts = Object.fromEntries(dateFormat.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateOffset(date: string, daysFromDate: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + daysFromDate);
  return value.toISOString().slice(0, 10);
}

function displayDate(date: string) {
  return displayDateFormat.format(new Date(`${date}T00:00:00Z`));
}

function describeOccurrence(entry: RecurrenceOccurrence) {
  return entry.scheduledDate
    ? displayDate(entry.scheduledDate)
    : entry.windowStart && entry.windowEnd
      ? `Sessione ${entry.slot} · ${displayDate(entry.windowStart)} – ${displayDate(entry.windowEnd)}`
      : entry.key;
}

function useRecurrenceQuery<T>(path: string | null) {
  const [result, setResult] = useState<QueryState<T>>({ path: path ?? "" });
  useEffect(() => {
    if (!path) return;
    const requestPath = path;
    let active: AbortController | undefined;
    function load() {
      active?.abort();
      const current = new AbortController();
      active = current;
      void missionRequest<T>(requestPath, { signal: current.signal }).then(
        (value) => { if (!current.signal.aborted) setResult({ path: requestPath, value }); },
        (error: unknown) => {
          if (!current.signal.aborted) setResult({ path: requestPath, error: error instanceof Error ? error.message : "Caricamento non riuscito." });
        },
      );
    }
    load();
    window.addEventListener("the-plan:data-change", load);
    return () => {
      active?.abort();
      window.removeEventListener("the-plan:data-change", load);
    };
  }, [path]);
  return result.path === path ? result : { path: path ?? "" };
}

function json(method: string, payload: object): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

export function TaskRecurrence(props: Props) {
  return <RecurrencePanel key={props.taskId} {...props} />;
}

function RecurrencePanel({ taskId, configRef, actions }: Props) {
  const task = `/tasks/${encodeURIComponent(taskId)}`;
  const [range, setRange] = useState(() => {
    const today = todayInRome();
    return { from: dateOffset(today, -7), to: dateOffset(today, 28) };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [showOccurrences, setShowOccurrences] = useState(false);
  const dirty = useHasDraftsIn(configRef);
  const rule = useRecurrenceQuery<RecurrenceRuleState>(task + "/recurrence");
  const [baseline, setBaseline] = useState(rule.value);
  if (!dirty && rule.value && rule.value !== baseline) setBaseline(rule.value);
  const config = dirty ? baseline : rule.value;
  const occurrences = useRecurrenceQuery<{ occurrences: RecurrenceOccurrence[] }>(
    showOccurrences ? task + "/occurrences?" + new URLSearchParams(range).toString() : null,
  );

  /** onConflict receives the body of a 409 for a newer stored version (Sprint 03.4.3). */
  async function change(path: string, request: RequestInit, notice: string, onConflict?: (details: Record<string, unknown>) => void) {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await missionRequest(path, request);
      setNotice(notice);
      announceMissionChange();
      return true;
    } catch (reason) {
      if (onConflict && versionConflict(reason)) onConflict(reason.details);
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function updateRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get("from"));
    const to = String(data.get("to"));
    if (from && to && from <= to) {
      void leaveEditor(() => setRange({ from, to }), event.currentTarget.parentElement!);
      setError(undefined);
    } else setError("Indica un intervallo valido.");
  }

  return (
    <section className="task-recurrence" aria-label="Ricorrenza e occorrenze">
      <div ref={configRef}>
        {error && <p className="task-recurrence__error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {rule.error && <p className="task-recurrence__error" role="alert">{rule.error}</p>}
        {config ? <RuleEditor key={JSON.stringify(config)} path={task + "/recurrence"}
          state={config} busy={busy} onResult={(result) => {
            setError(result.error);
            setNotice(result.notice);
          }} /> : !rule.error && <p>Caricamento regola…</p>}
      </div>
      {actions}
      <details className="task-recurrence__occurrences" onToggle={(event) => {
        if (event.currentTarget.open) setShowOccurrences(true);
      }}>
        <summary>Gestisci singole occorrenze</summary>
        <p>Le azioni qui si salvano separatamente e valgono per la singola occorrenza.</p>
        <form className="task-recurrence__fields" onSubmit={updateRange}>
          <label>Dal <input name="from" type="date" defaultValue={range.from} required /></label>
          <label>Al <input name="to" type="date" defaultValue={range.to} required /></label>
          <button type="submit">Mostra occorrenze</button>
        </form>
        {occurrences.error && <p className="task-recurrence__error" role="alert">{occurrences.error}</p>}
        {showOccurrences && !occurrences.value && !occurrences.error && <p>Caricamento occorrenze…</p>}
        {occurrences.value?.occurrences.length === 0 && <p>Nessuna occorrenza nell’intervallo.</p>}
        {occurrences.value && occurrences.value.occurrences.length > 0 && (
          <ul className="task-recurrence__list">
            {occurrences.value.occurrences.map((entry) => (
              <OccurrenceRow key={entry.key} entry={entry} busy={busy} onChange={(patch, onConflict) => (
                change(`${task}/occurrences/${encodeURIComponent(entry.key)}`, json("PATCH", patch), "Occorrenza aggiornata.", onConflict)
              )} />
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

/**
 * Whole-series edit. Sprint 03.4.3: the save carries the rule version it was opened with; a newer rule opens the shared
 * conflict panel, and future occurrences changed by hand that the new rule no longer generates wait for an explicit
 * choice (keep or retire) before anything is written.
 */
function RuleEditor({ path, state, busy, onResult }: {
  path: string;
  state: RecurrenceRuleState;
  busy: boolean;
  onResult: (result: { notice?: string; error?: string }) => void;
}) {
  const rule = state.rule;
  const [kind, setKind] = useState<RecurrenceKind>(rule?.kind ?? "daily");
  const [mode, setMode] = useState<"none" | "periodic" | "target">(rule ? rule.kind === "weekly-target" ? "target" : "periodic" : "none");
  const savedKind = mode === "target" ? "weekly-target" : kind === "weekly-target" ? "weekly" : kind;
  const supportsInterval = savedKind === "daily" || savedKind === "weekly" || savedKind === "monthly";
  const form = useRef<HTMLFormElement | null>(null);
  // Set only after an explicit choice in the conflict or occurrence panels.
  const accepted = useRef<number | null | undefined>(undefined);
  const resolutions = useRef<Record<string, OccurrenceResolution>>({});
  const [conflict, setConflict] = useState<RecurrenceRuleState>();
  const [choice, setChoice] = useState<{ occurrences: RecurrenceOccurrence[]; picks: Record<string, OccurrenceResolution> }>();
  const choiceTitle = useId();
  const draft = useDraftForm(async (element) => {
    const values = new FormData(element);
    const expectedVersion = accepted.current !== undefined ? accepted.current : state.version;
    if (mode === "none" && expectedVersion === null) return true;
    const input: RecurrenceRuleInput = { kind: savedKind, anchorDate: String(values.get("anchor") || rule?.anchorDate || todayInRome()) };
    if (mode === "periodic" && supportsInterval) input.interval = Number(values.get("interval"));
    if (mode === "periodic" && savedKind === "weekly") {
      const weekdays = values.getAll("weekday").map(Number);
      if (weekdays.length) input.weekdays = weekdays;
    }
    if (mode === "target") input.timesPerWeek = Number(values.get("timesPerWeek"));
    if (values.get("time")) input.time = String(values.get("time"));
    if (values.get("end")) input.endDate = String(values.get("end"));
    if (values.get("count")) input.maxOccurrences = Number(values.get("count"));
    if (mode === "target" && rule?.kind === "weekly-target") {
      if (rule.endDate) input.endDate = rule.endDate;
      if (rule.maxOccurrences) input.maxOccurrences = rule.maxOccurrences;
    }
    const body: RecurrenceRuleUpdate = { ...input, expectedVersion, resolutions: resolutions.current };
    try {
      if (mode === "none") await missionRequest(`${path}?version=${expectedVersion}`, { method: "DELETE" });
      else await missionRequest(path, json("PUT", body));
    } catch (reason) {
      if (versionConflict(reason)) {
        setChoice(undefined);
        setConflict(reason.details.current as RecurrenceRuleState);
        onResult({ error: "Regola non salvata: è stata modificata altrove. La tua regola è ancora nel modulo." });
      } else if (reason instanceof RequestError && reason.status === 409 && reason.details.code === "OCCURRENCE_CHOICE") {
        setConflict(undefined);
        setChoice({ occurrences: reason.details.occurrences as RecurrenceOccurrence[], picks: { ...resolutions.current } });
        onResult({ error: reason.message });
      } else onResult({ error: reason instanceof Error ? reason.message : "Salvataggio non riuscito." });
      return false;
    }
    accepted.current = undefined;
    resolutions.current = {};
    setConflict(undefined);
    setChoice(undefined);
    onResult({ notice: mode === "none" ? "Ricorrenza disattivata. Lo storico è conservato." : rule ? "Regola della serie salvata. Vale da oggi in poi; le occorrenze passate restano come erano." : "Regola creata." });
    announceMissionChange();
    return true;
  });
  const attachDraft = draft.ref;
  // Stable: a new ref callback on each render would detach the form and drop its draft.
  const attachForm = useCallback((element: HTMLFormElement | null) => { attachDraft(element); form.current = element; }, [attachDraft]);

  return (<>
    {conflict && <ConflictPanel title="La regola della serie è cambiata mentre la modificavi" fields={changedFields(rule, conflict.rule, ruleFields)}
      overwriteLabel="Salva la mia regola sopra la nuova versione" discardLabel="Scarta la mia regola e carica la nuova versione"
      onOverwrite={() => { accepted.current = conflict.version; setConflict(undefined); form.current?.requestSubmit(); }}
      onDiscard={() => { discardDraft(form.current); setConflict(undefined); onResult({}); announceMissionChange(); }}
      onContinue={() => setConflict(undefined)} />}
    {choice && <section className="architect-conflict" role="group" aria-labelledby={choiceTitle}>
      <h2 id={choiceTitle}>Occorrenze future modificate a mano</h2>
      <p>La nuova regola non genera più queste occorrenze, che avevi cambiato una per una. Scegli per ciascuna se conservarla come occorrenza a sé oppure ritirarla: la modifica ritirata resta leggibile nello storico. Finché non confermi non viene salvato nulla.</p>
      <ul className="task-recurrence__list">{choice.occurrences.map((entry) => <li key={entry.key} className="task-recurrence__item">
        <span>{describeOccurrence(entry)}{entry.scheduledTime && ` · ${entry.scheduledTime}`}{entry.notes && ` · ${entry.notes}`} <small>{statuses[entry.status]}</small></span>
        <div className="architect-modes" role="radiogroup" aria-label={`Occorrenza ${describeOccurrence(entry)}`}>
          {(["keep", "retire"] as const).map((value) => <label key={value}><input type="radio" name={`resolution-${entry.key}`} value={value}
            checked={choice.picks[entry.key] === value} onChange={() => setChoice({ ...choice, picks: { ...choice.picks, [entry.key]: value } })} />
            <span>{value === "keep" ? "Conserva come occorrenza a sé" : "Ritira"}</span></label>)}
        </div>
      </li>)}</ul>
      <div>
        <button type="button" disabled={busy || choice.occurrences.some((entry) => !choice.picks[entry.key])}
          onClick={() => { resolutions.current = choice.picks; form.current?.requestSubmit(); }}>Applica la nuova regola con queste scelte</button>
        <button type="button" onClick={() => setChoice(undefined)}>Continua a modificare la regola</button>
      </div>
    </section>}
    <form className="task-recurrence__rule" {...draft} ref={attachForm} noValidate>
      <fieldset className="task-recurrence__fields" disabled={busy}>
        <label>Ripetizione<select name="repeatMode" value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
          <option value="none">Non ripetere</option>
          <option value="periodic">Periodica</option>
          <option value="target">Volte a settimana</option>
        </select></label>
        {mode === "target" && <label>Volte alla settimana
          <input type="number" name="timesPerWeek" min={1} max={21} defaultValue={rule?.timesPerWeek ?? 3} required />
        </label>}
        {mode === "periodic" && <>
          <label>Frequenza<select name="period" value={savedKind} onChange={(event) => setKind(event.target.value as RecurrenceKind)}>
            {(["daily", "weekly", "monthly", "once"] as const).map((value) => <option key={value} value={value}>{ruleLabels[value]}</option>)}
          </select></label>
          {supportsInterval && <label>Ogni {savedKind === "daily" ? "N giorni" : savedKind === "weekly" ? "N settimane" : "N mesi"}
            <input type="number" name="interval" min={1} max={365} defaultValue={rule?.interval ?? 1} required />
          </label>}
          {savedKind === "weekly" && <fieldset className="task-recurrence__week">
            <legend>Giorni fissi</legend>
            {days.map((day, index) => <label key={day}>
              <input type="checkbox" name="weekday" value={index + 1} defaultChecked={rule?.weekdays.includes(index + 1)} /> {day}
            </label>)}
          </fieldset>}
          <details className="task-recurrence__advanced">
            <summary>Inizio, termine e orario</summary>
            <div className="task-recurrence__fields">
              <label>Data di inizio <input type="date" name="anchor" defaultValue={rule?.anchorDate ?? todayInRome()} /></label>
              <label>Fine facoltativa <input type="date" name="end" defaultValue={rule?.endDate ?? ""} /></label>
              <label>Massimo occorrenze <input type="number" name="count" min={1} max={10000} defaultValue={rule?.maxOccurrences ?? ""} /></label>
              <label>Ora locale facoltativa <input type="time" name="time" defaultValue={rule?.time ?? ""} /></label>
            </div>
          </details>
        </>}
        {mode === "none" && rule && <small>Il salvataggio disattiva la serie. Lo storico resta disponibile.</small>}
      </fieldset>
    </form>
  </>);
}

/** Single-occurrence edit (never the series). Sprint 03.4.3: sent with the occurrence version it was made on. */
function OccurrenceRow({ entry, busy, onChange: send }: { entry: RecurrenceOccurrence; busy: boolean; onChange: (patch: OccurrencePatch & { expectedVersion: number }, onConflict: (details: Record<string, unknown>) => void) => Promise<boolean> }) {
  const when = describeOccurrence(entry);
  const [conflict, setConflict] = useState<{ patch: OccurrencePatch; current: RecurrenceOccurrence }>();
  function onChange(patch: OccurrencePatch, version = entry.version) {
    return send({ ...patch, expectedVersion: version }, (details) => setConflict({ patch, current: details.occurrence as RecurrenceOccurrence }))
      .then((ok) => { if (ok) setConflict(undefined); return ok; });
  }

  const draft = useDraftForm(async (form) => {
    const values = new FormData(form);
    const date = String(values.get("date")) || null;
    const time = String(values.get("time")) || null;
    const notes = String(values.get("notes")) || null;
    const patch: OccurrencePatch = {};
    if (date !== entry.scheduledDate) patch.scheduledDate = date;
    if (time !== entry.scheduledTime) patch.scheduledTime = time;
    if (notes !== entry.notes) patch.notes = notes;
    return !Object.keys(patch).length || onChange(patch);
  });

  return (
    <li className="task-recurrence__item">
      {conflict && <ConflictPanel title={`L'occorrenza ${when} è cambiata mentre la modificavi`} busy={busy}
        fields={changedFields(entry, conflict.current, occurrenceFields)}
        overwriteLabel="Applica comunque la mia modifica" discardLabel="Lascia stare e carica la versione attuale"
        onOverwrite={() => void onChange(conflict.patch, conflict.current.version)}
        onDiscard={() => { setConflict(undefined); announceMissionChange(); }} onContinue={() => setConflict(undefined)} />}
      <span>{when}{entry.scheduledTime && ` · ${entry.scheduledTime}`} <small data-overdue={entry.overdue}>{entry.overdue ? "Scaduta" : statuses[entry.status]}</small></span>
      <div className="task-recurrence__fields">
        {entry.status === "pending" ? <>
          <button type="button" disabled={busy} aria-label={`Completa occorrenza ${when}`} onClick={() => onChange({ status: "completed" })}>Completa</button>
          <button type="button" disabled={busy} aria-label={`Salta occorrenza ${when}`} onClick={() => onChange({ status: "skipped" })}>Salta</button>
        </> : <button type="button" disabled={busy} aria-label={`Riapri occorrenza ${when}`} onClick={() => onChange({ status: "pending" })}>Riapri occorrenza</button>}
      </div>
      <details>
        <summary>Modifica occorrenza</summary>
        <form key={JSON.stringify([entry.scheduledDate, entry.scheduledTime, entry.notes])} {...draft}>
          <fieldset className="task-recurrence__fields" disabled={busy}>
            <label>Data <input name="date" type="date" defaultValue={entry.scheduledDate ?? ""} /></label>
            <label>Ora <input name="time" type="time" defaultValue={entry.scheduledTime ?? ""} /></label>
            <label>Note <textarea name="notes" rows={2} maxLength={8000} defaultValue={entry.notes ?? ""} /></label>
            <button type="submit">Salva solo questa occorrenza</button>
          </fieldset>
        </form>
      </details>
    </li>
  );
}
