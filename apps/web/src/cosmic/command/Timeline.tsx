import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import type { CalendarRange, TaskSummary } from "@the-plan/contracts";
import { useMissionData } from "../../missions/missionClient";
import { worldMeta, shortDay } from "../../missions/focusLabels";
import { TemporalEditor, type CalendarItem, type CalendarSelection } from "../../temporal/TemporalEditor";
import { clock, plusDay, romeDate } from "../../temporal/dates";
import { dayLoads, duration, ledger, loadSummary, timelineEntries, weekDays, type Outcome, type TimelineEntry } from "../../temporal/timelineModel";
import "../../temporal/calendar.css";
import "./timeline.css";

type OpenMission = (taskId: string, occurrenceKey?: string) => void;

/**
 * Sprint 09.3 · Timeline del Reattore. Tre date distinte: inizio dei sette giorni, giorno selezionato, oggi reale.
 * La settimana parte da oggi (non dal lunedì); il Calendario completo resta sulla settimana civile.
 */
interface View { start: string; selected: string; deliberate: boolean; enteredOn: string; scroll: number }
const storageKey = "the-plan.timeline.v1";

function initialView(today: string): View {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as View | null;
    // Una consultazione voluta di un altro periodo sopravvive; altrimenti si rientra sulla data di oggi.
    if (saved && saved.deliberate) return saved;
    if (saved && saved.enteredOn === today) return saved;
  } catch { /* stato non leggibile: si riparte da oggi */ }
  return { start: today, selected: today, deliberate: false, enteredOn: today, scroll: 0 };
}

