import { useEffect, useRef, useState } from "react";
import { href } from "../api";
import type { EditorApi } from "./Editor";

/** Performance Mode: testo grande, scorrimento regolabile, annotazioni accettate a margine. Niente da modificare per errore. */
export default function Performance({ api }: { api: EditorApi }) {
  const [size, setSize] = useState(1.6);
  const [speed, setSpeed] = useState(0);
  const [notes, setNotes] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!speed) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const el = box.current;
      if (el) el.scrollTop += ((now - last) / 1000) * speed * (reduce ? 0.5 : 1) * 12;
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [speed]);
  const byLine = new Map<string, string[]>();
  for (const a of api.annotations) if (a.status === "accepted") byLine.set(a.lineId, [...(byLine.get(a.lineId) ?? []), a.label || a.body]);
  return <div className="cy-performance">
    <div className="cy-actions cy-performance__controls" role="group" aria-label="Controlli di lettura">
      <label>Dimensione<input type="range" min={1} max={3.2} step={0.1} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
      <label>Scorrimento<input type="range" min={0} max={10} step={1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-valuetext={speed ? `velocità ${speed}` : "fermo"} /></label>
      <button type="button" onClick={() => setSpeed(0)} disabled={!speed}>Ferma</button>
      <button type="button" onClick={() => { if (box.current) box.current.scrollTop = 0; }}>Dall'inizio</button>
      <label style={{ display: "flex", gap: ".35rem", alignItems: "center" }}><input type="checkbox" checked={notes} onChange={() => setNotes(!notes)} />Annotazioni</label>
      <a className="cy-button" href={href("mic", { textId: api.text.id })}>Registra con questo testo</a>
    </div>
    <div ref={box} className="cy-performance__text" style={{ fontSize: `${size}rem` }} tabIndex={0} aria-label="Testo in esecuzione">
      {api.draft.sections.map((s) => <section key={s.id}>
        {s.label && <h3>{s.label}</h3>}
        {s.lines.map((line, i) => <p key={i}>{line || " "}{notes && byLine.get(`${s.id}:${i}`)?.map((n, k) => <small key={k} className="cy-performance__note">{n}</small>)}</p>)}
      </section>)}
      <div style={{ height: "50vh" }} aria-hidden="true" />
    </div>
  </div>;
}
