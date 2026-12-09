import { useEffect, useRef, useState } from "react";
import type { CypherTake, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { RequestError, announceMissionChange } from "../../../missions/missionClient";
import { base, formatDate, formatDuration, href, mutate, useData } from "../api";
import { Feedback, Heading, Panel, State, errorText, useAction } from "../ui";
import { envelope, measure, recorderType, type Measures } from "./measure";
import { BreakBeat } from "../flow/BreakBeat";
import "./mic.css";

/** 07.E.9 · THE MIC: registrazione solo su richiesta esplicita, file locali privati, misure verificabili. */
export default function Mic({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id] = rest;
  if (id) return <TakeDetail key={id} id={id} />;
  return <>
    <Heading title="The Mic" intro="Il laboratorio della voce. Il microfono si accende solo quando lo chiedi tu e si spegne appena fermi la registrazione." />
    <Recorder textId={query.get("textId")} sessionId={query.get("sessionId")} />
    <TakeList textId={query.get("textId")} />
  </>;
}

type Phase = "idle" | "asking" | "ready" | "recording" | "review" | "saving";

function Recorder({ textId: initialText, sessionId }: { textId: string | null; sessionId: string | null }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [measures, setMeasures] = useState<Measures | null>(null);
  const [shape, setShape] = useState<Float32Array | null>(null);
  const [title, setTitle] = useState("");
  const [textId, setTextId] = useState(initialText ?? "");
  const [offset, setOffset] = useState(0);
  const texts = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=60`);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const meter = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const action = useAction();

  /** Rilascia sempre le tracce: l'indicatore del microfono del sistema si spegne. */
  function release() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void audio.current?.close().catch(() => undefined);
    audio.current = null;
  }
  useEffect(() => () => { if (recorder.current?.state === "recording") recorder.current.stop(); release(); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => {
    if (phase !== "recording") return;
    const t = window.setInterval(() => setElapsed(Date.now() - started.current), 200);
    return () => window.clearInterval(t);
  }, [phase]);

  async function open(id = device) {
    if (!navigator.mediaDevices?.getUserMedia) { action.setError("Questo browser non consente la registrazione audio."); return; }
    if (!recorderType()) { action.setError("Nessun formato di registrazione supportato da questo browser."); return; }
    setPhase("asking");
    release();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      setDevices(list);
      setDevice(stream.current.getAudioTracks()[0]?.getSettings().deviceId ?? id);
      startMeter();
      setPhase("ready");
    } catch (reason) {
      release();
      setPhase("idle");
      action.setError(reason instanceof DOMException && reason.name === "NotAllowedError" ? "Permesso negato: il microfono resta spento. Puoi riprovare quando vuoi." : `Microfono non disponibile (${reason instanceof Error ? reason.message : "errore"}).`);
    }
  }

  function startMeter() {
    if (!stream.current) return;
    audio.current = new AudioContext();
    const analyser = audio.current.createAnalyser();
    analyser.fftSize = 1024;
    audio.current.createMediaStreamSource(stream.current).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    const draw = () => {
      const canvas = meter.current;
      if (!audio.current || !canvas) return;
      analyser.getFloatTimeDomainData(data);
      const g = canvas.getContext("2d")!;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.strokeStyle = "#d17ba0";
      g.beginPath();
      for (let i = 0; i < data.length; i += 4) {
        const x = (i / data.length) * canvas.width;
        const y = canvas.height / 2 + data[i]! * canvas.height / 2;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      requestAnimationFrame(draw);
    };
    draw();
  }

  function record() {
    if (!stream.current) return;
    chunks.current = [];
    const rec = new MediaRecorder(stream.current, { mimeType: recorderType() });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    rec.onstop = () => void finish(rec.mimeType);
    rec.start(1000);
    recorder.current = rec;
    started.current = Date.now();
    setElapsed(0);
    setPhase("recording");
  }

  async function finish(type: string) {
    release();
    const result = new Blob(chunks.current, { type: type.split(";")[0] });
    setBlob(result);
    setUrl(URL.createObjectURL(result));
    setTitle(`Take ${new Date().toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`);
    setPhase("review");
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(await result.arrayBuffer());
      const samples = decoded.getChannelData(0);
      setMeasures(measure(samples, decoded.sampleRate));
      setShape(envelope(samples));
      void ctx.close();
    } catch { setMeasures({ durationMs: Date.now() - started.current, peak: 0, rmsDb: -200, silence: [], silenceThresholdDb: -45 }); }
  }

  async function save() {
    if (!blob || !measures) return;
    setPhase("saving");
    const meta = { title, textId: textId || null, sessionId, durationMs: measures.durationMs, peak: measures.peak || null, rmsDb: measures.rmsDb > -200 ? measures.rmsDb : null,
      silence: measures.silence, silenceThresholdDb: measures.silenceThresholdDb, offsetMs: offset, notes: "", beatRef: "" };
    try {
      const response = await fetch(`/api${base}/takes`, { method: "POST", headers: { "Content-Type": "application/octet-stream", "x-cypher-take": encodeURIComponent(JSON.stringify(meta)) }, body: blob });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { message?: string }; throw new RequestError(body.message ?? "Salvataggio non riuscito.", response.status, body); }
      const take = await response.json() as CypherTake;
      announceMissionChange();
      discard();
      window.location.hash = href(`mic/${take.id}`);
    } catch (reason) { setPhase("review"); action.setError(errorText(reason)); }
  }

  function discard() { setBlob(null); setMeasures(null); setShape(null); setUrl(""); setPhase("idle"); }

  return <Panel title="Registra" className="cy-recorder">
    {phase === "idle" && <>
      <p>Il microfono è <strong>spento</strong>. Premi il pulsante per chiedere al browser il permesso: nulla viene registrato finché non premi «Registra».</p>
      <button type="button" className="cy-primary" onClick={() => void open()}>Accendi il microfono</button>
    </>}
    {phase === "asking" && <p role="status">In attesa del permesso del browser…</p>}
    {(phase === "ready" || phase === "recording") && <>
      <div className="cy-form__row">
        <label>Ingresso<select value={device} onChange={(e) => { setDevice(e.target.value); void open(e.target.value); }} disabled={phase === "recording"}>{devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microfono ${i + 1}`}</option>)}</select></label>
        <label>Testo collegato<select value={textId} onChange={(e) => setTextId(e.target.value)} disabled={phase === "recording"}><option value="">Nessuno</option>{texts.data?.items.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      </div>
      <canvas ref={meter} className="cy-meter" width={600} height={80} aria-label="Livello del segnale in ingresso" />
      <p className={`cy-rec ${phase === "recording" ? "is-on" : ""}`} role="status">{phase === "recording" ? `● Registrazione in corso · ${formatDuration(elapsed)}` : "Microfono acceso, non sta registrando."}</p>
      <div className="cy-actions">
        {phase === "ready" ? <button type="button" className="cy-primary" onClick={record}>● Registra</button> : <button type="button" className="cy-primary" onClick={() => recorder.current?.stop()}>■ Ferma</button>}
        {phase === "ready" && <button type="button" onClick={() => { release(); setPhase("idle"); }}>Spegni il microfono</button>}
      </div>
    </>}
    {(phase === "review" || phase === "saving") && <>
      <p>Microfono spento. Ascolta la registrazione: viene salvata solo se lo scegli.</p>
      {url && <audio controls src={url} className="cy-audio" />}
      {shape && <Waveform shape={shape} silence={measures?.silence ?? []} durationMs={measures?.durationMs ?? 1} />}
      {measures && <Stats m={measures} />}
      <div className="cy-form__row">
        <label>Titolo<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
        <label>Allineamento manuale (ms)<input type="number" min={-10000} max={10000} value={offset} onChange={(e) => setOffset(Number(e.target.value) || 0)} title="Compensa a mano la latenza: il browser non la espone in modo affidabile" /></label>
      </div>
      <div className="cy-actions">
        <button type="button" className="cy-primary" onClick={() => void save()} disabled={phase === "saving" || !measures}>Salva la take</button>
        <button type="button" onClick={() => { if (window.confirm("Scartare questa registrazione? Non è stata salvata.")) discard(); }}>Scarta</button>
      </div>
      <p className="cy-note">La take resta sul tuo computer, nella cartella privata degli allegati di THE PLAN: non viene inviata a servizi esterni.</p>
    </>}
    <Feedback error={action.error} done={action.done} />
  </Panel>;
}

