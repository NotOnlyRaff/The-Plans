import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AssetControls, numberOr, Range, type LabAsset, type LabProps } from "./labShared";
import { clamp, waveformPeaks } from "./music";
import { MidiInput } from "./midi";

export type UploadSample = (file: File, title: string, provenance: string) => Promise<{ id: string }>;
type Chop = { label: string; from: number; to: number };
type SampleBuffer = { file?: File; buffer: AudioBuffer; name: string };
type Playing = { started: number; duration: number; from: number; to: number; reverse: boolean; loop: boolean; stop: () => void };
const limitBytes = 24 * 1024 * 1024;
const audioTypes = /\.(?:wav|mp3|ogg|opus|flac|m4a|aif|aiff|aac|webm)$/iu;
const rightsOptions = ["Non verificati", "Creazione propria", "Autorizzazione documentata", "Licenza annotata", "Da usare solo per la dimostrazione locale"];

export function Sample({ engine, play, assets, onSave, onUploadSample, assetUrl }: LabProps & {
  onUploadSample?: UploadSample; assetUrl?: (id: string) => string;
}) {
  const [sample, setSample] = useState<SampleBuffer>();
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const [chops, setChops] = useState<Chop[]>([]);
  const [assetId, setAssetId] = useState("");
  const [fileName, setFileName] = useState("");
  const [savedDuration, setSavedDuration] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [semitones, setSemitones] = useState(0);
  const [gain, setGain] = useState(0.7);
  const [fadeIn, setFadeIn] = useState(0.015);
  const [fadeOut, setFadeOut] = useState(0.025);
  const [loop, setLoop] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [provenance, setProvenance] = useState("");
  const [author, setAuthor] = useState("");
  const [rights, setRights] = useState(rightsOptions[0]!);
  const [project, setProject] = useState("");
  const [attach, setAttach] = useState(false);
  const [playhead, setPlayhead] = useState<number>();
  const [playing, setPlaying] = useState<Playing>();
  const [showMidi, setShowMidi] = useState(false);
  const [firstPad, setFirstPad] = useState(36);
  const current = useRef<Playing | undefined>(undefined);
  const epoch = useRef(0);

  const duration = sample?.buffer.duration ?? savedDuration;
  const viewFrom = zoom ? from : 0;
  const viewTo = zoom ? to : duration;
  const shape = useMemo(() => sample ? waveformPeaks(sample.buffer.getChannelData(0), 340,
    viewFrom * sample.buffer.sampleRate, viewTo * sample.buffer.sampleRate) : [], [sample, viewFrom, viewTo]);

  function stop() {
    current.current?.stop();
    current.current = undefined;
    engine.stop();
    setPlaying(undefined);
    setPlayhead(undefined);
  }

  useEffect(() => () => { epoch.current++; current.current?.stop(); }, []);

  useEffect(() => {
    if (!playing) return;
    let handle = 0;
    const frame = () => {
      const now = engine.context?.currentTime ?? 0;
      const elapsed = Math.max(0, now - playing.started);
      if (!playing.loop && elapsed >= playing.duration) { setPlaying(undefined); setPlayhead(undefined); return; }
      const fraction = (elapsed / playing.duration) % 1;
      setPlayhead(playing.from + (playing.to - playing.from) * (playing.reverse ? 1 - fraction : fraction));
      handle = requestAnimationFrame(frame);
    };
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [engine, playing]);

  useEffect(() => {
    const hidden = () => {
      if (!document.hidden) return;
      current.current?.stop();
      current.current = undefined;
      setPlaying(undefined);
      setPlayhead(undefined);
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);

  async function pick(file: File) {
    const pass = ++epoch.current;
    const restoring = !!fileName && fileName === file.name && !sample;
    const previousAsset = restoring ? assetId : "";
    stop();
    setIssue("");
    if ((!audioTypes.test(file.name) && !file.type.startsWith("audio/")) || !file.size || file.size > limitBytes) {
      setIssue("Seleziona un file audio non vuoto di massimo 24 MiB.");
      return;
    }
    setLoading(true);
    try {
      const buffer = await engine.decode(await file.arrayBuffer());
      if (pass !== epoch.current) return;
      if (buffer.duration < 0.02) throw new Error("Il file deve durare almeno 20 ms.");
      setSample({ buffer, file, name: file.name });
      setFileName(file.name);
      setSavedDuration(buffer.duration);
      setAssetId(previousAsset);
      if (restoring) {
        setChops((items) => items.map((item) => boundChop(item, buffer.duration)));
        setFrom((value) => clamp(value, 0, buffer.duration - 0.02));
        setTo((value) => clamp(value || buffer.duration, 0.02, buffer.duration));
      } else {
        setChops([]);
        setFrom(0);
        setTo(buffer.duration);
      }
    } catch (reason) { if (pass === epoch.current) setIssue(reason instanceof Error && !/decode/iu.test(reason.message) ? reason.message : "Il browser non riesce a decodificare questo formato."); }
    finally { if (pass === epoch.current) setLoading(false); }
  }

  async function fetchSource() {
    if (!assetId || !assetUrl) return;
    const pass = ++epoch.current;
    setIssue("");
    setLoading(true);
    try {
      const path = new URL(assetUrl(assetId), window.location.href);
      if (path.origin !== window.location.origin || !path.pathname.startsWith("/api/world/break/audio/")) throw new Error("Percorso della sorgente locale non valido.");
      const response = await fetch(path);
      if (!response.ok) throw new Error("File locale non disponibile.");
      const declared = Number(response.headers.get("Content-Length"));
      if (declared > limitBytes) throw new Error("Il file locale supera i 24 MiB.");
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > limitBytes) throw new Error("Il file locale supera i 24 MiB.");
      const buffer = await engine.decode(bytes);
      if (pass === epoch.current) {
        setSample({ buffer, name: fileName || "Campione archiviato" });
        setSavedDuration(buffer.duration);
        setChops((items) => items.map((item) => boundChop(item, buffer.duration)));
        setFrom(0);
        setTo(buffer.duration);
      }
    } catch (reason) { if (pass === epoch.current) setIssue(reason instanceof Error ? reason.message : "Impossibile leggere il file locale."); }
    finally { if (pass === epoch.current) setLoading(false); }
  }

  function sound(region: Chop, useLoop = loop, velocity = 1, midi = false) {
    if (!sample) return;
    if (midi) {
      if (engine.context?.state !== "running") return;
    } else stop();
    const run = (context: AudioContext) => {
      const selection = boundChop(region, sample.buffer.duration);
      const slice = reverse ? reversed(context, sample.buffer, selection.from, selection.to) : sample.buffer;
      if (midi) current.current?.stop();
      const next = engine.sample(slice, reverse ? 0 : selection.from, reverse ? slice.duration : selection.to,
        { semitones, gain: gain * velocity, fadeIn, fadeOut, loop: useLoop });
      if (next) {
        const playback = { ...next, from: selection.from, to: selection.to, reverse, loop: useLoop };
        current.current = playback;
        setPlaying(playback);
      }
    };
    if (midi && engine.context) run(engine.context);
    else void play(run);
  }

  function load({ data }: LabAsset) {
    epoch.current++;
    stop();
    setLoading(false);
    setSample(undefined);
    setIssue("");
    const restoredDuration = numberOr(data.duration, 0, 0, 120);
    setSavedDuration(restoredDuration);
    setFileName(typeof data.fileName === "string" ? data.fileName.slice(0, 200) : "");
    setAssetId(typeof data.assetId === "string" ? data.assetId : "");
    setAttach(false);
    setFrom(0);
    setTo(restoredDuration);
    const source = Array.isArray(data.chops) ? data.chops : [];
    setChops(source.slice(0, 8).flatMap((raw): Chop[] => {
      if (!raw || typeof raw !== "object") return [];
      const value = raw as Record<string, unknown>;
      return [boundChop({ label: typeof value.label === "string" ? value.label.slice(0, 30) : "Chop", from: numberOr(value.from, 0, 0, 120),
        to: numberOr(value.to, restoredDuration, 0, 120) }, restoredDuration)];
    }));
    setSemitones(numberOr(data.semitones, 0, -24, 24));
    setGain(numberOr(data.gain, 0.7, 0.05, 1.25));
    setFadeIn(numberOr(data.fadeIn, 0.015, 0, 0.4));
    setFadeOut(numberOr(data.fadeOut, 0.025, 0, 0.4));
    setLoop(data.loop === true);
    setReverse(data.reverse === true);
    setProvenance(typeof data.provenance === "string" ? data.provenance : "");
    setRights(typeof data.rights === "string" ? data.rights : rightsOptions[0]!);
    setAuthor(typeof data.author === "string" ? data.author : "");
    setProject(typeof data.project === "string" ? data.project : "");
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (chops.length >= 8 || !sample) return;
    const form = event.currentTarget;
    const label = String(new FormData(form).get("chop") ?? "").trim() || `Chop ${chops.length + 1}`;
    setChops((items) => [...items, boundChop({ label, from, to }, duration)]);
    form.reset();
  }

  return <section className="break-lab-card">
    <h3>Campionamento</h3>
    <p>La forma d’onda viene analizzata nel browser. Conservare il file nella tua installazione locale richiede un salvataggio esplicito.</p>
    <div className="break-lab-controls">
      <label>Scegli audio<input type="file" accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aiff" disabled={loading}
        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void pick(file); }} /></label>
      {assetId && assetUrl && !sample && <button type="button" disabled={loading} onClick={() => void fetchSource()}>Carica sorgente archiviata</button>}
      {fileName && <span>{fileName}{duration > 0 && ` · ${duration.toFixed(2)} s`}</span>}
    </div>
    {loading && <p role="status">Decodifica del file…</p>}
    {issue && <p role="alert">{issue}</p>}
    {(sample || !!chops.length || !!fileName) && <>
      {sample ? <>
        <figure className="break-lab-score">
          <svg role="img" aria-label="Forma d’onda del primo canale" viewBox="0 0 680 140">
            <rect x={680 * (from - viewFrom) / Math.max(0.01, viewTo - viewFrom)}
              width={680 * (to - from) / Math.max(0.01, viewTo - viewFrom)} y={0} height={140} className="break-lab-sample-clip" />
            <line x1={0} x2={680} y1={70} y2={70} />
            {shape.map(([low, high], index) => <line key={index} x1={index * 2} x2={index * 2} y1={70 - 60 * high} y2={70 - 60 * low} />)}
            {chops.filter((item) => item.from >= viewFrom && item.from <= viewTo).map((item, index) => {
              const x = 680 * (item.from - viewFrom) / Math.max(0.01, viewTo - viewFrom);
              return <line key={index} x1={x} x2={x} y1={0} y2={140} className="break-lab-sample-marker" />;
            })}
            {playhead !== undefined && playhead >= viewFrom && playhead <= viewTo && <line
              x1={680 * (playhead - viewFrom) / Math.max(0.01, viewTo - viewFrom)}
              x2={680 * (playhead - viewFrom) / Math.max(0.01, viewTo - viewFrom)} y1={0} y2={140} className="break-lab-playhead" />}
          </svg>
          <figcaption>{viewFrom.toFixed(2)} s – {viewTo.toFixed(2)} s{playhead !== undefined && ` · posizione ${playhead.toFixed(2)} s`}</figcaption>
        </figure>
        <div className="break-lab-grid">
          <Range label="Inizio selezione" min={0} max={Math.max(0, to - 0.02)} step={0.01} unit=" s" value={from} onChange={setFrom} />
          <Range label="Fine selezione" min={Math.min(duration, from + 0.02)} max={duration} step={0.01} unit=" s" value={to} onChange={setTo} />
          <Range label="Repitch" min={-24} max={24} unit=" st" value={semitones} onChange={setSemitones} />
          <Range label="Gain relativo" min={0.05} max={1.25} step={0.05} value={gain} onChange={setGain} />
          <Range label="Fade in" min={0} max={0.4} step={0.005} unit=" s" value={fadeIn} onChange={setFadeIn} />
          <Range label="Fade out" min={0} max={0.4} step={0.005} unit=" s" value={fadeOut} onChange={setFadeOut} />
        </div>
        <div className="break-lab-controls">
          <label><input type="checkbox" checked={zoom} onChange={(event) => setZoom(event.target.checked)} /> Zoom sulla selezione</label>
          <label><input type="checkbox" checked={reverse} onChange={(event) => { stop(); setReverse(event.target.checked); }} /> Reverse</label>
          <label><input type="checkbox" checked={loop} onChange={(event) => { stop(); setLoop(event.target.checked); }} /> Loop</label>
          <button type="button" onClick={() => sound({ label: "", from, to })}>Suona selezione</button>
          <button type="button" onClick={stop}>Ferma campione</button>
        </div>
        <p className="break-lab-note">Repitch cambia velocità e altezza insieme. I fade si applicano ai frammenti non ripetuti. Il file originale resta intatto.</p>
        <form className="break-lab-controls" onSubmit={add}>
          <label>Nome del chop<input name="chop" maxLength={30} placeholder={`Chop ${chops.length + 1}`} /></label>
          <button type="submit" disabled={chops.length >= 8}>Assegna selezione al prossimo pad</button>
        </form>
      </> : <p>Carica la sorgente o scegli il file corrispondente per suonare i pad.</p>}
      <ol className="break-lab-chops">{chops.map((item, index) => <li key={index}>
        <button type="button" disabled={!sample} onClick={() => sound(item, false)}>Pad {index + 1}: {item.label}</button>
        <span>{item.from.toFixed(2)} – {item.to.toFixed(2)} s</span>
        <button type="button" onClick={() => { setFrom(item.from); setTo(item.to); }}>Seleziona</button>
        <button type="button" disabled={!sample} onClick={() => setChops((list) => list.map((row, position) => position === index ? boundChop({ ...item, from, to }, duration) : row))}>Usa estremi correnti</button>
        <button type="button" onClick={() => setChops((list) => list.filter((_, n) => n !== index))}>Rimuovi</button>
      </li>)}</ol>
      <details onToggle={(event) => setShowMidi(event.currentTarget.open)}><summary>Pad MIDI</summary>
        {showMidi && <>
          <Range label="Nota del primo pad" min={0} max={120} value={firstPad} onChange={setFirstPad} />
          <MidiInput play={play} release={stop} onEvent={(event) => {
            if (event.kind !== "noteon") return;
            const chop = chops[event.note - firstPad];
            if (chop) sound(chop, false, event.velocity, true);
          }} />
        </>}
      </details>
      <div className="break-lab-grid">
        <label>Provenienza<input maxLength={120} value={provenance} onChange={(event) => setProvenance(event.target.value)} /></label>
        <label>Autore o brano<input maxLength={120} value={author} onChange={(event) => setAuthor(event.target.value)} /></label>
        <label>Stato dei diritti<select value={rights} onChange={(event) => setRights(event.target.value)}>
          {rightsOptions.map((option) => <option key={option}>{option}</option>)}
        </select></label>
        <label>Riferimento progetto<input maxLength={100} value={project} onChange={(event) => setProject(event.target.value)} /></label>
      </div>
    </>}
    <AssetControls label="Nome del preset" kind="sample" assets={assets} onSave={sample || fileName ? onSave : undefined} onLoad={load} data={async () => {
      let linked = assetId;
      if (!linked && attach && sample?.file && onUploadSample) {
        if (!provenance.trim()) throw new Error("Indica la provenienza del file prima di conservarlo.");
        const info = await onUploadSample(sample.file, sample.name, `${provenance.trim()} · ${rights}`);
        linked = info.id;
        setAssetId(linked);
      }
      return { ...(linked ? { assetId: linked } : {}), fileName, duration, provenance, rights, author, project, semitones, gain, fadeIn, fadeOut, loop, reverse, chops };
    }}>{sample?.file && onUploadSample && !assetId && <label><input type="checkbox" checked={attach} onChange={(event) => setAttach(event.target.checked)} /> Conserva anche il file locale</label>}</AssetControls>
  </section>;
}

function boundChop(chop: Chop, duration: number) {
  const from = clamp(chop.from, 0, Math.max(0, duration - 0.02));
  return { ...chop, from, to: clamp(chop.to, Math.min(from + 0.02, duration), duration) };
}

function reversed(context: BaseAudioContext, input: AudioBuffer, from: number, to: number) {
  const start = Math.floor(from * input.sampleRate);
  const end = Math.min(input.length, Math.ceil(to * input.sampleRate));
  const size = Math.max(1, end - start);
  const result = context.createBuffer(input.numberOfChannels, size, input.sampleRate);
  for (let channel = 0; channel < input.numberOfChannels; channel++) {
    const source = input.getChannelData(channel), target = result.getChannelData(channel);
    for (let index = 0; index < size; index++) target[index] = source[end - index - 1] ?? 0;
  }
  return result;
}
