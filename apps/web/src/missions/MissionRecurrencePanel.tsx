import { useMemo, useRef, useState } from "react";
import type {
  RecurrenceKind,
  RecurrenceOccurrence,
  RecurrenceRule,
  RecurrenceRuleState,
  TaskDetail,
} from "@the-plan/contracts";
import { ArrowLeft, CalendarClock, Check, History, Repeat, RotateCcw, SkipForward, SlidersHorizontal } from "lucide-react";
import { romeDate } from "../temporal/dates";
import { mutateMission, RequestError, useMissionData } from "./missionClient";
import {
  addCivilDays,
  civilWeekday,
  computeRecurrencePreview,
  describeMoveScope,
  describeRuleNatural,
  formatCivilDate,
  occurrenceOutcomeLabel,
  WEEKDAY_SHORT,
} from "./recurrencePreview";
import "./mission-recurrence.css";

interface MissionRecurrencePanelProps {
  task: TaskDetail;
  /** Seduta da mostrare subito; un nuovo `tick` la ripropone anche a Dossier già aperto. */
  occurrence?: { key: string; tick: number };
  onNotice?: (message: string) => void;
}

type PanelTab = "session" | "history" | "rule";

function buildOccurrencesUrl(taskId: string, rule: RecurrenceRule | null, today: string): string | null {
  if (!rule) return null;
  const from = rule.anchorDate < addCivilDays(today, -60) ? rule.anchorDate : addCivilDays(today, -60);
  const to = rule.endDate && rule.endDate > addCivilDays(today, 90)
    ? addCivilDays(rule.endDate, 14)
    : addCivilDays(today, 90);
  return `/tasks/${taskId}/occurrences?from=${from}&to=${to}&includeMoved=true`;
}

function defaultSelectedKey(occurrences: RecurrenceOccurrence[], today: string): string | null {
  if (!occurrences.length) return null;
  const exactToday = occurrences.find((o) => (o.scheduledDate ?? o.windowStart) === today);
  if (exactToday) return exactToday.key;
  const upcoming = occurrences.find((o) => (o.scheduledDate ?? o.windowEnd ?? "") >= today && o.status !== "skipped");
  if (upcoming) return upcoming.key;
  return occurrences[occurrences.length - 1]!.key;
}