function Stats({ m }: { m: Pick<Measures, "durationMs" | "peak" | "rmsDb" | "silence" | "silenceThresholdDb"> }) {
  const silent = m.silence.reduce((s, r) => s + r.toMs - r.fromMs, 0);
  return <dl className="cy-stats">
    <div><dt>Durata</dt><dd>{formatDuration(m.durationMs)}</dd></div>
    <div><dt>Picco</dt><dd>{m.peak ? `${(20 * Math.log10(m.peak)).toFixed(1)} dBFS` : "—"}{m.peak >= 0.99 ? " · possibile clipping" : ""}</dd></div>
    <div><dt>RMS</dt><dd>{m.rmsDb > -200 ? `${m.rmsDb} dBFS` : "—"}</dd></div>
    <div><dt>Silenzi</dt><dd>{m.silence.length} ({(silent / 1000).toFixed(1)} s) sotto {m.silenceThresholdDb} dBFS</dd></div>
  </dl>;
}

function Waveform({ shape, silence, durationMs }: { shape: Float32Array; silence: { fromMs: number; toMs: number }[]; durationMs: number }) {
  const w = shape.length;
  return <svg className="cy-wave" viewBox={`0 0 ${w} 100`} preserveAspectRatio="none" role="img" aria-label="Forma d'onda, con i silenzi evidenziati">
    {silence.map((s, i) => <rect key={i} x={(s.fromMs / durationMs) * w} width={((s.toMs - s.fromMs) / durationMs) * w} y={0} height={100} className="cy-wave__silence" />)}
    <path d={Array.from(shape, (v, i) => `M${i} ${50 - v * 48}V${50 + v * 48}`).join("")} className="cy-wave__line" />
  </svg>;
}

