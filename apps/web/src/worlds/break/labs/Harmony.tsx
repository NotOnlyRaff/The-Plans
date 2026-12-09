import { useState } from "react";
import { Keyboard, Notation } from "./Keyboard";
import { AssetControls, numberOr, Range, type LabAsset, type LabProps } from "./labShared";
import { chordNotes, chordTypes, circle, roots, scaleNotes, scaleTypes, type Chord, type Scale, type Voicing } from "./music";

type ChordStep = { root: string; quality: Chord; inversion: number; beats: number };
const harmonyRoots = [...roots, "G♯", "D♯", "A♯"];
const seed: ChordStep[] = [{ root: "C", quality: "minor7", inversion: 0, beats: 4 }, { root: "A♭", quality: "major7", inversion: 0, beats: 4 },
  { root: "F", quality: "minor7", inversion: 0, beats: 4 }, { root: "G", quality: "dominant", inversion: 0, beats: 4 }];
const majorDegrees = ["I", "ii", "iii", "IV", "V", "vi", "vii°"];
const minorDegrees = ["i", "ii°", "III", "iv", "v", "VI", "VII"];

export function Harmony({ engine, play, assets, onSave }: LabProps) {
  const [tab, setTab] = useState<"scale" | "chord" | "circle" | "progression">("scale");
  const [root, setRoot] = useState<string>("C");
  const [key, setKey] = useState<string>("C");
  const [quality, setQuality] = useState<Chord>("minor7");
  const [scale, setScale] = useState<Scale>("minor");
  const [register, setRegister] = useState(4);
  const [inversion, setInversion] = useState(0);
  const [voicing, setVoicing] = useState<Voicing>("closed");
  const [bpm, setBpm] = useState(84);
  const [chords, setChords] = useState(seed);
  const [annotation, setAnnotation] = useState("");
  const [loop, setLoop] = useState(false);
  const [comparison, setComparison] = useState<Chord>("major7");
  const [selectedKey, setSelectedKey] = useState(0);
  const [relative, setRelative] = useState(false);
  const [minor, setMinor] = useState(false);
  const picked = circle[selectedKey]!;
  const notes = tab === "chord" ? chordNotes(root, quality, register, inversion, voicing) :
    tab === "circle" ? scaleNotes(relative ? picked[1] : picked[0], relative ? "minor" : "major", register) : scaleNotes(root, scale, register);
  const keyboardStart = (register + 1) * 12 - (root === "C♭" ? 1 : 0);

  function hear(sounds: number[], direction: "chord" | "asc" | "desc" = "chord") {
    engine.stop();
    void play((context) => {
      const beat = 60 / bpm;
      const at = context.currentTime + 0.045;
      (direction === "desc" ? [...sounds].reverse() : sounds).forEach((midi, step) => {
        engine.note(midi, { at: at + (direction === "chord" ? 0 : step * beat / 2), duration: direction === "chord" ? beat * 1.4 : beat * 0.43 });
      });
    });
  }

  function runProgression() {
    engine.stop();
    void play(() => {
      const timeline = chords.flatMap((chord) => [chord, ...Array<null>(chord.beats - 1).fill(null)]);
      engine.startRhythm(() => ({ bpm, division: 1, steps: timeline.length, loop, swing: 0, microMs: 0 }), (index, time) => {
        const chord = timeline[index];
        if (chord) chordNotes(chord.root, chord.quality, register, chord.inversion).forEach(({ midi }) =>
          engine.note(midi, { at: time, duration: Math.min(4, chord.beats * 60 / bpm * 0.9), velocity: 0.59 }));
      }, () => undefined);
    });
  }

  function load(asset: LabAsset) {
    engine.stop();
    const row = asset.data;
    const source = row.chords;
    const loaded: ChordStep[] = [];
    if (Array.isArray(source)) {
      for (const raw of source.slice(0, 8)) {
        if (!raw || typeof raw !== "object") continue;
        const chord = raw as Record<string, unknown>;
        if (typeof chord.root !== "string" || !harmonyRoots.includes(chord.root) || typeof chord.quality !== "string" || !Object.hasOwn(chordTypes, chord.quality)) continue;
        loaded.push({ root: chord.root, quality: chord.quality as Chord, inversion: Math.floor(numberOr(chord.inversion, 0, 0, 3)),
          beats: Math.floor(numberOr(chord.beats, 4, 1, 8)) });
      }
    }
    if (loaded.length) setChords(loaded);
    setBpm(numberOr(row.bpm, 84, 36, 200));
    const savedKey = typeof row.key === "string" ? row.key : "C";
    const nextKey = savedKey.replace(/m$/u, "");
    setKey(harmonyRoots.includes(nextKey) ? nextKey : "C");
    setMinor(savedKey.endsWith("m"));
    setAnnotation(typeof row.annotation === "string" ? row.annotation.slice(0, 500) : "");
  }

  function move(index: number, direction: -1 | 1) {
    setChords((list) => {
      if (!list[index + direction]) return list;
      const result = list.slice();
      [result[index], result[index + direction]] = [result[index + direction]!, result[index]!];
      return result;
    });
  }
  function change(index: number, patch: Partial<ChordStep>) {
    setChords((list) => list.map((item, position) => position === index ? { ...item, ...patch } : item));
  }
  const keyScale = scaleNotes(key, minor ? "minor" : "major").map((note) => note.label);

  return <section className="break-lab-card">
    <h3>Armonia</h3>
    <div className="break-lab-controls">
      {([["scale", "Scale"], ["chord", "Accordi"], ["circle", "Circolo delle quinte"], ["progression", "Progressioni"]] as const).map(([id, label]) =>
        <button type="button" key={id} aria-pressed={tab === id} onClick={() => { engine.stop(); setTab(id); }}>{label}</button>)}
    </div>
    <div className="break-lab-grid">
      {tab !== "circle" && tab !== "progression" && <Root value={root} onChange={setRoot} />}
      <Range label="Tempo" value={bpm} min={36} max={200} unit=" BPM" onChange={setBpm} />
      <Range label="Registro" value={register} min={2} max={5} onChange={setRegister} />
      {tab === "scale" && <label>Scala<select value={scale} onChange={(event) => setScale(event.target.value as Scale)}>
        {Object.entries(scaleTypes).map(([id, entry]) => <option value={id} key={id}>{entry.label}</option>)}
      </select></label>}
      {tab === "chord" && <>
        <ChordSelect label="Qualità" value={quality} onChange={(value) => { setQuality(value); setInversion(0); }} />
        <Range label="Rivolto" value={inversion} min={0} max={chordTypes[quality].intervals.length - 1} onChange={setInversion} />
        <label>Voicing<select value={voicing} onChange={(event) => setVoicing(event.target.value as Voicing)}>
          <option value="closed">Stretto</option><option value="open">Aperto</option>
        </select></label>
        <ChordSelect label="Accordo B" value={comparison} onChange={setComparison} />
      </>}
    </div>
    {tab === "circle" && <>
      <div className="break-lab-circle" role="group" aria-label="Circolo delle quinte">
        {circle.map(([major, minor], index) => <button type="button" key={major} aria-pressed={selectedKey === index}
          style={{ gridArea: ringPosition[index] }} onClick={() => setSelectedKey(index)}><strong>{major}</strong><small>{minor}m</small></button>)}
        <p><strong>{picked[0]} maggiore · {picked[1]} minore</strong><br />
          {picked[2] ? `${Math.abs(picked[2])} ${picked[2] < 0 ? "bemolli" : "diesis"}` : "Armatura senza alterazioni"}</p>
      </div>
      <button type="button" aria-pressed={relative} onClick={() => setRelative(!relative)}>Mostra relativa minore</button>
      <p>Accordi diatonici (triadi): {diatonic(relative ? picked[1] : picked[0], relative).join(" · ")}</p>
    </>}
    {tab !== "progression" && <>
      <ol className="break-lab-tones">{notes.map(({ midi, label, interval, degree }) => <li key={midi}>
        <strong>{label}</strong> <span>{degree} · {interval} st</span>
      </li>)}</ol>
      <Keyboard engine={engine} play={play} start={keyboardStart} length={25} selected={notes.map((note) => note.midi)} />
      <div className="break-lab-controls">
        <button type="button" onClick={() => hear(notes.map((note) => note.midi), "asc")}>Suona {tab === "chord" ? "arpeggio" : "scala ascendente"}</button>
        {tab !== "chord" ? <button type="button" onClick={() => hear(notes.map((note) => note.midi), "desc")}>Scala discendente</button> : <>
          <button type="button" onClick={() => hear(notes.map((note) => note.midi))}>Ascolta accordo A</button>
          <button type="button" onClick={() => hear(chordNotes(root, comparison, register).map((note) => note.midi))}>Ascolta accordo B</button>
        </>}
        {tab === "circle" && <a href="#/mondo/break/theory">Apri teoria musicale</a>}
      </div>
    </>}
    {tab === "progression" && <>
      <div className="break-lab-controls"><Root label="Tonalità" value={key} onChange={setKey} />
        <label>Modo<select value={minor ? "minor" : "major"} onChange={(event) => setMinor(event.target.value === "minor")}>
          <option value="major">Maggiore</option><option value="minor">Minore naturale</option>
        </select></label>
        <label><input type="checkbox" checked={loop} onChange={(event) => { engine.stop(); setLoop(event.target.checked); }} /> Ripeti la progressione</label>
      </div>
      <ol className="break-lab-progression">{chords.map((chord, index) => (
        <li key={index}><span>{index + 1} · {keyScale.includes(chord.root) ? (minor ? minorDegrees : majorDegrees)[keyScale.indexOf(chord.root)] : "fuori scala"} (fondamentale)</span>
          <Root value={chord.root} onChange={(root) => change(index, { root })} />
          <ChordSelect label="Tipo" value={chord.quality} onChange={(quality) => change(index, { quality, inversion: 0 })} />
          <label>Rivolto<select value={chord.inversion} onChange={(event) => change(index, { inversion: Number(event.target.value) })}>
            {chordTypes[chord.quality].intervals.map((_, n) => <option key={n}>{n}</option>)}
          </select></label>
          <label>Battiti<input type="number" min={1} max={8} value={chord.beats} onChange={(event) => change(index, { beats: Math.round(numberOr(event.target.valueAsNumber, 1, 1, 8)) })} /></label>
          <button type="button" aria-label={`Sposta accordo ${index + 1} prima`} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={`Sposta accordo ${index + 1} dopo`} disabled={index === chords.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" aria-label={`Rimuovi accordo ${index + 1}`} disabled={chords.length < 2} onClick={() => setChords((list) => list.filter((_, n) => index !== n))}>Rimuovi</button>
        </li>
      ))}</ol>
      <div className="break-lab-controls">
        <button type="button" disabled={chords.length === 8} onClick={() => setChords((list) => [...list, { root: key, quality: minor ? "minor" : "major", inversion: 0, beats: 2 }])}>Aggiungi accordo</button>
        <button type="button" onClick={runProgression}>Ascolta progressione</button>
        <button type="button" onClick={() => engine.stop()}>Ferma progressione</button>
      </div>
      <label>Annotazione<textarea maxLength={500} value={annotation} onChange={(event) => setAnnotation(event.target.value)} /></label>
      <AssetControls label="Nome della progressione" kind="progression" assets={assets} onSave={onSave} onLoad={load} data={() => ({ key: key + (minor ? "m" : ""), bpm, annotation, chords })} />
    </>}
  </section>;
}

const ringPosition = ["1 / 4", "1 / 5", "2 / 6", "3 / 7", "4 / 6", "5 / 5", "5 / 4", "5 / 3", "4 / 2", "3 / 1", "2 / 2", "1 / 3"];
function diatonic(tonic: string, minor: boolean) {
  const qualities = minor ? ["m", "°", "", "m", "m", "", ""] : ["", "m", "m", "", "", "m", "°"];
  return scaleNotes(tonic, minor ? "minor" : "major").map(({ label }, index) => label + qualities[index]!);
}
function Root({ value, onChange, label = "Fondamentale" }: { value: string; onChange: (value: string) => void; label?: string }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)}>
    {harmonyRoots.map((note) => <option key={note}>{note}</option>)}
  </select></label>;
}
function ChordSelect({ value, onChange, label }: { value: Chord; onChange: (value: Chord) => void; label: string }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value as Chord)}>
    {Object.entries(chordTypes).map(([id, entry]) => <option value={id} key={id}>{entry.label}</option>)}
  </select></label>;
}

