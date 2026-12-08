import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Keyboard } from "./Keyboard";
import { Range, type LabProps } from "./labShared";
import { defaultEffects, defaultSynth, type EffectMode, type Effects, type MusicAudio, type Synth } from "./engine";
import { clamp, dbfs, levels, noteName } from "./music";
import { MidiInput } from "./midi";

const oscillatorTypes: OscillatorType[] = ["sine", "triangle", "sawtooth", "square"];
const oscillatorNames: Record<string, string> = { sine: "Sinusoide", triangle: "Triangolare", sawtooth: "Dente di sega", square: "Quadra" };

export function SynthLab({ engine, play }: LabProps) {
  const [settings, setSettings] = useState(defaultSynth);
  const [showScope, setShowScope] = useState(false);
  const [base, setBase] = useState(4);
  function set<K extends keyof Synth>(name: K, value: Synth[K]) { setSettings((state) => ({ ...state, [name]: value })); }
  return <section className="break-lab-card">
    <h3>Sintetizzatore</h3>
    <p>Un oscillatore per voce, passa basso, inviluppo ADSR e LFO sul pitch. Le modifiche si applicano dal prossimo tasto.</p>
    <div className="break-lab-grid">
      <label>Oscillatore<select value={settings.shape} onChange={(event) => set("shape", event.target.value as OscillatorType)}>
        {oscillatorTypes.map((name) => <option value={name} key={name}>{oscillatorNames[name]}</option>)}
      </select></label>
      <Range label="Registro" min={2} max={5} value={base} onChange={setBase} />
      <Range label="Gain" min={0.05} max={1} value={settings.gain} step={0.05} onChange={(value) => set("gain", value)} />
      <Range label="Cutoff" min={60} max={12000} value={settings.cutoff} step={20} unit=" Hz" onChange={(value) => set("cutoff", value)} />
      <Range label="Risonanza Q" min={0} max={12} value={settings.q} step={0.1} onChange={(value) => set("q", value)} />
      <Range label="Attack" min={0.004} max={0.9} value={settings.attack} step={0.004} unit=" s" onChange={(value) => set("attack", value)} />
      <Range label="Decay" min={0.008} max={1.5} value={settings.decay} step={0.008} unit=" s" onChange={(value) => set("decay", value)} />
      <Range label="Sustain" min={0} max={1} value={settings.sustain} step={0.05} onChange={(value) => set("sustain", value)} />
      <Range label="Release" min={0.015} max={1.5} value={settings.release} step={0.015} unit=" s" onChange={(value) => set("release", value)} />
      <Range label="Frequenza LFO" min={0.2} max={20} value={settings.lfo} step={0.2} unit=" Hz" onChange={(value) => set("lfo", value)} />
      <Range label="Profondità LFO" min={0} max={100} value={settings.depth} unit=" cent" onChange={(value) => set("depth", value)} />
    </div>
    <Keyboard engine={engine} play={play} start={(base + 1) * 12} synth={settings} midi />
    <Envelope settings={settings} />
    <details onToggle={(event) => setShowScope(event.currentTarget.open)}><summary>Forma d’onda e spettro</summary>
      {showScope && <SignalScope engine={engine} />}
    </details>
  </section>;
}

function Envelope({ settings }: { settings: Synth }) {
  const attack = settings.attack, decay = settings.decay, hold = 0.45, release = settings.release;
  const total = attack + decay + hold + release;
  const timeline = [0, attack, attack + decay, attack + decay + hold, total].map((time) => 12 + time / total * 280);
  const sustain = 81 - settings.sustain * 62;
  return <figure className="break-lab-score">
    <svg viewBox="0 0 310 103" role="img" aria-label="Andamento approssimativo dell’inviluppo attack decay sustain release">
      <line x1="12" x2="292" y1="81" y2="81" />
      {timeline.slice(1, -1).map((x, index) => <line key={index} x1={x} x2={x} y1={18} y2={81} />)}
      <path d={`M12 81 L${timeline[1]} 19 Q${timeline[1]} ${sustain} ${timeline[2]} ${sustain} L${timeline[3]} ${sustain} Q${timeline[3]} 81 292 81`} fill="none" className="break-lab-accent-line" />
      {[["A", 0], ["D", 1], ["S", 2], ["R", 3]].map(([label, index]) =>
        <text key={label} x={(timeline[Number(index)]! + timeline[Number(index) + 1]!) / 2} y={98}>{label}</text>)}
    </svg>
    <figcaption>Inviluppo schematico. Il tratto di sustain dura quanto tieni premuta la nota.</figcaption>
  </figure>;
}