function TakeList({ textId }: { textId: string | null }) {
  const [fav, setFav] = useState(false);
  const { data, loading, error } = useData<{ items: CypherTake[] }>(`${base}/takes?${new URLSearchParams({ ...(textId ? { textId } : {}), ...(fav ? { favorite: "true" } : {}) })}`);
  return <Panel title="Le tue take" actions={<label style={{ display: "flex", gap: ".35rem", alignItems: "center" }}><input type="checkbox" checked={fav} onChange={() => setFav(!fav)} />Solo preferite</label>}>
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna registrazione salvata." : false}>
      <ul className="cy-rows">{data?.items.map((t) => <li key={t.id}><a href={href(`mic/${t.id}`)}>{t.favorite ? "★ " : ""}{t.title}</a><span>{formatDuration(t.durationMs)} · {formatDate(t.createdAt)}</span></li>)}</ul>
    </State>
  </Panel>;
}

function TakeDetail({ id }: { id: string }) {
  const loaded = useData<CypherTake>(`${base}/takes/${id}`);
  const [take, setTake] = useState<CypherTake | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const action = useAction();
  const [seen, setSeen] = useState<CypherTake | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) { setSeen(loaded.data); setTake(loaded.data); }
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!take) return <p className="cy-state" role="status">Caricamento…</p>;
  const update = async (patch: Partial<CypherTake> & { archived?: boolean }) => { const t = await action.run(() => mutate<CypherTake>(`${base}/takes/${id}`, "PATCH", { expectedVersion: take.version, ...patch }), "Salvato."); if (t) setTake(t); };
  async function remove() {
    const result = await action.run(() => mutate<{ deleted?: boolean }>(`${base}/takes/${id}/delete`, "POST", { confirmTitle: confirm }));
    if (result) window.location.hash = href("mic");
  }
  return <>
    <Heading title={take.title} intro={`${formatDate(take.createdAt)} · ${take.mime} · ${(take.bytes / 1024 / 1024).toFixed(2)} MB`}>
      <a href={href("mic")}>← The Mic</a>
      {take.textId && <a href={href(`pen/${take.textId}`, { mode: "performance" })}>Testo</a>}
    </Heading>
    <Panel>
      <audio controls preload="metadata" src={`/api${base}/takes/${id}/audio`} className="cy-audio" />
      <Stats m={{ durationMs: take.durationMs, peak: take.peak ?? 0, rmsDb: take.rmsDb ?? -200, silence: take.silence, silenceThresholdDb: take.silenceThresholdDb ?? -45 }} />
      {take.textVersion && <p className="cy-note">Registrata sulla versione {take.textVersion} del testo.</p>}
    </Panel>
    <Panel title="Dettagli">
      <MetaForm take={take} onSave={update} busy={action.busy} />
      <Feedback error={action.error} done={action.done} />
    </Panel>
    <Panel title="Archivio ed eliminazione">
      <div className="cy-actions">
        <button type="button" onClick={() => void update({ archived: !take.archivedAt })}>{take.archivedAt ? "Ripristina" : "Archivia"}</button>
        {confirm === null && take.archivedAt && <button type="button" onClick={() => setConfirm("")}>Elimina definitivamente…</button>}
      </div>
      {!take.archivedAt && <p className="cy-note">Per eliminarla definitivamente, archiviala prima: è un passaggio in due tempi.</p>}
      {confirm !== null && <form className="cy-form" onSubmit={(e) => { e.preventDefault(); void remove(); }}>
        <p>L'eliminazione cancella il file audio e non si può annullare. Per confermare ridigita il titolo: <strong>{take.title}</strong></p>
        <label>Titolo<input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus /></label>
        <div className="cy-actions"><button type="submit" disabled={confirm !== take.title || action.busy}>Elimina la take</button><button type="button" onClick={() => setConfirm(null)}>Annulla</button></div>
      </form>}
    </Panel>
  </>;
}

