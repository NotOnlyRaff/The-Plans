import { useEffect, useRef, useState } from "react";
import coreTexture from "../assets/reactor-core.jpg";
import { Pause, Play, SkipForward, BookOpen, Pin, PinOff } from "lucide-react";
import { ReactorHud } from "./ReactorHud";
import { PrincipleDialog } from "./ReactorPanels";
import { dayCommitments } from "./preview";
import { FocusCard, FocusReadout } from "./FocusReadout";
import { useCompactHome } from "./useCompactHome";
import type { FocusLoad } from "./CommandCenter";
import "./core.css";
import { usePrincipleSequence } from "./usePrincipleSequence";
import {plusDay} from "../temporal/dates";
import type { CalendarRange } from "@the-plan/contracts";
import { useMissionData } from "../missions/missionClient";
import { readingTime } from "./principleClock";

export function Reactor({ active, expanded, onToggle, today, focus }: { active: boolean; expanded: boolean; onToggle: (expanded: boolean) => void; today: string; focus: FocusLoad }) {
  const [reading, setReading] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [mode, setMode] = useState<"today" | "active" | "principle">("today");
  const compact = useCompactHome();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wasExpanded = useRef(false);
  const visible = active && !expanded && !hidden;
  // The operational carousel controls dwell. Leave quote selection, history and pinning to the canonical sequence.
  const { quote, locked, toggleLock, seek, reducedMotion } = usePrincipleSequence(true);
  const calendar = useMissionData<CalendarRange>(visible ? "/calendar?from="+today+"&to="+plusDay(today,1) : null);
  const [now, setNow] = useState(() => Date.now());
  const commitments = dayCommitments(calendar.data, now);
  const todayEmpty = Boolean(focus.data && !focus.data.counts.mainToday && calendar.data && !commitments.length);
  const view = mode === "today" && todayEmpty ? "active" : mode;
  const [manualPlay, setManualPlay] = useState(false);
  const frozen = paused || (locked && view === "principle") || (reducedMotion && !manualPlay);
  const [cycle, setCycle] = useState(0);
  const length = Math.max(7000, readingTime(quote?.text ?? "") - 2000);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (!visible) return;
    // Refresh as soon as the Reactor becomes visible again, then every 30 s.
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 30000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [visible]);
  useEffect(() => {
    if (!visible || frozen || reading || focus.loading) return;
    const timer = window.setTimeout(() => {
      if (view === "principle") { setCycle(n => n + 1); setMode("today"); }
      else setMode(view === "today" ? "active" : "principle");
    }, view === "principle" ? length : view === "active" && todayEmpty ? 28000 : 14000);
    return () => window.clearTimeout(timer);
  }, [visible, frozen, reading, focus.loading, view, length, todayEmpty]);
  const lastCycle = useRef(0);
  useEffect(() => {
    if (lastCycle.current !== cycle) { lastCycle.current = cycle; seek("next"); }
  }, [cycle, seek]);
  function next() {
    if (view === "principle") setCycle(n => n + 1);
    setMode(view === "today" ? "active" : view === "active" ? "principle" : "today");
  }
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

  return (<>
    <section data-running={visible && !frozen} className="reactor" aria-label="Reattore">
      <div className="reactor-stage" id="reactor-core" data-expanded={expanded}>
        <ReactorHud />
        <div className="reactor-sphere">
          <img className="reactor-sphere__image" width={1024} height={1024} src={coreTexture} alt="" decoding="async" fetchPriority="high" />
          <div className="reactor-sphere__energy" aria-hidden="true">
            <img width={1024} height={1024} src={coreTexture} alt="" decoding="async" />
          </div>
          {!expanded && <>
            <button type="button" className="reactor-toggle" ref={toggleRef} aria-label="Apri reattore" aria-controls="holographic-workspace" aria-expanded={false} onClick={() => onToggle(true)} />
            <div className="core-readout" key={view}>
              {view === "principle" ? <q data-long={(quote?.text.length ?? 0) > 105}>{quote?.text}</q>
                : <FocusReadout view={view} focus={focus} commitments={commitments} calendarError={Boolean(calendar.error)} compact={compact} todayEmpty={todayEmpty} />}
            </div>
            <div className="core-controls">
              <button type="button" aria-label={frozen ? "Riprendi rotazione" : "Pausa rotazione"} onClick={() => {
                if (locked && view === "principle") toggleLock();
                setManualPlay(frozen); setPaused(!frozen);
              }}>{frozen ? <Play/> : <Pause/>}</button>
              {view === "principle" && <button type="button" aria-label="Leggi principio e fonte" onClick={() => {dialogRef.current?.showModal();setReading(true);}}><BookOpen/></button>}
              {view === "principle" && <button type="button" aria-label={locked?"Sblocca frase":"Fissa frase"} aria-pressed={locked} onClick={toggleLock}>{locked?<PinOff/>:<Pin/>}</button>}
              <button aria-label="Vista successiva" type="button" onClick={next}><SkipForward/></button>
            </div>
          </>}
        </div>
      </div>
      {quote && <PrincipleDialog principle={quote.principle} dialogRef={dialogRef} onClose={() => setReading(false)} />}
    </section>
    {/* Fuori dal Reattore: la scheda si ancora allo schermo, non alla sfera. */}
    {compact && active && !expanded && view !== "principle" && <FocusCard view={view} focus={focus} commitments={commitments} calendarError={Boolean(calendar.error)} />}
  </>);
}
