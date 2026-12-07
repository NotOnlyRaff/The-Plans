import { useState, type FormEvent } from "react";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { DossierOutcome, ReviewCadence, ReviewData, ReviewDiff, ReviewPlanData, ReviewSnapshot, ReviewWorkspace, SignalEvaluation, StrategicSignal } from "../../../../packages/contracts/strategic-life.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { cadences, conditionLabels, dateTime, goalStates, inDays, message, newId, romeToday } from "./lifeLabels";

type PlanRecord = StrategicRecord & { data: ReviewPlanData };
type ReviewRecord = StrategicRecord & { data: ReviewData };
const evaluate = (path: string, init?: RequestInit) => missionRequest<SignalEvaluation>(path, { ...init, method: "POST" });
const originLabels = { periodic: "Revisione periodica", adaptive: "Condizione adattiva", checkpoint: "Checkpoint" } as const;

/** Badge data for the room navigation: signals are evaluated locally each time the room opens. */
export function useSignalCount() {
  const result = useMissionData<SignalEvaluation>("/strategic/signals/evaluate", evaluate);
  return result.data?.open.length ?? 0;
}

export function Reviews({ initialRecord }: { initialRecord?: string }) {
  const signals = useMissionData<SignalEvaluation>("/strategic/signals/evaluate", evaluate);
  const [working, setWorking] = useState<{ signalKeys: string[]; planId: string | null; origin: ReviewData["origin"]; cadence: ReviewCadence } | null>(null);
  const plans = useMissionData<{ items: PlanRecord[] }>("/strategic/records?kind=review-plan");
  const [planEditor, setPlanEditor] = useState<PlanRecord | "new">();
  const [error, setError] = useState("");
  const evaluation = signals.data;
  const [snoozing, setSnoozing] = useState<{ id: string; until: string }>();
  async function act(signal: StrategicSignal, action: "snooze" | "dismiss" | "reopen", until: string | null = null) {
    setError("");
    try {
      await missionRequest(`/strategic/signals/${signal.id}`, { method: "PATCH", body: JSON.stringify({ action, version: signal.version, until }) });
      setSnoozing(undefined);
      announceMissionChange();
    } catch (failure) { setError(message(failure)); }
  }
  return <section className="strat-surface" aria-label="Revisioni strategiche">
    <h2>Revisioni strategiche</h2>
    <p><small>Le revisioni sono un momento per fermarti e guardare. Qui nulla si applica da solo: segnali e condizioni ti dicono soltanto che potrebbe essere il momento giusto.</small></p>
    {(error || signals.error) && <p role="alert">{error || signals.error}</p>}
    <section aria-label="Segnali di revisione"><h3>Da rivedere {evaluation ? `(${evaluation.open.length})` : ""}</h3>
      {evaluation && !evaluation.open.length && <p>Nessun segnale aperto. {evaluation.snoozed ? `${evaluation.snoozed} rimandati. ` : ""}Controllato il {dateTime(evaluation.evaluatedAt)}.</p>}
      <ul className="strat-list">{evaluation?.open.map((signal) => <li key={signal.id} className="strat-signal">
        <strong>{signal.title}</strong>
        <small>{originLabels[signal.origin]} · visto {signal.seenCount} {signal.seenCount === 1 ? "volta" : "volte"} dal {dateTime(signal.firstSeenAt)}</small>
        <p>{signal.reason}</p>
        <div className="strat-actions">
          <button type="button" onClick={() => setWorking({ signalKeys: [signal.key], planId: null, origin: signal.origin === "adaptive" ? "adaptive" : "periodic", cadence: "Straordinaria" })}>Avvia revisione</button>
          {snoozing?.id === signal.id
            ? <><label>Rimanda fino al<input type="date" value={snoozing.until} min={inDays(1)} onChange={(event) => setSnoozing({ id: signal.id, until: event.target.value })} /></label>
              <button type="button" disabled={!snoozing.until} onClick={() => void act(signal, "snooze", snoozing.until)}>Conferma rinvio</button></>
            : <button type="button" onClick={() => setSnoozing({ id: signal.id, until: inDays(7) })}>Rimanda</button>}
          <button type="button" onClick={() => void act(signal, "dismiss")}>Non ora</button>
        </div>
      </li>)}</ul>
      {!!evaluation?.unevaluable.length && <details><summary>{evaluation.unevaluable.length} condizioni non valutabili</summary>
        <ul>{evaluation.unevaluable.map((row, index) => <li key={index}>{row.title} · {row.reason}</li>)}</ul><small>Non sono né soddisfatte né non soddisfatte: manca il dato.</small></details>}
      {!!evaluation?.skipped.length && <ul>{evaluation.skipped.map((row) => <li key={row}><small>{row}</small></li>)}</ul>}
    </section>
    <div className="strat-actions"><button type="button" onClick={() => setWorking({ signalKeys: [], planId: null, origin: "manual", cadence: "Straordinaria" })}>Avvia una revisione ora</button></div>
    {working && <ReviewWorkspaceForm key={working.signalKeys.join() + working.cadence} start={working} done={() => { setWorking(null); announceMissionChange(); }} />}
    <section aria-label="Piani di revisione"><div className="strat-actions"><h3>Piani di revisione</h3><button type="button" onClick={() => setPlanEditor("new")}>Nuovo piano</button></div>
      <small>Scegli tu quali modalità attivare: periodica (alla cadenza indicata), adattiva (quando una condizione che hai definito si verifica) o solo manuale.</small>
      {planEditor && <PlanForm key={planEditor === "new" ? "new" : planEditor.id} item={planEditor === "new" ? undefined : planEditor} done={() => { setPlanEditor(undefined); announceMissionChange(); }} />}
      <ul className="strat-list">{plans.data?.items.map((plan) => <li key={plan.id}>
        <strong>{plan.title}</strong>
        <small>{plan.data.cadence}{plan.data.intervalDays ? ` · ogni ${plan.data.intervalDays} giorni` : ""} · da {plan.data.anchor} · {plan.data.periodic ? "periodica" : "non periodica"} · {plan.data.adaptive ? "adattiva" : "non adattiva"} · {plan.status === "archived" ? "archiviato" : "attivo"}</small>
        <div className="strat-actions"><button type="button" onClick={() => setPlanEditor(plan)}>Modifica</button>
          <button type="button" onClick={() => setWorking({ signalKeys: [], planId: plan.id, origin: "manual", cadence: plan.data.cadence })}>Avvia revisione di questo piano</button></div>
      </li>)}</ul>
    </section>
    <ReviewHistory initialRecord={initialRecord} />
  </section>;
}