const descriptions: Record<EffectMode, string> = {
  eq: "L’equalizzatore modifica un’area attorno alla frequenza centrale. Q controlla quanto è stretta.",
  compressor: "Il compressore riduce la dinamica sopra la soglia. Attack, release e knee influenzano come interviene.",
  delay: "Le ripetizioni derivano dal feedback. Un limite interno mantiene il ritorno sotto l’unità.",
  reverb: "La coda usa una risposta all’impulso sintetica. Decadimento e miscela cambiano quanto rimane della sorgente.",
  saturation: "La curva morbida comprime i picchi e genera armoniche. Ascolta il confronto a volume percepito simile.",
};

export function EffectsLab({ engine, play }: LabProps) {
  const [settings, setSettings] = useState(defaultEffects);
  const [source, setSource] = useState<"notes" | "drums">("drums");
  const [scope, setScope] = useState(false);
  const [compare, setCompare] = useState<"A" | "B">("A");
  const change = <K extends keyof Effects>(key: K, value: Effects[K]) => setSettings((state) => ({ ...state, [key]: value }));
  function test(bypass: boolean) {
    engine.stop();
    setCompare(bypass ? "A" : "B");
    void play(() => engine.testSignal(source, bypass ? undefined : settings));
  }
  return <section className="break-lab-card">
    <h3>Effetti e mix</h3>
    <div className="break-lab-controls">
      <label>Effetto<select value={settings.mode} onChange={(event) => { engine.stop(); change("mode", event.target.value as EffectMode); }}>
        <option value="eq">Equalizzatore</option><option value="compressor">Compressore</option><option value="delay">Delay</option>
        <option value="reverb">Riverbero</option><option value="saturation">Saturazione</option>
      </select></label>
      <label>Sorgente sintetica<select value={source} onChange={(event) => setSource(event.target.value as typeof source)}>
        <option value="drums">Percussioni</option><option value="notes">Sequenza di note</option>
      </select></label>
    </div>
    <p>{descriptions[settings.mode]}</p>
    <div className="break-lab-grid">
      {settings.mode === "eq" && <>
        <Range label="Frequenza" min={60} max={12000} step={20} unit=" Hz" value={settings.frequency} onChange={(value) => change("frequency", value)} />
        <Range label="Gain" min={-15} max={10} step={0.5} unit=" dB" value={settings.gain} onChange={(value) => change("gain", value)} />
        <Range label="Q" min={0.25} max={10} step={0.25} value={settings.q} onChange={(value) => change("q", value)} />
      </>}
      {settings.mode === "compressor" && <>
        <Range label="Threshold" min={-60} max={0} unit=" dBFS" value={settings.threshold} onChange={(value) => change("threshold", value)} />
        <Range label="Ratio" min={1} max={16} unit=":1" value={settings.ratio} onChange={(value) => change("ratio", value)} />
        <Range label="Attack" min={0.002} max={0.3} step={0.002} unit=" s" value={settings.attack} onChange={(value) => change("attack", value)} />
        <Range label="Release" min={0.02} max={0.7} step={0.01} unit=" s" value={settings.release} onChange={(value) => change("release", value)} />
        <Range label="Knee" min={0} max={35} unit=" dB" value={settings.knee} onChange={(value) => change("knee", value)} />
        <Range label="Makeup gain" min={-12} max={6} step={0.5} unit=" dB" value={settings.makeup} onChange={(value) => change("makeup", value)} />
      </>}
      {settings.mode === "delay" && <>
        <Range label="Tempo del delay" min={0.025} max={1} step={0.005} unit=" s" value={settings.time} onChange={(value) => change("time", value)} />
        <Range label="Feedback" min={0} max={0.6} step={0.02} value={settings.feedback} onChange={(value) => change("feedback", value)} />
      </>}
      {settings.mode === "reverb" && <Range label="Decadimento" min={0.2} max={3} step={0.1} unit=" s" value={settings.decay} onChange={(value) => change("decay", value)} />}
      {(settings.mode === "reverb" || settings.mode === "delay") && <Range label="Mix wet" min={0} max={1} step={0.05} value={settings.mix} onChange={(value) => change("mix", value)} />}
      {settings.mode === "saturation" && <Range label="Drive" min={1} max={7} step={0.1} value={settings.drive} onChange={(value) => change("drive", value)} />}
    </div>
    {(settings.mode === "eq" || settings.mode === "compressor" || settings.mode === "saturation") && <ResponseChart settings={settings} />}
    <div className="break-lab-controls">
      <button type="button" aria-pressed={compare === "A"} onClick={() => test(true)}>A · segnale originale</button>
      <button type="button" aria-pressed={compare === "B"} onClick={() => test(false)}>B · segnale elaborato</button>
      <button type="button" onClick={() => engine.stop()}>Ferma confronto</button>
    </div>
    <details onToggle={(event) => setScope(event.currentTarget.open)}>
      <summary>Misura il segnale di uscita</summary>{scope && <SignalScope engine={engine} />}
    </details>
  </section>;
}