export function MissionRecurrencePanel({ task, occurrence, onNotice }: MissionRecurrencePanelProps) {
  const today = romeDate(new Date());
  const ruleRes = useMissionData<RecurrenceRuleState>(`/tasks/${task.id}/recurrence`);
  const activeRule = ruleRes.data?.rule ?? null;
  const ruleVersion = ruleRes.data?.version ?? null;

  const occUrl = useMemo(
    () => buildOccurrencesUrl(task.id, activeRule, today),
    [task.id, activeRule, today],
  );
  const occRes = useMissionData<{ occurrences: RecurrenceOccurrence[] }>(occUrl);
  const occurrences = useMemo(() => occRes.data?.occurrences ?? [], [occRes.data]);

  const [tab, setTab] = useState<PanelTab>("session");
  const [configuringNew, setConfiguringNew] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(occurrence?.key ?? null);
  const [shownTick, setShownTick] = useState(occurrence?.tick);
  if (occurrence && occurrence.tick !== shownTick) {
    setShownTick(occurrence.tick);
    setSelectedKey(occurrence.key);
    setTab("session");
  }
  const [openedFromHistory, setOpenedFromHistory] = useState(false);
  const historyListRef = useRef<HTMLDivElement>(null);
  const savedHistoryScroll = useRef(0);

  // Move / Reschedule state
  const [movingMode, setMovingMode] = useState<"move" | "reschedule" | null>(null);
  const [moveDate, setMoveDate] = useState("");
  const [moveScope, setMoveScope] = useState<"single" | "following">("single");
  const [outsideWarning, setOutsideWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Rule editor form state (syncs cleanly when activeRule changes without useEffect setState)
  const [kind, setKind] = useState<RecurrenceKind>("weekly");
  const [anchorDate, setAnchorDate] = useState(today);
  const [interval, setIntervalValue] = useState(1);
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [timesPerWeek, setTimesPerWeek] = useState(3);
  const [endDate, setEndDate] = useState("");
  const [time, setTime] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const activeRuleSig = activeRule ? `${ruleVersion ?? ""}:${JSON.stringify(activeRule)}` : "";
  const [syncedRuleSig, setSyncedRuleSig] = useState("");
  if (activeRule && activeRuleSig !== syncedRuleSig) {
    setSyncedRuleSig(activeRuleSig);
    setKind(activeRule.kind);
    setAnchorDate(activeRule.anchorDate);
    setIntervalValue(activeRule.interval || 1);
    setWeekdays(activeRule.weekdays?.length ? [...activeRule.weekdays] : [civilWeekday(activeRule.anchorDate)]);
    setTimesPerWeek(activeRule.timesPerWeek ?? 3);
    setEndDate(activeRule.endDate ?? "");
    setTime(activeRule.time ?? "");
    setEffectiveFrom(today);
  }

  const effectiveSelectedKey = useMemo(() => {
    if (selectedKey && occurrences.some((o) => o.key === selectedKey)) return selectedKey;
    return defaultSelectedKey(occurrences, today);
  }, [selectedKey, occurrences, today]);

  const currentOccurrence = useMemo(
    () => occurrences.find((o) => o.key === effectiveSelectedKey) ?? null,
    [occurrences, effectiveSelectedKey],
  );

  const draftRule = useMemo<Partial<RecurrenceRule>>(() => ({
    kind,
    anchorDate,
    interval,
    ...(kind === "weekly" ? { weekdays } : {}),
    ...(kind === "weekly-target" ? { timesPerWeek } : {}),
    endDate: endDate || null,
    time: time || null,
  }), [kind, anchorDate, interval, weekdays, timesPerWeek, endDate, time]);

  const livePreview = useMemo(() => computeRecurrencePreview(draftRule, 16), [draftRule]);
  const savedPreview = useMemo(() => computeRecurrencePreview(activeRule, 16), [activeRule]);

  function openSessionFromHistory(key: string) {
    savedHistoryScroll.current = historyListRef.current?.scrollTop ?? 0;
    setSelectedKey(key);
    setOpenedFromHistory(true);
    setMovingMode(null);
    setOutsideWarning(null);
    setError("");
    setTab("session");
  }

  function returnToHistory() {
    setOpenedFromHistory(false);
    setTab("history");
    requestAnimationFrame(() => {
      if (historyListRef.current) historyListRef.current.scrollTop = savedHistoryScroll.current;
    });
  }

  function startMove(occ: RecurrenceOccurrence, mode: "move" | "reschedule") {
    setSelectedKey(occ.key);
    setTab("session");
    setMovingMode(mode);
    setMoveScope("single");
    setMoveDate(mode === "reschedule" ? today : (occ.scheduledDate ?? today));
    setOutsideWarning(null);
    setError("");
  }

  async function toggleStep(occ: RecurrenceOccurrence, stepId: string, nextCompleted: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await mutateMission(`/tasks/${task.id}/occurrences/${encodeURIComponent(occ.key)}/steps/${stepId}`, "PATCH", {
        completed: nextCompleted,
        expectedVersion: occ.version,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiornamento passo non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function updateOccurrenceStatus(occ: RecurrenceOccurrence, status: "completed" | "pending" | "skipped") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await mutateMission(`/tasks/${task.id}/occurrences/${encodeURIComponent(occ.key)}`, "PATCH", {
        status,
        expectedVersion: occ.version,
      });
      onNotice?.(status === "completed" ? "Seduta completata." : status === "skipped" ? "Seduta saltata." : "Seduta riaperta.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiornamento seduta non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function submitMove(allowOutsideRange: boolean) {
    if (!currentOccurrence || !moveDate || busy) return;
    setBusy(true);
    setError("");
    setOutsideWarning(null);
    try {
      if (moveScope === "following" && activeRule) {
        const nextWeekdays = activeRule.kind === "weekly"
          ? [...new Set((activeRule.weekdays ?? []).map((wd) => (wd === civilWeekday(currentOccurrence.scheduledDate ?? currentOccurrence.originalDate ?? moveDate) ? civilWeekday(moveDate) : wd)))].sort((a, b) => a - b)
          : activeRule.weekdays;
        await mutateMission(`/tasks/${task.id}/recurrence`, "PUT", {
          rule: { ...activeRule, weekdays: nextWeekdays },
          expectedVersion: ruleVersion,
          effectiveFrom: currentOccurrence.scheduledDate ?? currentOccurrence.originalDate ?? today,
        });
        setMovingMode(null);
        onNotice?.("Serie aggiornata dalla seduta scelta in poi.");
        return;
      }
      await mutateMission(`/tasks/${task.id}/occurrences/${encodeURIComponent(currentOccurrence.key)}`, "PATCH", {
        scheduledDate: moveDate,
        expectedVersion: currentOccurrence.version,
        reschedule: movingMode === "reschedule",
        allowOutsideRange,
      });
      setMovingMode(null);
      onNotice?.(movingMode === "reschedule" ? "Seduta ripianificata." : "Data della seduta aggiornata.");
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 409 && reason.details.code === "OUTSIDE_SERIES") {
        setOutsideWarning(reason.message);
      } else {
        setError(reason instanceof Error ? reason.message : "Spostamento non riuscito.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveRule() {
    if (busy) return;
    if (kind === "weekly" && !weekdays.length) {
      setError("Seleziona almeno un giorno della settimana.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await mutateMission(`/tasks/${task.id}/recurrence`, "PUT", {
        rule: {
          kind,
          anchorDate,
          interval,
          ...(kind === "weekly" ? { weekdays } : {}),
          ...(kind === "weekly-target" ? { timesPerWeek } : {}),
          endDate: endDate || null,
          time: time || null,
        },
        expectedVersion: ruleVersion,
        ...(activeRule ? { effectiveFrom: effectiveFrom || today } : {}),
      });
      setConfiguringNew(false);
      setTab("session");
      onNotice?.(activeRule ? "Regola della serie aggiornata." : "Serie ricorrente attivata.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio regola non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function stopSeries() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await mutateMission(`/tasks/${task.id}/recurrence`, "DELETE");
      setConfiguringNew(false);
      setTab("session");
      onNotice?.("Serie ricorrente interrotta (lo storico completato resta conservato).");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Interruzione serie non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) => prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b));
  }

  if (ruleRes.loading && !ruleRes.data) return null;

  // Single mission state: brief, uncluttered, one click to configure recurrence
  if (!activeRule && !configuringNew) {
    return (
      <section className="mrp mrp--idle" aria-label="Ricorrenza">
        <span className="mrp__idle-copy">Missione singola</span>
        <button
          type="button"
          className="mrp__btn"
          onClick={() => {
            setAnchorDate(task.scheduledOn ?? today);
            setWeekdays([civilWeekday(task.scheduledOn ?? today)]);
            setConfiguringNew(true);
          }}
        >
          <Repeat size={14} /> Rendi ricorrente
        </button>
      </section>
    );
  }

  // Rule Editor (either new series or editing existing series rule)
  const renderRuleEditor = (isExisting: boolean) => (
    <div className="mrp__editor">
      <div className="mrp__grid">
        <label className="mrp__field">
          <span>Frequenza</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as RecurrenceKind)}>
            <option value="weekly">Giorni della settimana</option>
            <option value="daily">Ogni giorno</option>
            <option value="monthly">Ogni mese</option>
            <option value="weekly-target">Volte a settimana</option>
          </select>
        </label>

        {kind === "weekly-target" ? (
          <label className="mrp__field">
            <span>Volte a settimana</span>
            <input type="number" min={1} max={7} value={timesPerWeek} onChange={(e) => setTimesPerWeek(Math.max(1, Math.min(7, Number(e.target.value) || 1)))} />
          </label>
        ) : (
          <label className="mrp__field">
            <span>Ogni</span>
            <input type="number" min={1} max={52} value={interval} onChange={(e) => setIntervalValue(Math.max(1, Number(e.target.value) || 1))} />
          </label>
        )}

        <label className="mrp__field">
          <span>Inizio serie</span>
          <input type="date" value={anchorDate} onChange={(e) => setAnchorDate(e.target.value)} />
        </label>

        <div className="mrp__field">
          <span>Termine della serie</span>
          <div className="mrp__date-row">
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label="Termine della serie" />
            {endDate && (
              <button type="button" className="mrp__btn" onClick={() => setEndDate("")} aria-label="Rimuovi termine della serie">×</button>
            )}
          </div>
        </div>

        <label className="mrp__field">
          <span>Orario (facoltativo)</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </label>

        {isExisting && (
          <label className="mrp__field">
            <span>Valida dal (conserva il passato)</span>
            <input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </label>
        )}
      </div>

      {kind === "weekly" && (
        <div className="mrp__field">
          <span>Giorni selezionati</span>
          <div className="mrp__weekdays" role="group" aria-label="Giorni della settimana">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => (
              <button
                key={day}
                type="button"
                className="mrp__wd"
                aria-pressed={weekdays.includes(day)}
                onClick={() => toggleWeekday(day)}
              >
                {WEEKDAY_SHORT[day]}
              </button>
            ))}
          </div>
        </div>
      )}

      {livePreview && (
        <div className="mrp__preview" aria-live="polite">
          <div>
            <strong>{livePreview.summary}</strong>
            {livePreview.totalCount !== null ? ` · ${livePreview.totalCount} occorrenze` : " · serie aperta"}
            {livePreview.firstDate && livePreview.lastDate
              ? ` (${formatCivilDate(livePreview.firstDate, { year: true })} → ${formatCivilDate(livePreview.lastDate, { year: true })})`
              : livePreview.firstDate
                ? ` · prima seduta ${formatCivilDate(livePreview.firstDate, { year: true })}`
                : ""}
          </div>
          {isExisting && (
            <div>{describeMoveScope(null, effectiveFrom || today, "following")}</div>
          )}
          {livePreview.dates.length > 0 && (
            <div className="mrp__preview-chips">
              {livePreview.dates.slice(0, 12).map((d, idx) => (
                <span key={`${d}-${idx}`} className="mrp__preview-chip">
                  {formatCivilDate(d, { weekday: "short" })}
                </span>
              ))}
              {livePreview.truncated && <span className="mrp__preview-chip">…</span>}
            </div>
          )}
        </div>
      )}

      <div className="mrp__actions">
        <button type="button" className="mrp__btn mrp__btn--primary" disabled={busy} onClick={() => void saveRule()}>
          {busy ? "Salvataggio…" : isExisting ? "Aggiorna regola" : "Attiva serie"}
        </button>
        {!isExisting && (
          <button type="button" className="mrp__btn" disabled={busy} onClick={() => setConfiguringNew(false)}>
            Annulla
          </button>
        )}
        {isExisting && (
          <button type="button" className="mrp__btn mrp__btn--danger" disabled={busy} onClick={() => void stopSeries()}>
            Interrompi serie
          </button>
        )}
      </div>
      {error && <p className="mrp__error" role="alert">{error}</p>}
    </div>
  );

  if (!activeRule && configuringNew) {
    return (
      <section className="mrp" aria-label="Configura serie ricorrente">
        <div className="mrp__header">
          <div>
            <p className="mrp__kicker">Serie ricorrente</p>
            <p className="mrp__summary">Scegli giorni e periodo: ogni seduta avrà il proprio avanzamento indipendente.</p>
          </div>
        </div>
        {renderRuleEditor(false)}
      </section>
    );
  }

  // Active recurring series
  const occSteps = currentOccurrence?.steps ?? [];
  const stepCount = currentOccurrence?.stepCount ?? occSteps.length;
  const completedStepCount = currentOccurrence?.completedStepCount ?? occSteps.filter((s) => s.completed).length;
  const pct = stepCount > 0 ? Math.round((completedStepCount / stepCount) * 100) : (currentOccurrence?.status === "completed" ? 100 : 0);
  const isPastOpen = Boolean(
    currentOccurrence
    && currentOccurrence.status === "pending"
    && (currentOccurrence.sessionState === "missed" || currentOccurrence.sessionState === "partial"),
  );

  return (
    <section className="mrp" aria-label="Serie ricorrente e sedute">
      <div className="mrp__header">
        <div>
          <p className="mrp__kicker">Serie ricorrente</p>
          <p className="mrp__summary">
            {describeRuleNatural(activeRule)}
            {savedPreview?.totalCount != null ? ` · ${savedPreview.totalCount} sedute` : ""}
            {activeRule?.endDate ? ` · termine serie ${formatCivilDate(activeRule.endDate, { year: true })}` : ""}
          </p>
        </div>

        <div className="mrp__tabs" role="tablist" aria-label="Viste della serie">
          <button type="button" role="tab" className="mrp__tab" aria-selected={tab === "session"} onClick={() => setTab("session")}>
            <CalendarClock size={13} /> Seduta
          </button>
          <button type="button" role="tab" className="mrp__tab" aria-selected={tab === "history"} onClick={() => { setOpenedFromHistory(false); setTab("history"); }}>
            <History size={13} /> Storico ({occurrences.length})
          </button>
          <button type="button" role="tab" className="mrp__tab" aria-selected={tab === "rule"} onClick={() => setTab("rule")}>
            <SlidersHorizontal size={13} /> Regola
          </button>
        </div>
      </div>

      {tab === "session" && (
        <>
          {openedFromHistory && (
            <div>
              <button type="button" className="mrp__btn" onClick={returnToHistory}>
                <ArrowLeft size={14} /> Torna allo storico
              </button>
            </div>
          )}

          {occurrences.length > 1 && (
            <div className="mrp__strip" aria-label="Seleziona seduta">
              {occurrences.slice(0, 14).map((occ) => {
                const labelDate = occ.scheduledDate ?? occ.windowStart;
                const isSelected = occ.key === currentOccurrence?.key;
                const isToday = labelDate === today;
                return (
                  <button
                    key={occ.key}
                    type="button"
                    className="mrp__day-pill"
                    data-state={occ.sessionState ?? occ.status}
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedKey(occ.key);
                      setMovingMode(null);
                      setOutsideWarning(null);
                      setError("");
                    }}
                  >
                    <span>{isToday ? "Oggi · " : ""}{formatCivilDate(labelDate, { weekday: "short" })}</span>
                    {occ.status === "completed" && <Check size={12} />}
                  </button>
                );
              })}
            </div>
          )}

          {currentOccurrence ? (
            <div className="mrp__session" data-occurrence-key={currentOccurrence.key}>
              <div className="mrp__session-head">
                <div>
                  <h4 className="mrp__session-date">
                    {(currentOccurrence.scheduledDate ?? currentOccurrence.windowStart) === today ? "Oggi · " : ""}
                    {formatCivilDate(currentOccurrence.scheduledDate ?? currentOccurrence.windowStart, { weekday: "long", longMonth: true, year: true })}
                  </h4>
                  <p className="mrp__session-meta">
                    Data della seduta{currentOccurrence.scheduledTime ? ` · ore ${currentOccurrence.scheduledTime}` : ""}
                    {currentOccurrence.isRescheduled && currentOccurrence.originalDate
                      ? ` · Ripianificata dal ${formatCivilDate(currentOccurrence.originalDate, { weekday: "short", year: true })}`
                      : ""}
                    {currentOccurrence.completedAt
                      ? ` · Completata il ${formatCivilDate(romeDate(new Date(currentOccurrence.completedAt)), { year: true })}`
                      : ""}
                  </p>
                </div>
                <span className="mrp__badge" data-state={currentOccurrence.sessionState ?? currentOccurrence.status}>
                  {occurrenceOutcomeLabel(currentOccurrence)}
                </span>
              </div>

              {stepCount > 0 && (
                <>
                  <div className="mrp__progress" aria-label={`Avanzamento seduta ${completedStepCount} su ${stepCount}`}>
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <ul className="mrp__steps" aria-label="Passi di questa seduta">
                    {occSteps.map((step) => (
                      <li key={step.id} className={`mrp__step${step.completed ? " is-done" : ""}`}>
                        <button
                          type="button"
                          className={`mrp__step-check${step.completed ? " is-done" : ""}`}
                          disabled={busy || currentOccurrence.status === "skipped"}
                          aria-pressed={step.completed}
                          aria-label={step.completed ? `Riapri passo ${step.title} per questa seduta` : `Completa passo ${step.title} per questa seduta`}
                          onClick={() => void toggleStep(currentOccurrence, step.id, !step.completed)}
                        >
                          {step.completed && <Check size={13} strokeWidth={2.4} />}
                        </button>
                        <span>{step.title}</span>
                      </li>
                    ))}
                  </ul>
                  {completedStepCount === stepCount && currentOccurrence.status === "pending" && (
                    <p className="mrp__ready-note">
                      Tutti i passi della seduta sono completi (100%): conferma con «Completa seduta» quando hai finito.
                    </p>
                  )}
                </>
              )}

              <div className="mrp__actions">
                {currentOccurrence.status !== "completed" ? (
                  <button
                    type="button"
                    className="mrp__btn mrp__btn--primary"
                    disabled={busy}
                    onClick={() => void updateOccurrenceStatus(currentOccurrence, "completed")}
                  >
                    <Check size={14} /> Completa seduta
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mrp__btn"
                    disabled={busy}
                    onClick={() => void updateOccurrenceStatus(currentOccurrence, "pending")}
                  >
                    <RotateCcw size={14} /> Riapri seduta
                  </button>
                )}

                {isPastOpen ? (
                  <button
                    type="button"
                    className="mrp__btn mrp__btn--primary"
                    disabled={busy}
                    onClick={() => startMove(currentOccurrence, "reschedule")}
                  >
                    <CalendarClock size={14} /> Ripianifica
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mrp__btn"
                    disabled={busy}
                    onClick={() => startMove(currentOccurrence, "move")}
                  >
                    <CalendarClock size={14} /> Sposta data
                  </button>
                )}

                {currentOccurrence.status === "pending" && (
                  <button
                    type="button"
                    className="mrp__btn"
                    disabled={busy}
                    onClick={() => void updateOccurrenceStatus(currentOccurrence, "skipped")}
                  >
                    <SkipForward size={14} /> Salta
                  </button>
                )}
              </div>

              {movingMode && (
                <div className="mrp__move-box" role="region" aria-label="Sposta o ripianifica seduta">
                  <div className="mrp__grid">
                    <label className="mrp__field">
                      <span>{movingMode === "reschedule" ? "Nuova data di recupero" : "Nuova data della seduta"}</span>
                      <input type="date" value={moveDate} onChange={(e) => { setMoveDate(e.target.value); setOutsideWarning(null); }} />
                    </label>
                  </div>

                  {movingMode === "move" && (
                    <div className="mrp__scope" role="radiogroup" aria-label="Portata della modifica">
                      <label>
                        <input
                          type="radio"
                          name={`scope-${task.id}`}
                          checked={moveScope === "single"}
                          onChange={() => setMoveScope("single")}
                        />
                        Solo questa seduta
                      </label>
                      <label>
                        <input
                          type="radio"
                          name={`scope-${task.id}`}
                          checked={moveScope === "following"}
                          onChange={() => setMoveScope("following")}
                        />
                        Questa e le successive (conserva il passato)
                      </label>
                    </div>
                  )}

                  {moveDate && (
                    <div className="mrp__preview">
                      {movingMode === "reschedule"
                        ? `Ripianifichi la seduta di ${formatCivilDate(currentOccurrence.originalDate ?? currentOccurrence.scheduledDate, { weekday: "long", longMonth: true })} a ${formatCivilDate(moveDate, { weekday: "long", longMonth: true, year: true })}. Lo storico conserverà giorno originario, recupero ed esito.`
                        : describeMoveScope(currentOccurrence.scheduledDate ?? currentOccurrence.originalDate, moveDate, moveScope)}
                    </div>
                  )}

                  {outsideWarning && (
                    <div className="mrp__warning" role="alert">
                      <span>{outsideWarning}</span>
                      <div className="mrp__actions">
                        <button type="button" className="mrp__btn mrp__btn--primary" disabled={busy} onClick={() => void submitMove(true)}>
                          Conferma spostamento fuori periodo
                        </button>
                        <button type="button" className="mrp__btn" onClick={() => setOutsideWarning(null)}>
                          Scegli un&apos;altra data
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mrp__actions">
                    <button
                      type="button"
                      className="mrp__btn mrp__btn--primary"
                      disabled={busy || !moveDate}
                      onClick={() => void submitMove(movingMode === "reschedule")}
                    >
                      {busy ? "Applicazione…" : movingMode === "reschedule" ? "Conferma ripianificazione" : "Applica data"}
                    </button>
                    <button type="button" className="mrp__btn" disabled={busy} onClick={() => { setMovingMode(null); setOutsideWarning(null); }}>
                      Annulla
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="mrp__error" role="alert">{error}</p>}
            </div>
          ) : (
            <p className="mrp__summary">Nessuna seduta generata nell&apos;intervallo attuale.</p>
          )}
        </>
      )}

      {tab === "history" && (
        <div className="mrp__history" ref={historyListRef} aria-label="Storico della serie">
          {occurrences.map((occ) => {
            const labelDate = occ.scheduledDate ?? occ.windowStart;
            const pastOpen = occ.status === "pending" && (occ.sessionState === "missed" || occ.sessionState === "partial");
            return (
              <div key={occ.key} className="mrp__history-row" data-history-key={occ.key}>
                <button
                  type="button"
                  className="mrp__history-main"
                  onClick={() => openSessionFromHistory(occ.key)}
                >
                  <span className="mrp__history-date">
                    {formatCivilDate(labelDate, { weekday: "short", year: true })}
                  </span>
                  <span className="mrp__history-sub">
                    {occ.isRescheduled && occ.originalDate
                      ? `Originaria: ${formatCivilDate(occ.originalDate, { weekday: "short" })} → Recupero: ${formatCivilDate(occ.scheduledDate, { weekday: "short" })}`
                      : occ.completedAt
                        ? `Completata il ${formatCivilDate(romeDate(new Date(occ.completedAt)))}`
                        : "Apri i passi di questa seduta"}
                  </span>
                </button>
                <div className="mrp__history-right">
                  <span className="mrp__badge" data-state={occ.sessionState ?? occ.status}>
                    {occurrenceOutcomeLabel(occ)}
                  </span>
                  {pastOpen && (
                    <button
                      type="button"
                      className="mrp__btn"
                      onClick={() => startMove(occ, "reschedule")}
                    >
                      Ripianifica
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {!occurrences.length && <p className="mrp__summary">Nessuna seduta nello storico.</p>}
        </div>
      )}

      {tab === "rule" && renderRuleEditor(true)}
    </section>
  );
}