function PlanForm({ item, done }: { item?: PlanRecord; done: () => void }) {
  const [error, setError] = useState("");
  const [custom, setCustom] = useState(item?.data.cadence === "Personalizzata");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "");
    const cadence = read("cadence");
    try {
      await missionRequest(item ? `/strategic/records/${item.id}` : "/strategic/records", { method: item ? "PATCH" : "POST", body: JSON.stringify({ kind: "review-plan", version: item?.version, title: read("title"), data: {
        cadence, intervalDays: cadence === "Personalizzata" ? Number(read("interval")) : null, anchor: read("anchor"), periodic: fields.get("periodic") === "on", adaptive: fields.get("adaptive") === "on", note: read("note") } }) });
      done();
    } catch (failure) { setError(message(failure, "Salvataggio non riuscito.")); }
  }
  return <form className="strat-form" onSubmit={(event) => void submit(event)}>
    {error && <p role="alert" className="strat-wide">{error}</p>}
    <label>Titolo<input name="title" required maxLength={160} defaultValue={item?.title} /></label>
    <label>Cadenza<select name="cadence" defaultValue={item?.data.cadence ?? "Mensile"} onChange={(event) => setCustom(event.target.value === "Personalizzata")}>{cadences.filter((entry) => entry !== "Straordinaria").map((entry) => <option key={entry}>{entry}</option>)}</select></label>
    {custom && <label>Ogni quanti giorni<input type="number" name="interval" min={1} max={730} required defaultValue={item?.data.intervalDays ?? 14} /></label>}
    <label>Parte dal<input type="date" name="anchor" required defaultValue={item?.data.anchor ?? romeToday()} /></label>
    <label className="strat-check"><input type="checkbox" name="periodic" defaultChecked={item?.data.periodic ?? true} /> Revisione periodica</label>
    <label className="strat-check"><input type="checkbox" name="adaptive" defaultChecked={item?.data.adaptive ?? false} /> Revisione adattiva (condizioni delle stagioni e delle decisioni)</label>
    <label className="strat-wide">Nota<textarea name="note" defaultValue={item?.data.note} maxLength={1000} /></label>
    <div className="strat-actions strat-wide"><button>Salva piano</button><button type="button" onClick={done}>Annulla</button>
      {item && <button type="button" onClick={async () => { try { await missionRequest(`/strategic/records/${item.id}`, { method: "PATCH", body: JSON.stringify({ version: item.version, status: item.status === "archived" ? "active" : "archived" }) }); done(); } catch (failure) { setError(message(failure)); } }}>{item.status === "archived" ? "Riattiva" : "Archivia"}</button>}</div>
  </form>;
}