// Transfer function of a peaking biquad (W3C Audio EQ Cookbook); graph uses the actual context rate when available.
export function eqResponse(frequency: number, center: number, gain: number, q: number, rate = 48000) {
  const omega = 2 * Math.PI * center / rate;
  const amount = 10 ** (gain / 40);
  const alpha = Math.sin(omega) / (2 * q);
  const beta = -2 * Math.cos(omega);
  const theta = 2 * Math.PI * frequency / rate;
  const energy = (x0: number, x1: number, x2: number) =>
    (x0 + x1 * Math.cos(theta) + x2 * Math.cos(2 * theta)) ** 2 + (x1 * Math.sin(theta) + x2 * Math.sin(2 * theta)) ** 2;
  return 10 * Math.log10(energy(1 + alpha * amount, beta, 1 - alpha * amount) / energy(1 + alpha / amount, beta, 1 - alpha / amount));
}

function ResponseChart({ settings }: { settings: Effects }) {
  const { mode, frequency, gain, q, threshold, ratio, knee, makeup, drive } = settings;
  const points = Array.from({ length: 122 }, (_item, n) => {
    const f = n / 121;
    if (mode === "eq") return (72 - eqResponse(20 * 1000 ** f, frequency, gain, q) * 3.5).toFixed(2);
    if (mode === "saturation") return (72 - Math.tanh((f * 2 - 1) * drive) / Math.tanh(drive) * 50).toFixed(2);
    const input = -72 + f * 72, delta = input - threshold;
    const reduced = delta < -knee / 2 ? input
      : delta > knee / 2 || knee === 0 ? threshold + Math.max(0, delta) / ratio + Math.min(0, delta)
        : input + (1 / ratio - 1) * (delta + knee / 2) ** 2 / (2 * knee);
    return (126 - clamp((reduced + makeup + 72) * 1.5, 0, 110)).toFixed(2);
  });
  const pointsText = points.map((point, index) => `${14 + index * 2.4},${point}`).join(" ");
  const label = mode === "eq" ? "Risposta dell’EQ da 20 Hz a 20 kHz" :
    mode === "compressor" ? "Curva statica teorica del compressore da −72 a 0 dBFS" : "Curva della saturazione";
  return <figure className="break-lab-score">
    <svg role="img" aria-label={label} viewBox="0 0 320 147">
      <line x1="14" x2="305" y1={mode === "compressor" ? 126 : 72} y2={mode === "compressor" ? 16 : 72} strokeDasharray="4 5" />
      <polyline points={pointsText} fill="none" className="break-lab-accent-line" />
    </svg><figcaption>{label}{mode === "compressor" ? " · separata dal comportamento transitorio" : ""}</figcaption>
  </figure>;
}

