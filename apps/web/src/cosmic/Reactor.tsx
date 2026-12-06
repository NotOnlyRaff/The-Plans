import { useEffect, useRef, useState } from "react";
import coreTexture from "../assets/reactor-core.jpg";
import { Icon } from "./Icon";
import { ReactorHud } from "./ReactorHud";
import { PrincipleDialog } from "./ReactorPanels";
import { ReactorPrinciple } from "./ReactorPrinciple";
import { usePrincipleSequence } from "./usePrincipleSequence";
import {plusDay,romeDate,clock} from "../temporal/dates";
import type { CalendarRange, GlobalTaskStats, TaskSummary } from "@the-plan/contracts";
import { useMissionData } from "../missions/missionClient";
import { readingTime } from "./principleClock";

export function Reactor({ active, expanded, onToggle, stats, dataStatus }: { active: boolean; expanded: boolean; onToggle: (expanded: boolean) => void; stats?: GlobalTaskStats; dataStatus: "loading" | "error" | "ready" }) {
  const [reading, setReading] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [mode, setMode] = useState<"principle" | "active" | "completed" | "today">("principle");
  const [visibleMode, setVisibleMode] = useState<"principle" | "active" | "completed" | "today">("principle");
  const nextOperational = useRef<"active" | "completed" | "today">("active");
  const toggleRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasExpanded = useRef(false);
  const { quote, phase, locked, toggleLock, seek } = usePrincipleSequence(
    !active || expanded || mode !== "principle" || reading || hovering || focused || touching,
  );
  const seekRef = useRef(seek);
  useEffect(() => { seekRef.current = seek; }, [seek]);
  const activePreview = useMissionData<TaskSummary[]>(active && !expanded ? "/tasks/preview?state=active" : null);
  const today=romeDate();
  const temporal=useMissionData<CalendarRange>(active&&!expanded?"/calendar?from="+today+"&to="+plusDay(today,1):null);
  const todayItems=[
    ...(temporal.data?.blocks.map(b=>({id:b.id,title:b.taskTitle,start:b.startsAt}))??[]),
    ...(temporal.data?.events.map(e=>({id:e.id,title:e.title,start:e.startsAt}))??[]),
    ...(temporal.data?.occurrences.filter(o=>o.scheduledDate===today&&!temporal.data?.blocks.some(b=>b.occurrenceKey===o.key&&b.taskId===o.taskId)).map(o=>({id:o.taskId+o.key,title:o.taskTitle,start:o.scheduledAt}))??[]),
  ];
  const completedPreview = useMissionData<TaskSummary[]>(active && !expanded ? "/tasks/preview?state=completed" : null);

  useEffect(() => {
    if (mode === visibleMode) return;
    const timer = window.setTimeout(() => setVisibleMode(mode), 950);
    return () => window.clearTimeout(timer);
  }, [mode, visibleMode]);

  useEffect(() => {
    if (!active || expanded || reading || hovering || focused || touching || locked ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) return;
    const timer = window.setTimeout(() => {
      if (mode === "principle") {
        setMode(nextOperational.current);
        nextOperational.current = nextOperational.current === "active" ? "today" : nextOperational.current === "today" ? "completed" : "active";
      } else {
        seekRef.current("next");
        setMode("principle");
      }
    }, mode === "principle" ? readingTime(quote?.text ?? "") + 1800 : 12000);
    return () => window.clearTimeout(timer);
  }, [active, expanded, reading, hovering, focused, touching, locked, mode, quote?.text]);

  useEffect(() => {
    if (!active) {
      dialogRef.current?.close();
      onToggle(false);
    }
  }, [active, onToggle]);

  useEffect(() => {
    if (wasExpanded.current && !expanded && active) toggleRef.current?.focus({ preventScroll: true });
    wasExpanded.current = expanded;
  }, [expanded, active]);

  return (
    <section className="reactor" aria-label="Reattore" onKeyDown={(event) => {
      if (expanded && event.key === "Escape") {
        event.preventDefault();
        onToggle(false);
      }
    }}>
      <div className="reactor-stage" id="reactor-core" data-expanded={expanded}>
        <ReactorHud />
        <div className="reactor-sphere">
          <img className="reactor-sphere__image" width={1024} height={1024} src={coreTexture} alt="" decoding="async" fetchPriority="high" />
          <div className="reactor-sphere__energy" aria-hidden="true">
            <img width={1024} height={1024} src={coreTexture} alt="" decoding="async" />
          </div>
          {!expanded && (
            <button
              ref={toggleRef}
              className="reactor-toggle"
              type="button"
              aria-expanded={false}
              aria-controls="holographic-workspace"
              onClick={() => onToggle(true)}
            >
              <span>Apri reattore <Icon name="expand" size={14} /></span>
            </button>
          )}
          <ReactorPrinciple
            quote={quote}
            phase={phase}
            hidden={expanded || mode !== "principle" || visibleMode !== "principle"}
            locked={locked}
            onRead={() => {
              dialogRef.current?.showModal();
              setReading(true);
            }}
            onToggleLock={toggleLock}
            onSeek={seek}
            onHover={setHovering}
            onFocus={setFocused}
            onTouch={setTouching}
          />
          {!expanded && visibleMode !== "principle" && <div className="reactor-sphere__missions" data-exiting={mode !== visibleMode} role="status" onPointerEnter={() => setHovering(true)} onPointerLeave={() => setHovering(false)} onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
            <p className="reactor-sphere__missions-label">{visibleMode==="today"?"OGGI · PIANIFICAZIONE":visibleMode === "active" ? "MISSIONI ATTIVE" : "MISSIONI COMPLETATE"}</p>
            {visibleMode==="today"?<>
              {temporal.error?<p>Calendario non disponibile</p>:temporal.loading?<p>Caricamento…</p>:<>
                <strong>{todayItems.length}</strong>
                <p>Sessioni e impegni previsti</p>
                <ul>{todayItems.slice(0,2).map(i=><li key={i.id}>{i.start?clock(i.start)+" · ":""}{i.title}</li>)}</ul>
                <a href={"#/calendar?date="+today}>Apri Temporal Command</a>
              </>}
            </>:<>            <strong>{dataStatus === "ready" && stats ? visibleMode === "active" ? stats.totalActive : stats.totalCompleted : "—"}</strong>
            {dataStatus === "error" ? <p>Dati non disponibili</p> : dataStatus === "loading" ? <p>Caricamento…</p> : (visibleMode === "active" ? activePreview : completedPreview).error ? <p>Anteprima non disponibile</p> :
              (visibleMode === "active" ? activePreview : completedPreview).data?.length ? <ul>
                {(visibleMode === "active" ? activePreview : completedPreview).data?.map((task) => <li key={task.id}><a href={`#/task/${task.id}`} onClick={(event) => event.stopPropagation()}>{task.title}</a></li>)}
              </ul> : <p>{visibleMode === "active" ? "Nessuna missione attiva" : "Nessuna missione completata"}</p>}
            </>}
            <button type="button" className="reactor-sphere__pause" aria-pressed={locked} onClick={toggleLock}>{locked ? "Riprendi" : "Pausa"}</button>
          </div>}
        </div>
      </div>
      {quote && <PrincipleDialog principle={quote.principle} dialogRef={dialogRef} onClose={() => setReading(false)} />}
    </section>
  );
}