function ReviewWorkspaceForm({ start, done }: { start: { signalKeys: string[]; planId: string | null; origin: ReviewData["origin"]; cadence: ReviewCadence }; done: () => void }) {
  const workspace = useMissionData<ReviewWorkspace>("/strategic/review/workspace");
  const [checkpoints, setCheckpoints] = useState<{ id: string; date: string; title: string }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(phase: "draft" | "completed", form: HTMLFormElement) {
    const fields = new FormData(form);
    const read = (name: string) => String(fields.get(name) ?? "");
    setBusy(true); setError("");
    try {
      await missionRequest("/strategic/records", { method: "POST", body: JSON.stringify({ kind: "review", title: read("title"), data: {
        phase, cadence: read("cadence"), origin: start.origin, planId: start.planId, date: romeToday(), period: workspace.data ? workspace.data.period : null,
        observations: read("observations"), reflections: read("reflections"), observedResults: read("observedResults"), desiredChanges: read("desiredChanges"), nextActions: read("nextActions"),
        checkpoints: checkpoints.filter((row) => row.date), signalKeys: start.signalKeys } }) });
      done();
    } catch (failure) { setError(message(failure, "Salvataggio non riuscito.")); }
    finally { setBusy(false); }
  }
  return <form className="strat-form" onSubmit={(event) => { event.preventDefault(); void submit("completed", event.currentTarget); }}>
    <h3>Revisione in corso</h3>
    {workspace.loading && <p role="status" className="strat-wide">Raccolgo la situazione attuale…</p>}
    {workspace.error && <p role="alert" className="strat-wide">{workspace.error}</p>}
    {error && <p role="alert" className="strat-wide">{error}</p>}
    {workspace.data && <div className="strat-wide"><SnapshotView snapshot={workspace.data} /><DiffView diff={workspace.data.diff} /></div>}
    <label>Titolo<input name="title" required maxLength={160} defaultValue={`Revisione del ${new Date().toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })}`} /></label>
    <label>Cadenza<select name="cadence" defaultValue={start.cadence}>{cadences.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
    {([["observations", "Che cosa osservo"], ["observedResults", "Risultati osservati"], ["reflections", "Riflessioni"], ["desiredChanges", "Che cosa vorrei cambiare"], ["nextActions", "Prossime azioni"]] as const).map(([key, label]) =>
      <label key={key} className="strat-wide">{label}<textarea name={key} maxLength={8000} /></label>)}
    <fieldset className="strat-wide"><legend>Prossimi checkpoint</legend>
      {checkpoints.map((row) => <div key={row.id} className="strat-rule"><label>Data<input type="date" required value={row.date} onChange={(event) => setCheckpoints(checkpoints.map((entry) => entry.id === row.id ? { ...entry, date: event.target.value } : entry))} /></label>
        <label>Titolo<input value={row.title} maxLength={160} onChange={(event) => setCheckpoints(checkpoints.map((entry) => entry.id === row.id ? { ...entry, title: event.target.value } : entry))} /></label>
        <button type="button" onClick={() => setCheckpoints(checkpoints.filter((entry) => entry.id !== row.id))}>Rimuovi</button></div>)}
      {checkpoints.length < 10 && <button type="button" onClick={() => setCheckpoints([...checkpoints, { id: newId(), date: "", title: "Prossimo checkpoint" }])}>Aggiungi checkpoint</button>}
    </fieldset>
    <p className="strat-wide"><small>Concludendo, la situazione qui sopra viene congelata nella revisione: i cambiamenti futuri non la riscrivono. Una bozza resta modificabile.</small></p>
    <div className="strat-actions strat-wide"><button disabled={busy || !workspace.data}>Concludi e congela</button>
      <button type="button" disabled={busy} onClick={(event) => { const form = event.currentTarget.form; if (form?.reportValidity()) void submit("draft", form); }}>Salva bozza</button>
      <button type="button" onClick={done}>Annulla</button></div>
  </form>;
}

function ReviewHistory({ initialRecord }: { initialRecord?: string }) {
  const [offset, setOffset] = useState(0);
  const reviews = useMissionData<{ items: ReviewRecord[]; hasMore: boolean }>(`/strategic/records?kind=review&offset=${offset}`);
  const [error, setError] = useState("");
  return <section aria-label="Revisioni svolte"><h3>Revisioni svolte</h3>
    {(error || reviews.error) && <p role="alert">{error || reviews.error}</p>}
    {reviews.data && !reviews.data.items.length && <p>Nessuna revisione ancora. La prima fotografia dura pochi minuti.</p>}
    <ul className="strat-list">{reviews.data?.items.map((entry) => <li key={entry.id}>
      <strong>{entry.title}</strong>
      <small>{entry.data.date ?? ""} · {entry.data.cadence ?? ""} · {entry.data.phase === "draft" ? "Bozza" : "Conclusa"}{entry.data.origin && entry.data.origin !== "manual" ? ` · ${entry.data.origin === "adaptive" ? "adattiva" : "periodica"}` : ""}</small>
      {entry.data.snapshot && <small>Fotografia congelata il {dateTime(entry.data.snapshot.capturedAt)}</small>}
      <details open={entry.id === initialRecord}><summary>Consulta</summary>
        {([["observations", "Osservazioni"], ["observedResults", "Risultati osservati"], ["reflections", "Riflessioni"], ["desiredChanges", "Cambiamenti desiderati"], ["nextActions", "Prossime azioni"]] as const).map(([key, label]) => entry.data[key] ? <p key={key} className="strat-text"><strong>{label}</strong><br />{entry.data[key]}</p> : null)}
        {entry.data.checkpoints?.map((row) => <p key={row.id}>Checkpoint · {row.date} · {row.title}</p>)}
        {entry.data.snapshot ? <><p><small>La fotografia non cambia se il piano cambia.</small></p><SnapshotView snapshot={entry.data.snapshot} frozen /><DiffView diff={entry.data.diff} /></> : <p><small>Questa revisione non ha una fotografia congelata.</small></p>}
      </details>
      <div className="strat-actions">
        {entry.data.phase === "draft" && <button type="button" onClick={async () => { try { await missionRequest(`/strategic/records/${entry.id}`, { method: "PATCH", body: JSON.stringify({ version: entry.version, data: { ...entry.data, phase: "completed" } }) }); announceMissionChange(); } catch (failure) { setError(message(failure)); } }}>Concludi e congela</button>}
        <button type="button" onClick={async () => { try { await missionRequest(`/strategic/records/${entry.id}`, { method: "PATCH", body: JSON.stringify({ version: entry.version, status: entry.status === "archived" ? "active" : "archived" }) }); announceMissionChange(); } catch (failure) { setError(message(failure)); } }}>{entry.status === "archived" ? "Riattiva" : "Archivia"}</button>
      </div>
    </li>)}</ul>
    <div className="strat-actions"><button disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Precedenti</button><button disabled={!reviews.data?.hasMore} onClick={() => setOffset(offset + 50)}>Successivi</button></div>
  </section>;
}

const money = (value: number | null) => value === null ? "non calcolabile" : `${value} €`;
export function SnapshotView({ snapshot, frozen = false }: { snapshot: ReviewSnapshot; frozen?: boolean }) {
  return <div className="strat-snapshot" aria-label={frozen ? "Fotografia congelata" : "Situazione attuale"}>
    <p><strong>Periodo</strong> {snapshot.period.from} → {snapshot.period.to}</p>
    <p><strong>Obiettivi</strong> {snapshot.goals.length}{snapshot.goalsTruncated ? "+" : ""} · {snapshot.goals.filter((goal) => goal.status === "ACTIVE").length} attivi, {snapshot.goals.filter((goal) => goal.status === "PAUSED").length} sospesi, {snapshot.goals.filter((goal) => goal.status === "COMPLETED").length} raggiunti</p>
    {!!snapshot.goals.length && <ul className="strat-goal-list">{snapshot.goals.slice(0, 30).map((goal) => <li key={goal.id}>{goal.title} · {goalStates[goal.status] ?? goal.status} · {goal.targetDate ?? "senza data"}</li>)}
      {snapshot.goals.length > 30 && <li>… altri {snapshot.goals.length - 30}</li>}</ul>}
    {"unavailable" in snapshot.time ? <p><strong>Tempo</strong> {snapshot.time.unavailable}</p> : <p><strong>Tempo</strong> occupato {snapshot.time.occupied} min · residuo {snapshot.time.free === null ? "non calcolabile" : `${snapshot.time.free} min`} · sovrapposizioni {snapshot.time.overlap} min</p>}
    {"unavailable" in snapshot.economy ? <p><strong>Economia</strong> {snapshot.economy.unavailable}</p> : <p><strong>Economia</strong> minimo {money(snapshot.economy.minimumEur)} · finale {money(snapshot.economy.closingEur)}{snapshot.economy.firstBelowReserve ? ` · sotto riserva dal ${snapshot.economy.firstBelowReserve}` : ""}</p>}
    {!!snapshot.indicators.length && <><strong>Indicatori</strong><ul>{snapshot.indicators.map((row) => <li key={row.id}>{row.title} · {row.current !== null ? `${row.current}${row.target !== null ? ` / ${row.target}` : ""} ${row.unit ?? ""}` : row.observation ?? "dato non disponibile"}{row.reached ? " · raggiunto" : ""}</li>)}</ul></>}
    {snapshot.season && <p><strong>Stagione</strong> {snapshot.season.title} ({snapshot.season.mode}){snapshot.season.rules.length ? ` · ${snapshot.season.rules.map((rule) => `${rule.title}: ${rule.status}`).join(", ")}` : ""}</p>}
    {!!snapshot.decisions.length && <><strong>Decisioni</strong><ul>{snapshot.decisions.map((row) => <li key={row.id}>{row.date} · {row.title}: {row.decision}</li>)}</ul></>}
    {!!snapshot.dossiers.length && <><strong>Dossier</strong><ul>{snapshot.dossiers.map((row) => <li key={row.id}>{row.title} (V{row.version}){row.conditions.length ? ` · ${row.conditions.map((condition) => `${condition.title}: ${conditionLabels[condition.status]}`).join(", ")}` : ""} <DossierOutcomeView id={row.id} version={row.version} /></li>)}</ul></>}
    {!!snapshot.risks.length && <><strong>Rischi</strong><ul>{snapshot.risks.map((row) => <li key={row.dossierId + row.title}>{row.title} · {row.status} · impatto {row.impact}{row.checkpoint ? ` · verifica ${row.checkpoint}` : ""}</li>)}</ul></>}
    {!!snapshot.triggered.length && <><strong>Condizioni scattate</strong><ul>{snapshot.triggered.map((row, index) => <li key={index}>{row.source} · {row.title}: {row.detail}</li>)}</ul></>}
  </div>;
}

export function DiffView({ diff }: { diff: ReviewDiff | null }) {
  if (!diff) return null;
  if (!diff.previous) return <p><small>Prima revisione: nessun confronto precedente.</small></p>;
  const empty = !diff.goals.added.length && !diff.goals.removed.length && !diff.goals.changed.length && !diff.indicators.length && !diff.newDecisions.length && !diff.newSignals.length && !diff.clearedSignals.length;
  return <div className="strat-snapshot" aria-label="Cambiamenti dalla revisione precedente">
    <p><strong>Dalla revisione del {diff.previous.date}</strong>{empty ? " · nessun cambiamento rilevante" : ""}</p>
    <ul>
      {diff.goals.added.map((title) => <li key={"a" + title}>Nuovo obiettivo · {title}</li>)}
      {diff.goals.removed.map((title) => <li key={"r" + title}>Obiettivo non più presente · {title}</li>)}
      {diff.goals.changed.map((row) => <li key={"c" + row.title}>{row.title} · {row.from} → {row.to}</li>)}
      {diff.indicators.map((row) => <li key={"i" + row.title}>Indicatore {row.title} · {String(row.from ?? "n.d.")} → {String(row.to ?? "n.d.")}</li>)}
      {diff.newDecisions.map((title) => <li key={"d" + title}>Nuova decisione · {title}</li>)}
      {diff.newSignals.map((title) => <li key={"s" + title}>Nuovo segnale · {title}</li>)}
      {diff.clearedSignals.map((title) => <li key={"x" + title}>Segnale risolto · {title}</li>)}
      {diff.economyClosingEur && <li>Liquidità finale · {money(diff.economyClosingEur.from)} → {money(diff.economyClosingEur.to)}</li>}
      {diff.freeMinutes && <li>Tempo residuo · {diff.freeMinutes.from ?? "n.d."} → {diff.freeMinutes.to ?? "n.d."} min</li>}
    </ul>
  </div>;
}

/** The outcome recorded in a dossier version next to what the same dossier says today. The archived one is never rewritten. */
export function DossierOutcomeView({ id, version }: { id: string; version: number }) {
  const [open, setOpen] = useState(false);
  const outcome = useMissionData<DossierOutcome>(open ? `/strategic/dossiers/${id}/outcome?version=${version}` : null);
  const data = outcome.data;
  return <details onToggle={(event) => setOpen(event.currentTarget.open)} style={{ display: "inline" }}><summary style={{ display: "inline" }}>Esito archiviato e attuale</summary>
    {open && outcome.error && <span role="alert">{outcome.error}</span>}
    {open && data && <div>
      <p>Archiviato (V{data.version}, {data.archivedAt.slice(0, 10)}): {data.archived.conditions.map((row) => conditionLabels[row.status]).join(", ") || "nessuna condizione"}</p>
      {data.current ? <p>Oggi (V{data.currentVersion}): {data.current.conditions.map((row) => conditionLabels[row.status]).join(", ") || "nessuna condizione"}{data.changed ? " · è cambiato" : " · invariato"}</p> : <p>{data.unavailable ?? "Esito attuale non disponibile."}</p>}
      <small>Quello archiviato non viene sovrascritto.</small>
    </div>}
  </details>;
}
