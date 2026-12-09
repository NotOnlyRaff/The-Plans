import { useEffect, useMemo, useRef, useState } from "react";
import type { CypherFlow, CypherFlowCell, CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { analyzeWord } from "../lang/phonetics";
import { base, formatDate, href, mutate, request, useData } from "../api";
import { Feedback, Heading, Panel, State, errorText, useAction } from "../ui";
import { Metronome, type BeatSource } from "./beat";
import { BreakBeat } from "./BreakBeat";
import "./flow.css";

/** 07.E.6 · THE FLOW: griglia ritmica delle sillabe, variazioni e metronomo locale. */
export default function Flow({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id] = rest;
  if (id) return <Editor key={id} id={id} />;
  return <Pick textId={query.get("text")} />;
}

function Pick({ textId }: { textId: string | null }) {
  const texts = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=60`);
  const flows = useData<{ items: CypherFlow[] }>(textId ? `${base}/texts/${textId}/flows` : null);
  const action = useAction();
  async function create() {
    const flow = await action.run(() => mutate<CypherFlow>(`${base}/flows`, "POST", { textId, name: "Interpretazione 1" }));
    if (flow) window.location.hash = href(`flow/${flow.id}`);
  }
  return <>
    <Heading title="The Flow" intro="Come cadono le sillabe sul tempo: posizioni, accenti, pause, double time. Più interpretazioni dello stesso testo, confrontabili." />
    <Panel title="Testo">
      <label>Scegli un testo<select value={textId ?? ""} onChange={(e) => { window.location.hash = href("flow", { text: e.target.value || undefined }); }}>
        <option value="">—</option>{texts.data?.items.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
    </Panel>
    {textId && <Panel title="Interpretazioni" actions={<button type="button" className="cy-primary" onClick={() => void create()} disabled={action.busy}>Nuova interpretazione</button>}>
      <State loading={flows.loading} error={flows.error} empty={flows.data?.items.length === 0 ? "Nessuna interpretazione per questo testo." : false}>
        <ul className="cy-rows">{flows.data?.items.map((f) => <li key={f.id}><a href={href(`flow/${f.id}`)}>{f.name}</a><span>{f.bpm} BPM · {f.bars} battute · {f.cells.length} sillabe · {formatDate(f.updatedAt)}</span></li>)}</ul>
      </State>
      <Feedback error={action.error} done={action.done} />
    </Panel>}
  </>;
}

/** Sillabe di una riga (stima del motore; correggibili a mano nella cella). */
function syllablesOf(line: string) {
  return line.split(/\s+/u).map((w) => w.replace(/[^\p{L}'’]/gu, "")).filter(Boolean).flatMap((w) => analyzeWord(w).syllables.map((s) => s.text));
}

function Editor({ id }: { id: string }) {
  const loaded = useData<CypherFlow>(`${base}/flows/${id}`);
  const [flow, setFlow] = useState<CypherFlow | null>(null);
  const [text, setText] = useState<CypherText | null>(null);
  const [dirty, setDirty] = useState(false);
  const [cursor, setCursor] = useState<{ bar: number; step: number } | null>(null);
  const [lineId, setLineId] = useState("");
  const [playing, setPlaying] = useState(-1);
  const beat = useRef<BeatSource | null>(null);
  const action = useAction();
  const [seen, setSeen] = useState<CypherFlow | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) { setSeen(loaded.data); if (!dirty) setFlow(loaded.data); }
  useEffect(() => { if (flow?.textId && !text) void request<CypherText>(`${base}/texts/${flow.textId}`).then(setText, () => undefined); }, [flow?.textId, text]);
  useEffect(() => () => beat.current?.stop(), []);
  const lines = useMemo(() => text?.sections.flatMap((s) => s.lines.map((l, i) => ({ id: `${s.id}:${i}`, text: l }))).filter((l) => l.text.trim()) ?? [], [text]);
  if (loaded.error) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!flow) return <p className="cy-state" role="status">Caricamento…</p>;
  const steps = flow.beatsPerBar * flow.stepsPerBeat;
  const change = (patch: Partial<CypherFlow>) => { setFlow({ ...flow, ...patch }); setDirty(true); };
  const cellAt = (bar: number, step: number) => flow.cells.find((c) => c.bar === bar && c.step === step);
  const setCell = (bar: number, step: number, patch: Partial<CypherFlowCell> | null) => {
    const others = flow.cells.filter((c) => !(c.bar === bar && c.step === step));
    const current = cellAt(bar, step) ?? { bar, step, syllable: "", lineId: "", accent: false, pause: false };
    change({ cells: patch === null ? others : [...others, { ...current, ...patch }].sort((a, b) => a.bar - b.bar || a.step - b.step) });
  };
  /** Distribuisce le sillabe di una riga dalla cella scelta, una per suddivisione (poi si sposta a mano). */
  function placeLine() {
    const line = lines.find((l) => l.id === lineId);
    if (!line) return;
    const start = cursor ?? { bar: 0, step: 0 };
    let pos = start.bar * steps + start.step;
    const placed: CypherFlowCell[] = [];
    for (const syllable of syllablesOf(line.text)) {
      if (pos >= flow!.bars * steps) break;
      placed.push({ bar: Math.floor(pos / steps), step: pos % steps, syllable, lineId: line.id, accent: false, pause: false });
      pos += 1;
    }
    const taken = new Set(placed.map((c) => `${c.bar}:${c.step}`));
    change({ cells: [...flow!.cells.filter((c) => !taken.has(`${c.bar}:${c.step}`)), ...placed].sort((a, b) => a.bar - b.bar || a.step - b.step), lineIds: [...new Set([...flow!.lineIds, line.id])] });
  }
  async function save() {
    const saved = await action.run(() => mutate<CypherFlow>(`${base}/flows/${id}`, "PATCH", { expectedVersion: flow!.version, name: flow!.name, bpm: flow!.bpm, beatsPerBar: flow!.beatsPerBar, stepsPerBeat: flow!.stepsPerBeat, bars: flow!.bars, cells: flow!.cells, lineIds: flow!.lineIds, notes: flow!.notes, beatRef: flow!.beatRef }), "Interpretazione salvata.");
    if (saved) { setFlow(saved); setDirty(false); }
  }
  async function variation() {
    if (dirty) await save();
    const copy = await action.run(() => mutate<CypherFlow>(`${base}/flows/${id}/duplicate`, "POST", {}));
    if (copy) window.location.hash = href(`flow/${copy.id}`);
  }
  function toggle() {
    if (playing >= 0) { beat.current?.stop(); setPlaying(-1); return; }
    try {
      beat.current = new Metronome();
      beat.current.start({ bpm: flow!.bpm, beatsPerBar: flow!.beatsPerBar, stepsPerBeat: flow!.stepsPerBeat, onStep: (s) => setPlaying(s % (flow!.bars * steps)) });
      setPlaying(0);
    } catch (reason) { action.setError(errorText(reason)); }
  }
  const sel = cursor ? cellAt(cursor.bar, cursor.step) : undefined;
  return <>
    <Heading title={flow.name} intro={text ? `Testo: ${text.title}${flow.textVersion && text.version !== flow.textVersion ? ` · il testo è cambiato dalla versione ${flow.textVersion}` : ""}` : undefined}>
      <a href={href("flow", { text: flow.textId })}>← Interpretazioni</a>
      <button type="button" onClick={toggle} aria-pressed={playing >= 0}>{playing >= 0 ? "Ferma" : "▶ Metronomo"}</button>
      <button type="button" onClick={() => void variation()}>Crea variazione</button>
      <button type="button" className="cy-primary" onClick={() => void save()} disabled={!dirty || action.busy}>{dirty ? "Salva" : "Salvato"}</button>
    </Heading>
    <Feedback error={action.error} done={action.done} />
    <Panel>
      <div className="cy-form__row">
        <label>Nome<input value={flow.name} onChange={(e) => change({ name: e.target.value })} maxLength={120} /></label>
        <label>BPM<input type="number" min={20} max={300} value={flow.bpm} onChange={(e) => change({ bpm: Number(e.target.value) || 90 })} /></label>
        <label>Movimenti<input type="number" min={1} max={12} value={flow.beatsPerBar} onChange={(e) => change({ beatsPerBar: Math.max(1, Math.min(12, Number(e.target.value) || 4)) })} /></label>
        <label>Suddivisioni<select value={flow.stepsPerBeat} onChange={(e) => change({ stepsPerBeat: Number(e.target.value) })}><option value={2}>crome (2)</option><option value={3}>terzine (3)</option><option value={4}>semicrome (4)</option><option value={6}>sestine (6)</option><option value={8}>biscrome (8)</option></select></label>
        <label>Battute<input type="number" min={1} max={64} value={flow.bars} onChange={(e) => change({ bars: Math.max(1, Math.min(64, Number(e.target.value) || 4)) })} /></label>
        <label>Strumentale<input value={flow.beatRef} onChange={(e) => change({ beatRef: e.target.value })} placeholder="riferimento testuale" /></label>
      </div>
      <BreakBeat value={flow.beatRef} onChange={(beatRef) => change({ beatRef })} />
      <p className="cy-note">La griglia segue il metronomo locale. Una versione di THE BREAK con file audio si può ascoltare separatamente.</p>
    </Panel>
    <Panel title="Colloca una riga">
      <div className="cy-form__row">
        <label>Riga<select value={lineId} onChange={(e) => setLineId(e.target.value)}><option value="">Scegli…</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.text.slice(0, 60)}</option>)}</select></label>
        <div style={{ alignSelf: "end" }}><button type="button" onClick={placeLine} disabled={!lineId}>Distribuisci da {cursor ? `battuta ${cursor.bar + 1}, ${cursor.step + 1}` : "inizio"}</button></div>
      </div>
      {lineId && <p className="cy-meta">Sillabe stimate: {syllablesOf(lines.find((l) => l.id === lineId)?.text ?? "").join(" · ")}</p>}
    </Panel>
    <div className="cy-flow" role="grid" aria-label="Griglia del flow" style={{ ["--steps" as string]: steps }}>
      {Array.from({ length: flow.bars }, (_, bar) => <div key={bar} role="row" className="cy-flow__bar">
        <span className="cy-flow__n" role="rowheader">{bar + 1}</span>
        {Array.from({ length: steps }, (_, step) => {
          const c = cellAt(bar, step);
          const isSel = cursor?.bar === bar && cursor.step === step;
          return <button key={step} type="button" role="gridcell" aria-selected={isSel}
            className={`cy-flow__cell ${step % flow.stepsPerBeat === 0 ? "is-beat" : ""} ${c?.accent ? "is-accent" : ""} ${c?.pause ? "is-pause" : ""} ${playing === bar * steps + step ? "is-now" : ""}`}
            aria-label={`Battuta ${bar + 1}, posizione ${step + 1}${c ? `: ${c.pause ? "pausa" : c.syllable}${c.accent ? ", accentata" : ""}` : ", vuota"}`}
            onClick={() => setCursor({ bar, step })}>{c?.pause ? "—" : c?.syllable ?? ""}</button>;
        })}
      </div>)}
    </div>
    {cursor && <Panel title={`Battuta ${cursor.bar + 1} · posizione ${cursor.step + 1}`}>
      <div className="cy-actions">
        <label>Sillaba<input value={sel?.syllable ?? ""} maxLength={20} onChange={(e) => setCell(cursor.bar, cursor.step, { syllable: e.target.value, pause: false })} /></label>
        <button type="button" aria-pressed={Boolean(sel?.accent)} onClick={() => setCell(cursor.bar, cursor.step, { accent: !sel?.accent })}>Accento</button>
        <button type="button" aria-pressed={Boolean(sel?.pause)} onClick={() => setCell(cursor.bar, cursor.step, { pause: !sel?.pause, syllable: "" })}>Pausa</button>
        <button type="button" onClick={() => setCell(cursor.bar, cursor.step, null)} disabled={!sel}>Svuota</button>
      </div>
    </Panel>}
    <Panel title="Note sull'interpretazione"><textarea rows={3} aria-label="Note" value={flow.notes} onChange={(e) => change({ notes: e.target.value })} /></Panel>
  </>;
}