function MetaForm({ take, onSave, busy }: { take: CypherTake; onSave: (p: Partial<CypherTake>) => Promise<void>; busy: boolean }) {
  const [title, setTitle] = useState(take.title);
  const [notes, setNotes] = useState(take.notes);
  const [beatRef, setBeatRef] = useState(take.beatRef);
  const [offset, setOffset] = useState(take.offsetMs);
  return <form className="cy-form" onSubmit={(e) => { e.preventDefault(); void onSave({ title, notes, beatRef, offsetMs: offset }); }}>
    <div className="cy-form__row">
      <label>Titolo<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} /></label>
      <label>Strumentale<input value={beatRef} onChange={(e) => setBeatRef(e.target.value)} /></label>
      <label>Allineamento (ms)<input type="number" value={offset} min={-10000} max={10000} onChange={(e) => setOffset(Number(e.target.value) || 0)} /></label>
    </div>
    <BreakBeat value={beatRef} onChange={setBeatRef} />
    <label>Note sulla performance<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
    <div className="cy-actions"><button type="submit" className="cy-primary" disabled={busy}>Salva</button>
      <button type="button" aria-pressed={take.favorite} onClick={() => void onSave({ favorite: !take.favorite })}>{take.favorite ? "★ Preferita" : "☆ Preferita"}</button></div>
  </form>;
}