const exercises = [
  { title: "Orientamento · triade di Do", notes: [60, 64, 67, 72], fingers: "1–3–5; per l’ottava sposta la mano", base: 60 },
  { title: "Mano destra · scala di Do", notes: [60, 62, 64, 65, 67, 69, 71, 72], fingers: "1–2–3–1–2–3–4–5", base: 60 },
  { title: "Mano sinistra · scala di Do", notes: [48, 50, 52, 53, 55, 57, 59, 60], fingers: "5–4–3–2–1–3–2–1", base: 48 },
  { title: "Mano destra · arpeggio di La minore", notes: [57, 60, 64, 69, 64, 60, 57], fingers: "1–2–3–5–3–2–1", base: 48 },
  { title: "Mani alternate · basso e risposta", notes: [48, 64, 55, 67, 48, 65, 55, 67], fingers: "Basso con la sinistra, risposta con la destra", base: 48 },
];

export function Piano({ engine, play }: LabProps) {
  const [exercise, setExercise] = useState(0);
  const [octave, setOctave] = useState(4);
  const [transpose, setTranspose] = useState(0);
  const [bpm, setBpm] = useState(82);
  const [beat, setBeat] = useState(1);
  const [tolerance, setTolerance] = useState(140);
  const [state, setState] = useState({ position: 0, origin: 0, message: "", delta: 0 });
  const piece = exercises[exercise]!;
  const notes = piece.notes;
  const [guide, setGuide] = useState(false);
  const [bass, setBass] = useState(false);

  function reset() { setState({ position: 0, origin: 0, message: "", delta: 0 }); }
  function pick(value: number) {
    setExercise(value);
    setOctave(exercises[value]!.base / 12 - 1);
    setBass(exercises[value]!.base < 60 && value !== 4);
    setTranspose(0);
    reset();
  }

  function feedback(midi: number, at: number) {
    if (!guide) return;
    setState((prior) => {
      if (prior.position >= notes.length) return prior;
      const expected = notes[prior.position]!;
      if (midi !== expected) return { ...prior, message: "Nota diversa da quella attesa. Riprovaci." };
      if (prior.position === 0) return { position: 1, origin: at, message: "Prima nota. Mantieni il tempo da qui.", delta: 0 };
      const target = prior.origin + prior.position * 60 / bpm * beat;
      const delta = Math.round((at - target) * 1000);
      const position = prior.position + 1;
      const timing = Math.abs(delta) <= tolerance ? "Tempo entro la tolleranza." : delta > 0 ? "In ritardo rispetto alla griglia." : "In anticipo rispetto alla griglia.";
      return { position, origin: prior.origin, message: (position === notes.length ? "Sequenza completata. " : "") + timing, delta };
    });
  }

  function listen() {
    engine.stop();
    void play((context) => {
      const interval = 60 / bpm * beat;
      notes.forEach((note, index) => engine.note(note, { at: context.currentTime + 0.03 + index * interval, duration: interval * 0.84 }));
    });
  }

  return <section className="break-lab-card">
    <h3>Pianoforte virtuale</h3>
    <p>Modello di sintesi per lo studio. Lavora prima sulle altezze, poi sull’ordine e sul tempo della sequenza.</p>
    <div className="break-lab-grid">
      <label>Esercizio<select value={exercise} onChange={(event) => pick(Number(event.target.value))}>
        {exercises.map((item, index) => <option value={index} key={item.title}>{item.title}</option>)}
      </select></label>
      <Range label="Registro" value={octave} min={2} max={6} onChange={setOctave} />
      <Range label="Trasposizione" value={transpose} min={-12} max={12} unit=" st" onChange={setTranspose} />
      <Range label="Tempo" value={bpm} min={40} max={150} unit=" BPM" onChange={(value) => { setBpm(value); reset(); }} />
      <Range label="Tolleranza" value={tolerance} min={50} max={320} unit=" ms" step={10} onChange={setTolerance} />
      <label>Valore<select value={beat} onChange={(event) => { setBeat(Number(event.target.value)); reset(); }}>
        <option value={0.5}>Croma</option><option value={1}>Semiminima</option><option value={2}>Minima</option>
      </select></label>
      <label>Chiave<select value={bass ? "bass" : "treble"} onChange={(event) => setBass(event.target.value === "bass")}>
        <option value="treble">Violino</option><option value="bass">Basso</option>
      </select></label>
    </div>
    <Notation notes={notes} bass={bass} beat={beat} />
    <p>Diteggiatura suggerita: {piece.fingers}. Il MIDI rileva le note, la velocity e il timing ricevuto dal browser.</p>
    <div className="break-lab-controls">
      <button type="button" onClick={listen}>Ascolta l’esercizio</button>
      <button type="button" aria-pressed={guide} onClick={() => { setGuide(!guide); reset(); }}>{guide ? "Disattiva verifica" : "Verifica con me"}</button>
      {guide && <button type="button" onClick={reset}>Ricomincia</button>}
    </div>
    {guide && <p role="status">{state.position}/{notes.length} note · {state.message} {state.delta ? `(${state.delta} ms)` : ""}</p>}
    <Keyboard engine={engine} play={play} start={(octave + 1) * 12} transpose={transpose} midi onNote={feedback}
      selected={guide && state.position < notes.length ? [notes[state.position]! - transpose] : []} />
  </section>;
}
