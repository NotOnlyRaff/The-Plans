import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import type { MusicAudio, Synth } from "./engine";
import { noteName, mod } from "./music";
import { MidiInput } from "./midi";
import type { LabAudioAction } from "./labShared";

const keys = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon"] as const;
const keyLabels = ["A", "W", "S", "E", "D", "F", "T", "G", "Y", "H", "U", "J", "K", "O", "L", "P", ";"];
const blackNote = (note: number) => [1, 3, 6, 8, 10].includes(mod(note, 12));

export function Keyboard({ engine, play, start = 60, length = 25, transpose = 0, selected = [], synth, onNote, playable = true, midi = false }: {
  engine: MusicAudio; play: LabAudioAction; start?: number; length?: number; transpose?: number; selected?: number[]; synth?: Synth;
  onNote?: (midi: number, at: number) => void; playable?: boolean; midi?: boolean;
}) {
  const [active, setActive] = useState<Record<string, number>>({});
  const held = useRef(new Map<string, number>());
  const actions = useRef({ onNote, synth, transpose, start, length });
  const part = useRef<HTMLDivElement>(null);

  useEffect(() => { actions.current = { onNote, synth, transpose, start, length }; }, [onNote, synth, transpose, start, length]);

  function release(key: string) {
    if (!held.current.delete(key)) return;
    engine.release(key);
    setActive(Object.fromEntries(held.current));
  }

  function all() {
    for (const key of held.current.keys()) engine.release(key);
    held.current.clear();
    setActive({});
  }

  function press(key: string, base: number, velocity = 0.8, readyOnly = false) {
    if (held.current.has(key)) return;
    const note = base + actions.current.transpose;
    held.current.set(key, base);
    setActive(Object.fromEntries(held.current));
    const begin = (context: AudioContext) => {
      if (!held.current.has(key)) return;
      engine.press(key, note, velocity, actions.current.synth);
      actions.current.onNote?.(note, context.currentTime);
    };
    if (readyOnly) {
      if (engine.context?.state === "running") begin(engine.context);
    } else void play(begin);
  }

  function keydown(event: ReactKeyboardEvent) {
    if (!playable || event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.shiftKey) return;
    const index = keys.indexOf(event.code as typeof keys[number]);
    if (index >= 0 && index < length) {
      event.preventDefault();
      press("computer-" + event.code, start + index);
    }
  }

  useEffect(() => {
    if (!playable) return;
    const notes = held.current;
    const finish = (event: KeyboardEvent) => {
      const key = "computer-" + event.code;
      if (!notes.delete(key)) return;
      engine.release(key);
      setActive(Object.fromEntries(notes));
    };
    const silence = () => {
      if (!notes.size) return;
      for (const key of notes.keys()) engine.release(key);
      notes.clear();
      setActive({});
    };
    window.addEventListener("keyup", finish);
    window.addEventListener("blur", silence);
    document.addEventListener("visibilitychange", silence);
    return () => {
      window.removeEventListener("keyup", finish);
      window.removeEventListener("blur", silence);
      document.removeEventListener("visibilitychange", silence);
      for (const key of notes.keys()) engine.release(key);
      notes.clear();
    };
  }, [engine, playable]);

  const notes = Array.from({ length }, (_, index) => start + index);
  const activeNotes = Object.values(active);
  const pitches = new Set(selected);
  return <>
    <div ref={part} className="break-lab-keys" onKeyDown={keydown} role="group" aria-label="Tastiera musicale">
      {notes.map((note, index) => {
        const black = blackNote(note), active = activeNotes.includes(note), highlighted = pitches.has(note);
        const label = noteName(note + transpose);
        if (!playable) return <span key={note} className="break-lab-key" data-black={black} data-selected={highlighted} aria-label={label}>{label.replace(/\d$/, "")}{note % 12 === 0 && <small>{label.at(-1)}</small>}</span>;
        return <button key={note} type="button" className="break-lab-key" data-black={black} data-active={active} data-selected={highlighted}
          aria-label={label} aria-pressed={active} onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            press("pointer-" + event.pointerId, note);
          }} onPointerUp={(event) => release("pointer-" + event.pointerId)} onPointerCancel={(event) => release("pointer-" + event.pointerId)}
          onLostPointerCapture={(event) => release("pointer-" + event.pointerId)}
          onClick={(event) => {
            if (event.detail !== 0) return;
            void play((context) => {
              engine.note(note + transpose, { duration: 0.3, synth });
              onNote?.(note + transpose, context.currentTime);
            });
          }}>
          {black ? <span className="sr-only">{label}</span> : <span>{label}</span>}
          {keyLabels[index] && <kbd>{keyLabels[index]}</kbd>}
        </button>;
      })}
    </div>
    {playable && <p className="break-lab-note">Dai il focus a un tasto per suonare con la tastiera del computer. Usa più tasti per gli accordi.</p>}
    {playable && truest(midi) && <MidiInput play={play} release={all} onEvent={(event) => {
      if (event.kind === "cc") {
        if (event.control === 120 || event.control === 123) all();
        return;
      }
      const key = `midi-${event.channel}-${event.note}`;
      if (event.kind === "noteon") press(key, event.note, event.velocity, true);
      else release(key);
    }} />}
    {playable && <button type="button" onClick={all}>Rilascia tutte le note</button>}
  </>;
}

function truest(value: boolean) { return value; }

export function Notation({ notes, bass = false, beat = 1 }: { notes: number[]; bass?: boolean; beat?: number }) {
  const bottom = bass ? 43 : 64;
  const labels = notes.map((note) => noteName(note));
  const places = notes.map((note) => staffPosition(note) - staffPosition(bottom));
  return <figure className="break-lab-score">
    <svg viewBox="0 0 310 120" role="img" aria-label={`Chiave di ${bass ? "basso" : "violino"}: ${labels.join(", ")}`}>
      {Array.from({ length: 5 }, (_, row) => <line key={row} x1={12} x2={298} y1={78 - row * 10} y2={78 - row * 10} />)}
      <text x="20" y="71">{bass ? "𝄢" : "𝄞"}</text>
      {notes.map((note, index) => {
        const place = places[index]!;
        const y = 78 - place * 5, x = 70 + index * 205 / Math.max(1, notes.length - 1);
        const marks = place < -1 ? Array.from({ length: Math.floor(-place / 2) }, (_, n) => 78 + (n + 1) * 10) :
          place > 9 ? Array.from({ length: Math.floor((place - 8) / 2) }, (_, n) => 38 - (n + 1) * 10) : [];
        return <g key={index}>
          {marks.map((line) => <line key={line} x1={x - 11} x2={x + 11} y1={line} y2={line} />)}
          {blackNote(note) && <text className="break-lab-accidental" x={x - 17} y={y + 6}>{labels[index]!.includes("♭") ? "♭" : "♯"}</text>}
          <ellipse cx={x} cy={y} rx={6} ry={4} transform={`rotate(-18 ${x} ${y})`} data-open={beat >= 2} />
          <line x1={x + 5.5} x2={x + 5.5} y1={y} y2={y - 25} />
          {beat < 1 && <path d={`M${x + 5.5} ${y - 25} q12 6 8 15`} fill="none" />}
        </g>;
      })}
    </svg>
    <figcaption>{labels.join(" · ")} · {beat === 0.5 ? "crome" : beat === 2 ? "minime" : "semiminime"}</figcaption>
  </figure>;
}

function staffPosition(note: number) {
  const letter = noteName(note)[0]!;
  return (Math.floor(note / 12) - 1) * 7 + "CDEFGAB".indexOf(letter);
}