export function Analyzer({ engine, play }: LabProps) {
  return <section className="break-lab-card">
    <h3>Analizzatore di segnale</h3>
    <p>Osserva il bus interno dopo il compressore di protezione e prima del volume master.</p>
    <div className="break-lab-controls">
      <button type="button" onClick={() => { engine.stop(); void play(() => engine.testSignal("notes")); }}>Analizza una sequenza</button>
      <button type="button" onClick={() => { engine.stop(); void play(() => engine.testSignal("drums")); }}>Analizza le percussioni</button>
      <button type="button" onClick={() => engine.stop()}>Stop</button>
    </div>
    <SignalScope engine={engine} />
  </section>;
}

function SignalScope({ engine }: { engine: MusicAudio }) {
  const [view, setView] = useState<"wave" | "spectrum">("wave");
  const [meter, setMeter] = useState({ rms: 0, peak: 0, clips: 0, reduction: 0 });
  const surface = useRef<HTMLCanvasElement>(null);
  const state = useSyncExternalStore(engine.subscribe, engine.status);
  useEffect(() => {
    const context = engine.context;
    const scope = engine.analyser;
    const canvas = surface.current;
    const draw = canvas?.getContext("2d");
    if (state !== "running" || !context || !scope || !canvas || !draw) return;
    let frame = 0, lastMeter = 0, lastPaint = 0;
    const signal = new Float32Array(scope.fftSize);
    const bins = new Float32Array(scope.frequencyBinCount);
    const width = canvas.width, height = canvas.height;
    const nyquist = context.sampleRate / 2;
    const sample = (now: number) => {
      if (!document.hidden && document.visibilityState === "visible" && now - lastPaint > 32) {
        lastPaint = now;
        scope.getFloatTimeDomainData(signal);
        if (now - lastMeter > 250) { lastMeter = now; setMeter({ ...levels(signal), reduction: engine.gainReduction }); }
        draw.clearRect(0, 0, width, height);
        draw.strokeStyle = "#5c6e70";
        for (const fraction of [0.25, 0.5, 0.75]) {
          draw.beginPath(); draw.moveTo(0, height * fraction); draw.lineTo(width, height * fraction); draw.stroke();
        }
        draw.lineWidth = 2;
        draw.strokeStyle = "#f4b77a";
        draw.beginPath();
        if (view === "wave") {
          for (let x = 0; x < width; x++) {
            const amplitude = signal[Math.floor(x * signal.length / width)]!;
            const y = height * (0.5 - clamp(amplitude, -1, 1) * 0.47);
            if (x === 0) draw.moveTo(x, y); else draw.lineTo(x, y);
          }
        } else {
          scope.getFloatFrequencyData(bins);
          for (let x = 0; x < width; x++) {
            const hz = 20 * (Math.min(nyquist, 20000) / 20) ** (x / width);
            const bin = bins[Math.min(bins.length - 1, Math.round(hz * scope.fftSize / context.sampleRate))]!;
            const y = height * (1 - (clamp(bin, -100, 0) + 100) / 100);
            if (x === 0) draw.moveTo(x, y); else draw.lineTo(x, y);
          }
        }
        draw.stroke();
      }
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [engine, state, view]);
  const meterValue = (n: number) => n > 0 ? `${dbfs(n).toFixed(1)} dBFS` : "−∞ dBFS";
  return <figure className="break-lab-scope">
    <div className="break-lab-controls">
      <button type="button" aria-pressed={view === "wave"} onClick={() => setView("wave")}>Forma d’onda</button>
      <button type="button" aria-pressed={view === "spectrum"} onClick={() => setView("spectrum")}>Spettro FFT</button>
    </div>
    <canvas ref={surface} width={600} height={180} role="img" aria-label={view === "wave" ? "Forma d’onda del bus interno" : "Spettro FFT su asse logaritmico"} />
    <figcaption>{state !== "running" ? "Avvia un segnale per leggere il bus. " : ""}
      Picco: {meterValue(meter.peak)} · RMS: {meterValue(meter.rms)} · Campioni all’unità nella finestra: {meter.clips}
      {meter.reduction < 0 && ` · Riduzione compressore: ${(-meter.reduction).toFixed(1)} dB`}
      {view === "spectrum" && ` · 20 Hz – 20 kHz (log), risoluzione ${((engine.context?.sampleRate ?? 48000) / 2048).toFixed(1)} Hz/bin`}
    </figcaption>
  </figure>;
}

export function MidiLab({ engine, play }: LabProps) {
  const [channel, setChannel] = useState(0);
  const [controller, setController] = useState(74);
  const [target, setTarget] = useState<"cutoff" | "gain" | "q">("cutoff");
  const [synth, setSynth] = useState(defaultSynth);
  const [last, setLast] = useState("Nessun dato ricevuto");
  const [pads, setPads] = useState(10);
  return <section className="break-lab-card">
    <h3>Ingresso MIDI</h3>
    <p>Controlli di riferimento per MPK Mini Plus: prova i tasti sul canale 1 e i pad sul 10. Se il tuo preset è diverso, scegli i canali reali qui.</p>
    <div className="break-lab-grid">
      <Range label="Canale tastiera (0 = tutti)" value={channel} min={0} max={16} onChange={setChannel} />
      <Range label="Canale pad" value={pads} min={1} max={16} onChange={setPads} />
      <Range label="Numero Control Change" value={controller} min={0} max={119} onChange={setController} />
      <label>Parametro<select value={target} onChange={(event) => setTarget(event.target.value as typeof target)}>
        <option value="cutoff">Cutoff</option><option value="gain">Gain</option><option value="q">Risonanza</option>
      </select></label>
    </div>
    <p>Cutoff: {Math.round(synth.cutoff)} Hz · Gain: {synth.gain.toFixed(2)} · Q: {synth.q.toFixed(2)}</p>
    <MidiInput play={play} release={() => engine.releaseAll()} onEvent={(event) => {
      if (event.kind === "cc") {
        setLast(`Canale ${event.channel} · CC ${event.control} · valore ${event.amount}`);
        if (event.control === 120 || event.control === 123) engine.releaseAll();
        if (event.control !== controller || (channel && channel !== event.channel)) return;
        const unit = event.amount / 127;
        setSynth((settings) => ({ ...settings, [target]: target === "cutoff" ? 60 + unit * 11800 : target === "gain" ? 0.05 + unit * 0.95 : 0.1 + unit * 11.9 }));
        return;
      }
      setLast(`Canale ${event.channel} · ${event.kind === "noteon" ? "Note On" : "Note Off"} · ${noteName(event.note)} · velocity ${Math.round(event.velocity * 127)}`);
      const key = `midi-${event.channel}-${event.note}`;
      if (event.kind === "noteoff") { engine.release(key); return; }
      if (event.channel === pads && engine.context) {
        const padsByNote = { 36: "kick", 38: "snare", 39: "clap", 42: "hat", 45: "perc" } as const;
        const drum = padsByNote[event.note as keyof typeof padsByNote];
        if (drum) { engine.drum(drum, engine.context.currentTime, event.velocity); return; }
      }
      if (!channel || event.channel === channel) engine.press(key, event.note, event.velocity, synth);
    }} />
    <p role="status">{last}</p>
    <button type="button" onClick={() => { engine.releaseAll(); setChannel(0); setPads(10); setController(74); setTarget("cutoff"); setSynth(defaultSynth); }}>Ripristina mapping e rilascia note</button>
    <Keyboard engine={engine} play={play} synth={synth} length={17} />
  </section>;
}
