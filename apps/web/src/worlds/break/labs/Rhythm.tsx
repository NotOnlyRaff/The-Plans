import { useEffect, useRef, useState } from "react";
import { drums, type Drum, type Kit, type RhythmClock } from "./engine";
import { clamp, stepSeconds, swingOffset } from "./music";
import { AssetControls, numberOr, Range, type LabAsset, type LabProps } from "./labShared";
import { MidiInput } from "./midi";

const names: Record<Drum, string> = { kick: "Kick", snare: "Snare", clap: "Clap", hat: "Hi-hat", perc: "Percussione" };
const midiDefaults = [36, 38, 39, 42, 45];
const blank = () => Array.from({ length: 5 }, () => Array<number>(32).fill(0));
function starting() {
  const pattern = blank();
  [0, 7, 10].forEach((step) => { pattern[0]![step] = 3; });
  [4, 12].forEach((step) => { pattern[1]![step] = 3; });
  [0, 2, 4, 6, 8, 10, 12, 14].forEach((step, index) => { pattern[3]![step] = index % 2 ? 1 : 2; });
  return pattern;
}
const velocities = [0, 0.28, 0.57, 0.95];

export function Rhythm({ engine, play, assets, onSave }: LabProps) {
  const [mode, setMode] = useState<"groove" | "click">("groove");
  const [bpm, setBpm] = useState(92);
  const [division, setDivision] = useState(4);
  const [steps, setSteps] = useState(16);
  const [beats, setBeats] = useState(4);
  const [accents, setAccents] = useState(true);
  const [amount, setAmount] = useState(70);
  const [swing, setSwing] = useState(22);
  const [microMs, setMicroMs] = useState(0);
  const [a, setA] = useState(false);
  const [loop, setLoop] = useState(true);
  const [kit, setKit] = useState<Kit>("dry");
  const [grid, setGrid] = useState(starting);
  const [mute, setMute] = useState<boolean[]>([false, false, false, false, false]);
  const [transport, setTransport] = useState<"play" | "pause" | "stop">("stop");
  const [cursor, setCursor] = useState<number>();
  const [map, setMap] = useState(midiDefaults);
  const [showMidi, setShowMidi] = useState(false);
  const [mapError, setMapError] = useState("");
  const taps = useRef<number[]>([]);
  const pending = useRef<{ step: number; time: number }[]>([]);
  const current = useRef({ bpm, division, steps, swing, microMs, loop, beats, mode, a, grid, mute, kit, accents, amount });
  useEffect(() => { current.current = { bpm, division, steps, swing, microMs, loop, beats, mode, a, grid, mute, kit, accents, amount }; },
    [bpm, division, steps, swing, microMs, loop, beats, mode, a, grid, mute, kit, accents, amount]);

  useEffect(() => {
    if (transport !== "play") return;
    let handle = 0;
    const frame = () => {
      const now = engine.context?.currentTime ?? 0;
      let next = pending.current[0];
      if (next && next.time <= now) {
        while (pending.current[1] && pending.current[1]!.time <= now) pending.current.shift();
        next = pending.current.shift()!;
        setCursor(next.step);
      }
      handle = requestAnimationFrame(frame);
    };
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [engine, transport]);

  function stop() { engine.stop(); }

  useEffect(() => engine.onStop(() => {
    setTransport("stop");
    setCursor(undefined);
    pending.current = [];
  }), [engine]);

  function start() {
    void play(() => {
      if (transport === "play") return;
      setTransport("play");
      pending.current = [];
      const config = (): RhythmClock => {
        const value = current.current;
        return { ...value, steps: value.mode === "click" ? value.beats * value.division : value.steps,
          swing: value.a || value.mode === "click" ? 0 : value.swing, microMs: value.a || value.mode === "click" ? 0 : value.microMs };
      };
      engine.startRhythm(config, (step, time) => {
        pending.current.push({ step, time });
        const value = current.current;
        if (value.mode === "click") {
          engine.click(time, value.accents && step === 0, (step % value.division ? 0.5 : 1) * value.amount / 100);
          return;
        }
        drums.forEach((drum, track) => {
          const velocity = value.grid[track]?.[step] ?? 0;
          if (!value.mute[track] && velocity) engine.drum(drum, time, value.a ? 0.57 : velocities[velocity], value.kit);
        });
      }, stop, transport === "pause");
    });
  }

  function pause() {
    engine.pauseRhythm();
    pending.current = [];
    setTransport("pause");
  }

  function tap() {
    const now = performance.now();
    const previous = taps.current.at(-1);
    taps.current = previous !== undefined && now - previous < 2400 ? [...taps.current.slice(-4), now] : [now];
    if (taps.current.length < 2) return;
    const interval = (now - taps.current[0]!) / (taps.current.length - 1);
    setBpm(clamp(Math.round(60000 / interval), 30, 260));
  }

  function load(asset: LabAsset) {
    stop();
    const data = asset.data;
    const matrix = data.grid;
    if (Array.isArray(matrix)) {
      setGrid(blank().map((row, track) => {
        const values: unknown = matrix[track];
        return row.map((_, step) => Math.round(numberOr(Array.isArray(values) ? values[step] : undefined, 0, 0, 3)));
      }));
    }
    setBpm(numberOr(data.bpm, 92, 30, 260));
    setDivision(numberOr(data.division, 4, 1, 4));
    setSteps(numberOr(data.steps, 16, 4, 32));
    setSwing(numberOr(data.swing, 0, 0, 48));
    setMicroMs(numberOr(data.microMs, 0, -40, 40));
    setKit(data.kit === "warm" ? "warm" : "dry");
    const muted = data.mute;
    setMute(drums.map((_, index) => Array.isArray(muted) && muted[index] === true));
  }

  function note(drum: Drum) { void play((context) => engine.drum(drum, context.currentTime, 0.8, kit)); }
  const beatPosition = cursor === undefined ? "—" : Math.floor(cursor / division) + 1 + "." + (cursor % division + 1);

  return <section className="break-lab-card">
    <h3>Ritmo e groove</h3>
    <div className="break-lab-controls">
      <button type="button" aria-pressed={mode === "groove"} onClick={() => { stop(); setMode("groove"); }}>Drum machine e sequencer</button>
      <button type="button" aria-pressed={mode === "click"} onClick={() => { stop(); setMode("click"); }}>Metronomo</button>
    </div>
    <div className="break-lab-grid">
      <Range label="Tempo" value={bpm} min={30} max={260} unit=" BPM" onChange={setBpm} />
      <label>Suddivisione<select value={division} onChange={(event) => { stop(); setDivision(Number(event.target.value)); }}>
        <option value={1}>Quarti</option><option value={2}>Ottavi</option><option value={3}>Terzine</option><option value={4}>Sedicesimi</option>
      </select></label>
      {mode === "click" ? <>
        <label>Metrica<select value={beats} onChange={(event) => { stop(); setBeats(Number(event.target.value)); }}>
          {[2, 3, 4, 5, 6, 7].map((beat) => <option key={beat} value={beat}>{beat}/4</option>)}
        </select></label>
        <Range label="Volume clic" value={amount} min={5} max={100} unit="%" onChange={setAmount} />
        <label><input type="checkbox" checked={accents} onChange={(event) => setAccents(event.target.checked)} /> Accenta il primo movimento</label>
      </> : <>
        <Range label="Step per pattern" value={steps} min={4} max={32} onChange={(value) => { stop(); setSteps(value); }} />
        <label>Kit sintetico<select value={kit} onChange={(event) => setKit(event.target.value as Kit)}>
          <option value="dry">Secco</option><option value="warm">Caldo</option>
        </select></label>
      </>}
      <label><input type="checkbox" checked={loop} onChange={(event) => { stop(); setLoop(event.target.checked); }} /> Ripeti in loop</label>
    </div>
    <div className="break-lab-controls">
      <button type="button" onClick={start} disabled={transport === "play"}>{transport === "pause" ? "Riprendi ritmo" : "Avvia ritmo"}</button>
      <button type="button" onClick={pause} disabled={transport !== "play"}>Pausa</button>
      <button type="button" onClick={stop} disabled={transport === "stop"}>Ferma ritmo</button>
      <button type="button" onClick={tap}>Tap tempo</button>
      <span className="break-lab-counter">Movimento {beatPosition}</span>
    </div>
    {mode === "groove" && <>
      <div className="break-lab-drums" aria-label="Pad percussivi" role="group">
        {drums.map((drum, index) => <button key={drum} onClick={() => note(drum)} type="button" title={`Suona ${names[drum]}`}
          onKeyDown={(event) => {
            if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.repeat || !/^[1-5]$/u.test(event.key)) return;
            event.preventDefault();
            note(drums[Number(event.key) - 1]!);
          }}>{names[drum]} <kbd>{index + 1}</kbd></button>)}
      </div>
      <div className="break-lab-grid">
        <Range label="Swing sullo step dispari (indice 0)" value={swing} min={0} max={48} unit="%" onChange={setSwing} />
        <Range label="Microspostamento" value={microMs} min={-40} max={40} unit=" ms" onChange={setMicroMs} />
        <label>Confronto<select value={a ? "a" : "b"} onChange={(event) => setA(event.target.value === "a")}>
          <option value="a">A · quantizzato e uniforme</option><option value="b">B · timing e velocity del pattern</option>
        </select></label>
      </div>
      <p className="break-lab-note">Un clic passa da spento a ghost, normale e accento. Con lo swing al 33% la seconda suddivisione di una coppia dura circa un terzo del totale.</p>
      <div className="break-lab-sequencer">
        <table>
          <caption>Step sequencer</caption>
          <thead><tr><th scope="col">Traccia</th>{Array.from({ length: steps }, (_, index) => <th scope="col" key={index}>{index + 1}</th>)}</tr></thead>
          <tbody>{drums.map((drum, track) => <tr key={drum}>
            <th scope="row"><label><input type="checkbox" checked={mute[track]} aria-label={`Silenzia ${names[drum]}`} onChange={() => setMute((items) => items.map((item, index) => index === track ? !item : item))} /> {names[drum]}</label></th>
            {grid[track]!.slice(0, steps).map((velocity, step) => <td key={step}><button type="button" data-cursor={cursor === step} data-velocity={velocity}
              aria-pressed={velocity > 0} aria-label={`${names[drum]}, step ${step + 1}, ${["spento", "ghost", "normale", "accento"][velocity]}`}
              onClick={() => setGrid((matrix) => matrix.map((row, index) => index === track ? row.map((value, position) => position === step ? (value + 1) % 4 : value) : row))}>
              {velocity ? ["", "·", "○", "●"][velocity] : "–"}</button></td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <GrooveChart steps={steps} bpm={bpm} division={division} swing={swing} microMs={microMs} />
      <button type="button" onClick={() => setGrid(blank())}>Azzera griglia</button>
      <details onToggle={(event) => setShowMidi(event.currentTarget.open)}>
        <summary>Mapping pad MIDI</summary>
        {showMidi && <>
          <div className="break-lab-grid">{drums.map((drum, index) => <label key={drum}>Nota MIDI · {names[drum]}
            <input type="number" min={0} max={127} value={map[index]} onChange={(event) => {
              const value = event.target.valueAsNumber;
              if (!Number.isInteger(value) || value < 0 || value > 127) return;
              if (map.some((existing, position) => position !== index && existing === value)) { setMapError("Nota già associata a un altro pad."); return; }
              setMapError(""); setMap((items) => items.map((item, position) => position === index ? value : item));
            }} /></label>)}</div>
          {mapError && <p role="alert">{mapError}</p>}
          <button type="button" onClick={() => { setMap(midiDefaults); setMapError(""); }}>Ripristina mapping</button>
          <MidiInput play={play} release={() => engine.releaseAll()} onEvent={(event) => {
            if (event.kind !== "noteon" || !engine.context) return;
            const drum = drums[map.indexOf(event.note)];
            if (drum) engine.drum(drum, engine.context.currentTime, event.velocity, kit);
          }} />
        </>}
      </details>
      <AssetControls label="Nome del pattern" kind="pattern" assets={assets} onSave={onSave} onLoad={load}
        data={() => ({ bpm, division, steps, swing, microMs, kit, grid, mute })} />
    </>}
  </section>;
}

function GrooveChart({ steps, bpm, division, swing, microMs }: { steps: number; bpm: number; division: number; swing: number; microMs: number }) {
  const seconds = stepSeconds(bpm, division);
  const unit = 460 / steps;
  return <figure className="break-lab-score">
    <svg role="img" aria-label="Confronto posizione dei colpi quantizzati e con swing" viewBox="0 0 490 82">
      {Array.from({ length: steps }, (_, index) => {
        const x = 14 + index * unit;
        const actual = x + swingOffset(index, seconds, swing, microMs) / seconds * unit;
        return <g key={index}><line x1={x} y1={16} x2={x} y2={63} />
          <circle cx={x} cy={22} r={2.2} /><line x1={x} y1={27} x2={actual} y2={59} />
          <circle cx={actual} cy={62} r={3.5} className="break-lab-actual" /></g>;
      })}
    </svg>
    <figcaption>Griglia A sopra, posizione B sotto. Ogni linea collega lo stesso step.</figcaption>
  </figure>;
}