const weekday = new Intl.DateTimeFormat("it-IT", { weekday: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const noon = (date: string) => new Date(date + "T12:00:00Z");
const daysBetween = (a: string, b: string) => Math.round((noon(b).getTime() - noon(a).getTime()) / 86_400_000);

const outcomeText: Record<Outcome, string> = { done: "Completata", partial: "Parziale", skipped: "Saltata", missed: "Non svolta", open: "In programma oggi", planned: "Prevista" };
const outcomeMark: Record<Outcome, string> = { done: "✓", partial: "◐", skipped: "⊘", missed: "○", open: "•", planned: "·" };
/** «1h30», «50′»: per le colonne strette del telefono. */
const compact = (m: number) => m < 60 ? m + "′" : Math.floor(m / 60) + "h" + (m % 60 ? String(m % 60).padStart(2, "0") : "");
const kindText = { block: "Sessione di lavoro", event: "Impegno", session: "Seduta", deadline: "Scadenza" } as const;

function itemFor(entry: TimelineEntry, data: CalendarRange | undefined): CalendarItem {
  const block = data?.blocks.find((b) => b.id === entry.recordKey);
  const event = data?.events.find((e) => e.id === entry.recordKey);
  const kind = block ? "block" : event ? "event" : entry.kind === "deadline" ? "deadline" : "occurrence";
  return {
    key: entry.recordKey, title: entry.title, kind, date: entry.date, start: entry.start, end: entry.end, taskId: entry.taskId, areaId: entry.areaId,
    version: entry.version, status: entry.status ?? undefined, record: block ?? event, occurrenceKey: entry.occurrenceKey ?? undefined,
  };
}

function timeLabel(entry: TimelineEntry, date: string) {
  if (entry.kind === "deadline") return entry.start ? "Entro le " + clock(entry.start) : "In giornata";
  if (!entry.start) return entry.allDay ? "Tutto il giorno" : "In giornata";
  const startsBefore = romeDate(new Date(entry.start)) < date;
  const endsAfter = entry.end ? romeDate(new Date(Date.parse(entry.end) - 1)) > date : false;
  const from = startsBefore ? "00:00" : clock(entry.start);
  const to = entry.end ? (endsAfter ? "24:00" : clock(entry.end)) : "";
  return to ? from + " – " + to : from;
}

export default function Timeline({ onOpenMission }: { onOpenMission: OpenMission }) {
  const [today, setToday] = useState(() => romeDate());
  const [view, setView] = useState(() => initialView(romeDate()));
  const [selection, select] = useState<CalendarSelection>();
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [query, search] = useState("");
  const [ledgerDay, setLedgerDay] = useState<string | null>(null);
  const agendaRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let scroll = view.scroll;
    try { scroll = (JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as View | null)?.scroll ?? scroll; } catch { /* stato illeggibile */ }
    sessionStorage.setItem(storageKey, JSON.stringify({ ...view, scroll }));
  }, [view]);
  // Mezzanotte: chi non sta consultando un altro periodo passa al nuovo giorno.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = romeDate();
      if (now === today) return;
      setToday(now);
      setView((v) => v.deliberate ? v : { start: now, selected: now, deliberate: false, enteredOn: now, scroll: 0 });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [today]);

  const days = useMemo(() => weekDays(view.start), [view.start]);
  const ledgerFrom = plusDay(today, -6);
  // Una lettura sola quando settimana e consuntivo sono vicini; altrimenti due letture per intervallo, mai una per missione.
  const unionFrom = view.start < ledgerFrom ? view.start : ledgerFrom;
  const unionTo = plusDay(view.start, 7) > plusDay(today, 1) ? plusDay(view.start, 7) : plusDay(today, 1);
  const together = daysBetween(unionFrom, unionTo) <= 21;
  const weekPath = together ? `/calendar?from=${unionFrom}&to=${unionTo}&sessions=1` : `/calendar?from=${view.start}&to=${plusDay(view.start, 7)}&sessions=1`;
  const week = useMissionData<CalendarRange>(weekPath);
  const past = useMissionData<CalendarRange>(together ? null : `/calendar?from=${ledgerFrom}&to=${plusDay(today, 1)}&sessions=1`);
  const backlog = useMissionData<TaskSummary[]>("/tasks?active=true&order=importanza&planning=unscheduled&limit=51&offset=0");

  const entries = useMemo(() => timelineEntries(week.data, today), [week.data, today]);
  const loads = useMemo(() => dayLoads(entries, days), [entries, days]);
  const pastData = together ? week.data : past.data;
  const pastEntries = useMemo(() => together ? entries : timelineEntries(past.data, today), [together, entries, past.data, today]);
  const record = useMemo(() => pastData ? ledger(pastEntries, ledgerFrom, today, today) : null, [pastData, pastEntries, ledgerFrom, today]);
  const selectedLoad = loads.find((l) => l.date === view.selected);
  const scale = Math.max(8 * 60, ...loads.map((l) => l.occupiedMinutes + l.estimatedMinutes));

  // Ritorno da Dossier o editor: stessa posizione di lettura nell'agenda.
  // Il punto di lettura è lo scorrimento della finestra del modulo che contiene la Timeline.
  const loaded = Boolean(week.data);
  const restoredScroll = useRef(view.scroll);
  useEffect(() => {
    let scroller: HTMLElement | null = agendaRef.current?.parentElement ?? null;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!loaded || !scroller) return;
    const target = scroller;
    target.scrollTop = restoredScroll.current;
    const save = () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as View | null;
        if (saved) sessionStorage.setItem(storageKey, JSON.stringify({ ...saved, scroll: target.scrollTop }));
      } catch { /* niente da conservare */ }
    };
    target.addEventListener("scroll", save, { passive: true });
    return () => target.removeEventListener("scroll", save);
  }, [loaded]);

  function move(days: number) { setView((v) => ({ ...v, start: plusDay(v.start, days), selected: plusDay(v.selected, days), deliberate: true })); }
  function goToday() { setView({ start: today, selected: today, deliberate: false, enteredOn: today, scroll: 0 }); }
  function choose(date: string) {
    setView((v) => {
      const inside = date >= v.start && date < plusDay(v.start, 7);
      const start = inside ? v.start : date < v.start ? plusDay(v.start, -7) : plusDay(v.start, 7);
      return { ...v, start, selected: date, deliberate: v.deliberate || start !== today || date !== today, scroll: 0 };
    });
  }
  function onSwipeStart(e: ReactPointerEvent) { if (e.pointerType !== "mouse") swipe.current = { x: e.clientX, y: e.clientY }; }
  function onSwipeEnd(e: ReactPointerEvent) {
    const start = swipe.current; swipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) choose(plusDay(view.selected, dx < 0 ? 1 : -1));
  }
  function plan(task: TaskSummary) {
    setBacklogOpen(false);
    select({ date: view.selected, hour: 9, item: { key: "", title: task.title, kind: "block", date: view.selected, version: 0, taskId: task.id } });
  }
  function open(entry: TimelineEntry) {
    if (entry.taskId && entry.kind !== "event") onOpenMission(entry.taskId, entry.occurrenceKey ?? undefined);
    else select({ date: entry.date, item: itemFor(entry, week.data) });
  }

  const sections = selectedLoad ? [
    { id: "timed", title: "In agenda", rows: selectedLoad.entries.filter((e) => e.kind !== "deadline" && e.start && e.end).sort((a, b) => a.start!.localeCompare(b.start!)) },
    { id: "day", title: "Nel corso della giornata", rows: selectedLoad.entries.filter((e) => e.kind !== "deadline" && !(e.start && e.end)) },
    { id: "due", title: "Scadenze", rows: selectedLoad.entries.filter((e) => e.kind === "deadline").sort((a, b) => (a.start ?? "~").localeCompare(b.start ?? "~")) },
  ].filter((s) => s.rows.length) : [];
  // I passi senza data restano nel loro ramo: qui solo principali e passi con una scadenza propria.
  const backlogItems = backlog.data?.filter((t) => !t.parentId || t.dueOn || t.dueAt);
  const backlogResults = backlogItems?.filter((t) => t.title.toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it")));
  const ledgerDetail = record && ledgerDay ? record.days.find((d) => d.date === ledgerDay) : null;

  return <section className="cc-time" aria-label="Timeline">
    <header className="cc-time__head">
      <div className="cc-time__range">
        <button type="button" aria-label="Sette giorni precedenti" onClick={() => move(-7)}><ChevronLeft size={17} /></button>
        <strong aria-live="polite">{shortDay(days[0]!, today)} – {shortDay(days[6]!, today)}{days[0]!.slice(0, 4) !== days[6]!.slice(0, 4) ? " " + days[6]!.slice(0, 4) : ""}</strong>
        <button type="button" aria-label="Sette giorni successivi" onClick={() => move(7)}><ChevronRight size={17} /></button>
      </div>
      <button type="button" className="cc-time__today" aria-pressed={view.start === today && view.selected === today} onClick={goToday}>Oggi</button>
      <button type="button" className="cc-time__add" aria-label={"Nuovo impegno il " + longDay.format(noon(view.selected))} onClick={() => select({ date: view.selected })}><Plus size={18} /></button>
      <a className="cc-time__calendar" href={"#/calendar?date=" + view.selected + "&view=week"}>Calendario <ArrowUpRight size={14} /></a>
    </header>

    <div className="cc-time__strip" role="group" aria-label={"Carico dei sette giorni dal " + longDay.format(noon(days[0]!))} data-state={week.error && !week.data ? "error" : !week.data ? "loading" : "ready"}>
      {days.map((date, i) => {
        const load = loads[i]!;
        const occupied = load.occupiedMinutes / scale, estimated = load.estimatedMinutes / scale;
        const summary = week.data ? loadSummary(load) + (load.deadlines ? ` · ${load.deadlines} ${load.deadlines === 1 ? "scadenza" : "scadenze"}` : "") : "carico non ancora letto";
        return <button key={date} type="button" className="cc-time__day" data-day={date} data-today={date === today || undefined} aria-pressed={date === view.selected}
          aria-label={`${longDay.format(noon(date))}${date === today ? ", oggi" : ""}: ${summary}`} onClick={() => choose(date)}>
          <span className="cc-time__dow">{date === today ? "Oggi" : weekday.format(noon(date)).replace(".", "")}</span>
          <span className="cc-time__num">{Number(date.slice(8))}{date.slice(8) === "01" || i === 0 ? <small> {shortDay(date).split(" ")[1]}</small> : null}</span>
          <span className="cc-time__bar" aria-hidden="true" style={{ "--r-occ": occupied, "--r-est": estimated } as CSSProperties}>
            <i className="cc-time__bar-est" /><i className="cc-time__bar-occ" />
          </span>
          <span className="cc-time__marks" aria-hidden="true">
            {week.data ? <><span className="cc-time__full">{load.occupiedMinutes ? duration(load.occupiedMinutes) : load.estimatedMinutes ? "~" + duration(load.estimatedMinutes) : "—"}</span>
              <span className="cc-time__short">{load.occupiedMinutes ? compact(load.occupiedMinutes) : load.estimatedMinutes ? "~" + compact(load.estimatedMinutes) : "—"}</span>
              {load.unestimated ? <em>+{load.unestimated}</em> : null}{load.overlapMinutes ? <b title="Sovrapposizione">⧉</b> : null}{load.deadlines ? <u title="Scadenza">◆</u> : null}</> : " "}
          </span>
        </button>;
      })}
    </div>
    <p className="cc-time__legend"><span className="occ">■ in agenda</span><span className="est">▨ stimato</span><span>+n senza stima</span><span>◆ scadenza</span><span>⧉ sovrapposto</span></p>

    <div className="cc-time__agenda" ref={agendaRef}
      onPointerDown={onSwipeStart} onPointerUp={onSwipeEnd} onPointerCancel={() => { swipe.current = null; }}>
      <div className="cc-time__dayhead">
        <h3>{longDay.format(noon(view.selected))}{view.selected === today ? " · oggi" : ""}</h3>
        {selectedLoad && week.data && <p>{loadSummary(selectedLoad)}{selectedLoad.overlapMinutes ? ` · ${duration(selectedLoad.overlapMinutes)} sovrapposti` : ""}</p>}
      </div>
      {week.error && !week.data ? <div role="alert" className="cc-time__error">Timeline non aggiornata: {week.error} <button type="button" onClick={() => window.dispatchEvent(new Event("the-plan:service-recovered"))}>Riprova</button></div>
        : !week.data ? <p role="status">Lettura della settimana…</p>
        : !sections.length ? <div className="cc-time__free"><p>Giornata libera.</p><button type="button" onClick={() => setBacklogOpen(true)}>Scegli da pianificare</button></div>
        : sections.map((s) => <section key={s.id} className="cc-time__section" data-section={s.id}>
          <h4>{s.title}</h4>
          {s.rows.map((entry) => {
            const world = entry.areaId ? worldMeta[entry.areaId] : null;
            const linked = entry.linked.work ?? entry.linked.deadline;
            const partner = linked ? selectedLoad!.entries.find((e) => e.key === linked) : null;
            return <div key={entry.key} className="cc-time__row" data-kind={entry.kind} data-outcome={entry.outcome ?? undefined} data-overlap={entry.overlaps || undefined} data-task={entry.taskId ?? undefined}>
              <span className="cc-time__when">{timeLabel(entry, view.selected)}</span>
              <button type="button" className="cc-time__what" onClick={() => open(entry)}
                aria-label={`${kindText[entry.kind]}: ${entry.title}${entry.progress ? `, ${entry.progress.done} di ${entry.progress.total} passi` : ""}${entry.outcome ? ", " + outcomeText[entry.outcome] : ""}. Apri ${entry.kind === "session" ? "la seduta del " + shortDay(entry.date) : entry.taskId && entry.kind !== "event" ? "il Dossier" : "il dettaglio"}`}>
                <strong>{entry.title}</strong>
                <small>
                  <span>{kindText[entry.kind]}{entry.occupancy === "INFO" ? " · informativo" : entry.occupancy === "REST" ? " · riposo" : ""}</span>
                  {world && <span className="cc-time__world" style={{ "--world": world.accent } as CSSProperties}>{world.title}</span>}
                  {entry.measure === "estimated" && <span>Stima {duration(entry.minutes)}</span>}
                  {entry.measure === "unestimated" && <span>Senza stima</span>}
                  {entry.progress && <span className="cc-time__progress">{entry.progress.done}/{entry.progress.total}</span>}
                  {entry.outcome && entry.outcome !== "planned" && <span className="cc-time__outcome">{outcomeMark[entry.outcome]} {outcomeText[entry.outcome]}</span>}
                  {entry.originalDate && <span className="cc-time__moved">Ripianificata dal {shortDay(entry.originalDate, today)}</span>}
                  {entry.overlaps && <span className="cc-time__overlap">⧉ Sovrapposto</span>}
                  {partner && <span className="cc-time__link">{partner.kind === "deadline" ? "Scade " + (partner.start ? "alle " + clock(partner.start) : "oggi") : "Lavoro " + timeLabel(partner, view.selected)}</span>}
                </small>
              </button>
              {entry.kind !== "deadline" && <button type="button" className="cc-time__edit" aria-label={"Modifica orario di " + entry.title} onClick={() => select({ date: entry.date, item: itemFor(entry, week.data) })}>Orario</button>}
            </div>;
          })}
        </section>)}
    </div>

    <section className="cc-time__ledger" aria-label="Previsto e completato">
      <header>
        <h3>Previsto e completato</h3>
        <span>{shortDay(ledgerFrom, today)} – {shortDay(today, today)} · attività e sedute</span>
      </header>
      {!record ? (past.error || week.error ? <p role="alert">Consuntivo non disponibile.</p> : <p role="status">Lettura del consuntivo…</p>)
        : record.ratio === null ? <p>Nessuna attività o seduta prevista in questi giorni.</p>
        : <>
          <p className="cc-time__score"><strong>{record.done} di {record.planned}</strong> completate
            {record.partial ? ` · ${record.partial} ${record.partial === 1 ? "parziale" : "parziali"}` : ""}{record.skipped ? ` · ${record.skipped} ${record.skipped === 1 ? "saltata" : "saltate"}` : ""}
            {record.missed ? ` · ${record.missed} non ${record.missed === 1 ? "svolta" : "svolte"}` : ""}{record.open ? ` · ${record.open} ancora oggi` : ""}</p>
          <div className="cc-time__ledger-days" role="group" aria-label="Esito per giorno">
            {record.days.map((d) => <button key={d.date} type="button" aria-pressed={ledgerDay === d.date} data-day-ledger={d.date}
              aria-label={`${longDay.format(noon(d.date))}: ${d.planned ? `${d.done} di ${d.planned} completate` : "niente di confrontabile"}`} onClick={() => setLedgerDay(ledgerDay === d.date ? null : d.date)}>
              <span>{d.date === today ? "Oggi" : weekday.format(noon(d.date)).replace(".", "")}</span>
              <span className="cc-time__marks-row" aria-hidden="true">{d.entries.length ? d.entries.map((e) => <i key={e.key} data-outcome={e.outcome!}>{outcomeMark[e.outcome!]}</i>) : <i>—</i>}</span>
            </button>)}
          </div>
          <p className="cc-time__legend"><span>✓ completata</span><span>◐ parziale</span><span>⊘ saltata</span><span>○ non svolta</span><span>• oggi</span></p>
          {ledgerDetail && <ul className="cc-time__ledger-list" aria-label={"Dettaglio del " + longDay.format(noon(ledgerDetail.date))}>
            {ledgerDetail.entries.map((e) => <li key={e.key}><button type="button" onClick={() => open(e)}>
              <span data-outcome={e.outcome!}>{outcomeMark[e.outcome!]} {outcomeText[e.outcome!]}</span> {e.title}
              {e.progress && <small> · {e.progress.done}/{e.progress.total}</small>}{e.originalDate && <small> · dal {shortDay(e.originalDate, today)}</small>}
            </button></li>)}
            {!ledgerDetail.entries.length && <li>Niente di confrontabile in questo giorno.</li>}
          </ul>}
        </>}
    </section>

    <div className="cc-time__backlog" data-open={backlogOpen || undefined}>
      <button type="button" className="cc-time__backlog-toggle" aria-expanded={backlogOpen} onClick={() => setBacklogOpen(!backlogOpen)}>
        Da pianificare <span>{backlogItems ? (backlog.data!.length > 50 ? "50+" : backlogItems.length) : backlog.error ? "!" : "…"}</span>
        {backlogOpen && <X size={15} aria-hidden="true" />}
      </button>
      {backlogOpen && <div className="cc-time__backlog-panel">
        <label className="cc-time__search"><Search size={14} aria-hidden="true" /><input type="search" aria-label="Cerca da pianificare" placeholder="Cerca missione" value={query} onChange={(e) => search(e.target.value)} /></label>
        {backlog.error ? <p role="alert">{backlog.error}</p> : !backlogResults ? <p role="status">Caricamento…</p> : !backlogResults.length && <p>{query ? "Nessun risultato" : "Nessuna missione da pianificare"}</p>}
        {backlogResults?.slice(0, 50).map((t) => <div key={t.id} className="cc-time__task" data-task={t.id}>
          <button type="button" onClick={() => onOpenMission(t.id)}><strong>{t.title}</strong>
            <small>{t.dueOn ? "Scade " + longDay.format(noon(t.dueOn)) : t.dueAt ? "Scade " + longDay.format(noon(romeDate(new Date(t.dueAt)))) + " alle " + clock(t.dueAt) : "Senza data"}{t.estimatedMinutes ? " · " + duration(t.estimatedMinutes) : ""}</small>
          </button>
          <button type="button" onClick={() => plan(t)}>Pianifica {weekday.format(noon(view.selected)).replace(".", "")} {Number(view.selected.slice(8))}</button>
        </div>)}
      </div>}
    </div>

    {selection && <TemporalEditor selection={selection} onClose={() => select(undefined)} onOpenMission={onOpenMission} />}
  </section>;
}
