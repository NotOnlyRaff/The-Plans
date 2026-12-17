import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";
import recordArtwork from "./assets/record.webp";
import turntableArtwork from "./assets/turntable.webp";
import "./break-portal.css";

export type BreakTrackLink = { id: string; href: string; label: string; description: string };

const storage = "the-plan.break.";
const angleToDegrees = 180 / Math.PI;
const fullCircle = 360;

function read(key: string) {
  try { return window.sessionStorage.getItem(storage + key); }
  catch { return null; }
}

function save(key: string, value: string) {
  try { window.sessionStorage.setItem(storage + key, value); }
  catch { /* The same routes work without browser storage. */ }
}

export function rememberBreakTrack(id: string) {
  save("track", id);
}

function number(index: number) {
  return String(index + 1).padStart(2, "0");
}

function position(event: PointerEvent<HTMLDivElement>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - bounds.left - bounds.width / 2;
  const y = event.clientY - bounds.top - bounds.height / 2;
  return { angle: Math.atan2(x, -y) * angleToDegrees, ratio: Math.hypot(x, y) / bounds.width };
}

interface Drag {
  id: number;
  startX: number;
  startY: number;
  startRotation: number;
  lastAngle: number | null;
  sweep: number;
  moved: boolean;
}

interface Props {
  links: readonly BreakTrackLink[];
}

export function BreakPortal({ links }: Props) {
  const help = useId();
  const count = links.length;
  const step = fullCircle / Math.max(1, count);
  const [rotation, setRotation] = useState(() => {
    const saved = read("track");
    const index = links.findIndex(({ id }) => id === saved);
    return -Math.max(0, index) * step;
  });
  const [dragging, setDragging] = useState(false);
  const drag = useRef<Drag | null>(null);
  const frame = useRef<number | null>(null);

  function wrap(index: number) {
    return count ? ((index % count) + count) % count : 0;
  }

  function trackAt(angle: number) {
    return wrap(Math.round(-angle / step));
  }

  const selected = trackAt(rotation);
  const active = links[selected];

  useEffect(() => () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
  }, []);

  function snap(rotationTarget: number) {
    const next = Math.round(rotationTarget / step) * step;
    setRotation(next);
    const target = links[trackAt(next)];
    if (target) rememberBreakTrack(target.id);
  }

  function select(index: number) {
    const target = -index * step;
    snap(target + fullCircle * Math.round((rotation - target) / fullCircle));
  }

  function openTrack() {
    if (!active) return;
    rememberBreakTrack(active.id);
    window.location.assign(active.href);
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (dragging || count < 1) return;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown": select(Math.max(0, selected - 1)); break;
      case "ArrowRight":
      case "ArrowUp": select(Math.min(count - 1, selected + 1)); break;
      case "Home": select(0); break;
      case "End": select(count - 1); break;
      case "Enter":
      case " ": openTrack(); break;
      default: return;
    }
    event.preventDefault();
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current || count < 1) return;
    const point = position(event);
    if (point.ratio > 0.53) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, startRotation: rotation,
      lastAngle: point.ratio > 0.12 ? point.angle : null, sweep: 0, moved: false,
    };
    setDragging(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    const point = position(event);
    if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) > 7) gesture.moved = true;
    if (point.ratio < 0.12) {
      gesture.lastAngle = null;
      return;
    }
    if (gesture.lastAngle !== null) {
      gesture.sweep += ((point.angle - gesture.lastAngle + 540) % fullCircle) - 180;
    }
    gesture.lastAngle = point.angle;
    if (frame.current === null) {
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (drag.current === gesture) setRotation(gesture.startRotation + gesture.sweep);
      });
    }
  }

  function release(event: PointerEvent<HTMLDivElement>, cancel = false) {
    const gesture = drag.current;
    if (!gesture || event.pointerId !== gesture.id) return;
    drag.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    setDragging(false);
    if (cancel) {
      setRotation(gesture.startRotation);
      return;
    }
    if (gesture.moved) {
      snap(gesture.startRotation + gesture.sweep);
      return;
    }
    const tap = position(event);
    if (tap.ratio >= 0.27 && tap.ratio <= 0.53) {
      snap(gesture.startRotation - tap.angle);
      return;
    }
    setRotation(gesture.startRotation);
  }

  return (
    <div className="break-portal">
      <h1 id="page-title" tabIndex={-1} className="sr-only">THE BREAK — Giradischi</h1>

      {active && (
        <section className="break-portal__console" aria-label="Selezione del solco sul vinile">
          <div className="break-portal__deck">
            <img src={turntableArtwork} width="980" height="760" fetchPriority="high" alt="" />
            <div
              className="break-portal__dial"
              role="slider"
              tabIndex={0}
              aria-label="Selettore dei solchi sul vinile"
              aria-valuemin={1}
              aria-valuemax={count}
              aria-valuenow={selected + 1}
              aria-valuetext={active.label}
              aria-describedby={help}
              data-dragging={dragging}
              onKeyDown={onKey}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={release}
              onPointerCancel={(event) => release(event, true)}
              onLostPointerCapture={(event) => release(event, true)}
            >
              <div className="break-portal__record" style={{ "--deck-angle": `${rotation}deg` } as CSSProperties} aria-hidden="true">
                <img src={recordArtwork} width="600" height="600" alt="" draggable={false} />
                <span className="break-portal__record-title">The Break</span>
                <span className="break-portal__record-caption">Roots · Rhythm · Soul</span>
                {links.map(({ id }, index) => (
                  <span className="break-portal__groove" key={id} style={{ "--groove-angle": `${index * step}deg` } as CSSProperties} data-selected={selected === index}>
                    <span>{number(index)}</span>
                  </span>
                ))}
              </div>
              <span className="break-portal__marker" aria-hidden="true" />
            </div>
          </div>

          <aside className="break-portal__sleeve" aria-label="Solco selezionato">
            <div className="break-portal__readout" aria-live={dragging ? "off" : "polite"} aria-atomic="true">
              <p className="break-portal__cue">SOLCO {number(selected)} / {String(count).padStart(2, "0")}</p>
              <h2>{active.label}</h2>
              <p className="break-portal__desc">{active.description}</p>
            </div>

            <div className="break-portal__controls">
              <button type="button" onClick={() => snap(rotation + step)} aria-label="Solco precedente">
                <span aria-hidden="true">‹</span>
              </button>
              <a className="break-portal__open" href={active.href} onClick={() => rememberBreakTrack(active.id)}>
                Entra
              </a>
              <button type="button" onClick={() => snap(rotation - step)} aria-label="Solco successivo">
                <span aria-hidden="true">›</span>
              </button>
            </div>

            <p className="break-portal__help" id={help}>
              Ruota il vinile col puntatore oppure usa le frecce e Invio.
            </p>
          </aside>
        </section>
      )}
    </div>
  );
}
