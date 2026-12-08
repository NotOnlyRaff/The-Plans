import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CypherAnnotation } from "@the-plan/contracts/world-cypher";
import { analyzeText, type Family, type LineAnalysis, type TextAnalysis } from "../lang/analyze";
import { analyzeWord, registerStressForms, type WordAnalysis } from "../lang/phonetics";
import { rhymeKindLabels } from "../lang/rhyme";
import { figureHypotheses, type FigureHypothesis } from "../lang/rhetoric";
import { base, href, request } from "../api";
import { Feedback, useAction } from "../ui";
import { Sheet, type EditorApi } from "./Editor";

/** Carica una volta le forme accentate del corpus (chunk separato) e quelle del Lessico personale. */
let formsReady: Promise<void> | null = null;
function loadForms() {
  formsReady ??= Promise.all([
    import("../lang/corpus").then(({ corpusWords }) => registerStressForms(corpusWords().map((w) => w.word))),
    request<{ items: { details: { stressForm?: string } }[] }>(`${base}/records/lexeme?limit=200`).then((r) => registerStressForms(r.items.map((i) => i.details.stressForm ?? "").filter(Boolean))).catch(() => undefined),
  ]).then(() => undefined);
  return formsReady;
}

const endingLabel = { tronca: "tronca", piana: "piana", sdrucciola: "sdrucciola", bisdrucciola: "bisdrucciola" } as const;

/**
 * Analysis Mode: la logica è deterministica (../lang) e separata dal rendering. Il testo resta modificabile a sinistra;
 * a destra l'analisi si aggiorna dopo una breve pausa (valore differito + cache delle parole). Ogni stima lo dichiara.
 */
export default function Analysis({ api }: { api: EditorApi }) {
  const [ready, setReady] = useState(false);
  const [filters, setFilters] = useState({ rima: true, assonanza: true, manuale: true, internal: true });
  const [selected, setSelected] = useState<{ lineId: string; token: number } | null>(null);
  useEffect(() => { void loadForms().then(() => setReady(true)); }, []);
  const sections = useDeferredValue(api.draft.sections);
  const overrides = api.draft.overrides;
  const analysis = useMemo(() => analyzeText(sections.map((s) => ({ id: s.id, lines: s.lines })), overrides), [sections, overrides, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const hypotheses = useMemo(() => figureHypotheses(analysis.lines), [analysis]);
  const visible = (f: Family | undefined, final: boolean) => Boolean(f && filters[f.kind] && (final || filters.internal));
  const lineById = new Map(analysis.lines.map((l) => [l.id, l]));
  const pick = selected ? lineById.get(selected.lineId)?.tokens[selected.token] : null;

  return <div className="cy-analysis">
    <Sheet api={api} />
    <div className="cy-analysis__panel">
      <section className="cy-panel" aria-labelledby="cy-an-title">
        <div className="cy-panel__head"><h2 id="cy-an-title">Rime e sillabe</h2>
          <fieldset className="cy-filters"><legend className="sr-only">Filtri dell'evidenziazione</legend>
            {(["rima", "assonanza", "manuale"] as const).map((k) => <label key={k}><input type="checkbox" checked={filters[k]} onChange={() => setFilters({ ...filters, [k]: !filters[k] })} />{k === "rima" ? "Rime" : k === "assonanza" ? "Assonanze" : "Manuali"}</label>)}
            <label><input type="checkbox" checked={filters.internal} onChange={() => setFilters({ ...filters, internal: !filters.internal })} />Interne</label>
          </fieldset>
        </div>
        <p className="cy-note">Sillabe: <abbr title="sillabe delle parole prese da sole">ling.</abbr> / <abbr title="con sinalefe e regola della terminazione">metr.</abbr>; ≈ indica accento o sillabazione stimati. Il colore è sempre affiancato dal numero della famiglia. Clicca una parola per correggerla.</p>
        {analysis.schemes.map((scheme) => {
          const section = api.draft.sections.find((s) => s.id === scheme.sectionId);
          const lines = analysis.lines.filter((l) => l.id.startsWith(`${scheme.sectionId}:`));
          return <div key={scheme.sectionId} className="cy-an-section">
            <h3>{section?.label || section?.kind} <span className="cy-meta">{scheme.letters && `schema ${scheme.letters}`}{scheme.pattern && ` · ${scheme.pattern}`}</span></h3>
            <ol className="cy-an-lines">{lines.map((line) => <Line key={line.id} line={line} analysis={analysis} visible={visible} selected={selected} onSelect={setSelected} api={api} />)}</ol>
          </div>;
        })}
        {analysis.multis.length > 0 && <><h3>Possibili rime multisillabiche</h3><ul className="cy-rows">{analysis.multis.slice(0, 12).map((m) =>
          <li key={`${m.a}-${m.b}`}><span>{lineById.get(m.a)?.text.split(" ").slice(-3).join(" ")} / {lineById.get(m.b)?.text.split(" ").slice(-3).join(" ")}</span><span>{m.length} sillabe · {m.tail.split("").join("·")}</span></li>)}</ul></>}
      </section>
      {pick && selected && <WordInspector word={pick.analysis} text={pick.text} api={api} families={analysis.families} onClose={() => setSelected(null)} />}
      <Families families={analysis.families} filters={filters} />
      <Figures api={api} hypotheses={hypotheses} />
    </div>
  </div>;
}

function Line({ line, analysis, visible, selected, onSelect, api }: { line: LineAnalysis; analysis: TextAnalysis; visible: (f: Family | undefined, final: boolean) => boolean; selected: { lineId: string; token: number } | null; onSelect: (s: { lineId: string; token: number }) => void; api: EditorApi }) {
  const parts: ReactNode[] = [];
  let cursor = 0;
  line.tokens.forEach((token, index) => {
    if (token.start > cursor) parts.push(line.text.slice(cursor, token.start));
    const family = analysis.memberOf.get(`${line.id}:${index}`);
    const show = visible(family, index === line.tokens.length - 1);
    const isSel = selected?.lineId === line.id && selected.token === index;
    parts.push(<button key={index} type="button" className={`cy-word ${show ? `tone-${family!.tone}` : ""} ${isSel ? "is-selected" : ""}`} onClick={() => onSelect({ lineId: line.id, token: index })}
      aria-label={`${token.text}${show ? `, famiglia ${analysis.families.indexOf(family!) + 1} (${family!.kind})` : ""}`}>
      {token.text}{show && <sup aria-hidden="true">{analysis.families.indexOf(family!) + 1}</sup>}
    </button>);
    cursor = token.end;
  });
  if (cursor < line.text.length) parts.push(line.text.slice(cursor));
  const interpreted = api.draft.overrides.lineSyllables?.[line.id];
  function setInterpreted(value: string) {
    const lineSyllables = { ...(api.draft.overrides.lineSyllables ?? {}) };
    if (value === "") delete lineSyllables[line.id]; else lineSyllables[line.id] = Math.max(0, Math.min(80, Number(value)));
    api.update({ overrides: { ...api.draft.overrides, lineSyllables } });
  }
  if (!line.tokens.length) return <li className="cy-an-line is-empty" aria-hidden="true">&nbsp;</li>;
  return <li className="cy-an-line">
    <span className="cy-an-letter" title={line.paired ? "Rima finale con un'altra riga" : "Nessuna rima finale nella sezione"}>{line.letter}{!line.paired && "·"}</span>
    <span className="cy-an-text">{parts}</span>
    <span className="cy-an-stats">
      <span title="Sillabe linguistiche / metriche">{line.linguistic}/{line.metric}{line.doubts ? "≈" : ""}</span>
      <span className="cy-meta">{line.verse ?? (line.range && line.range[0] !== line.range[1] ? `${line.range[0]}–${line.range[1]}` : "")}{line.ending && ` · ${endingLabel[line.ending]}`}</span>
      <label className="cy-an-interp"><span className="sr-only">Sillabe interpretate</span><input type="number" min={0} max={80} placeholder="int." value={interpreted ?? ""} onChange={(e) => setInterpreted(e.target.value)} title="Sillabe interpretate: come la dici tu" /></label>
    </span>
  </li>;
}

/** Correzioni dell'artista: accento della parola, esclusione o famiglia manuale. */
function WordInspector({ word, text, api, families, onClose }: { word: WordAnalysis; text: string; api: EditorApi; families: Family[]; onClose: () => void }) {
  const [family, setFamily] = useState("");
  const key = word.key;
  const source = { written: "accento scritto", lexicon: "lessico", rule: "regola (stima)", override: "tua correzione" }[word.stressSource];
  function setStress(index: number) {
    const form = word.syllables.map((s, i) => (i === index ? accentSyllable(s.text) : s.text)).join("");
    api.update({ overrides: { ...api.draft.overrides, stress: { ...(api.draft.overrides.stress ?? {}), [key]: form } } });
  }
  function setFamilies(value: string | null | undefined) {
    const next = { ...(api.draft.overrides.families ?? {}) };
    if (value === undefined) delete next[key]; else next[key] = value;
    api.update({ overrides: { ...api.draft.overrides, families: next } });
  }
  const manual = [...new Set(families.filter((f) => f.kind === "manuale").map((f) => f.label))];
  return <section className="cy-panel cy-inspector" aria-label={`Parola ${text}`}>
    <div className="cy-panel__head"><h2>«{text}»</h2><button type="button" onClick={onClose}>Chiudi</button></div>
    <p>Sillabe: <strong>{word.syllables.map((s, i) => (i === word.stress ? s.text.toUpperCase() : s.text)).join("-")}</strong> · parola {word.ending} · accento da {source}</p>
    {word.doubts.map((d) => <p key={d} className="cy-note">≈ {d}</p>)}
    <p className="cy-meta">Fonemi (semplificati): /{word.phones.map((p) => p.p).join("")}/</p>
    <fieldset className="cy-form"><legend>Dove cade l'accento?</legend><div className="cy-actions">
      {word.syllables.map((s, i) => <button key={i} type="button" aria-pressed={i === word.stress} onClick={() => setStress(i)}>{s.text}</button>)}
      {api.draft.overrides.stress?.[key] && <button type="button" className="cy-link" onClick={() => { const next = { ...api.draft.overrides.stress }; delete next[key]; api.update({ overrides: { ...api.draft.overrides, stress: next } }); }}>Ripristina la stima</button>}
    </div></fieldset>
    <div className="cy-form">
      <div className="cy-actions">
        <button type="button" onClick={() => setFamilies(null)}>Escludi dall'evidenziazione</button>
        {api.draft.overrides.families?.[key] !== undefined && <button type="button" className="cy-link" onClick={() => setFamilies(undefined)}>Annulla correzione</button>}
      </div>
      <form className="cy-form__row" onSubmit={(e) => { e.preventDefault(); if (family.trim()) setFamilies(family.trim()); }}>
        <label>Famiglia manuale<input list="cy-manual-families" value={family} onChange={(e) => setFamily(e.target.value)} placeholder="es. eco-notte" maxLength={40} /></label>
        <datalist id="cy-manual-families">{manual.map((m) => <option key={m} value={m} />)}</datalist>
        <div style={{ alignSelf: "end" }}><button type="submit">Assegna</button></div>
      </form>
    </div>
    <p className="cy-note">Le correzioni valgono per questo testo e si salvano con lui. <a href={href("lexicon/rime", { q: text })}>Cerca rime per «{text}»</a></p>
  </section>;
}

function accentSyllable(syllable: string) {
  const map: Record<string, string> = { a: "à", e: "è", i: "ì", o: "ò", u: "ù" };
  const vowels = [...syllable].map((c, i) => ({ c, i })).filter(({ c }) => "aeiou".includes(c));
  if (!vowels.length) return syllable;
  // il nucleo è l'ultima vocale non alta oppure, in sua assenza, l'ultima vocale
  const target = [...vowels].reverse().find(({ c }) => "aeo".includes(c)) ?? vowels.at(-1)!;
  return syllable.slice(0, target.i) + map[target.c] + syllable.slice(target.i + 1);
}

function Families({ families, filters }: { families: Family[]; filters: Record<string, boolean> }) {
  const shown = families.filter((f) => filters[f.kind]);
  return <details className="cy-panel" open={shown.length > 0 && shown.length < 10}>
    <summary><h2>Famiglie ({shown.length})</h2></summary>
    {shown.length === 0 && <p className="cy-state">Nessuna famiglia con i filtri attuali.</p>}
    <ol className="cy-families">{shown.map((f) => <li key={f.id}><span className={`cy-swatch tone-${f.tone}`} aria-hidden="true" /><strong>{families.indexOf(f) + 1}</strong> {f.kind === "rima" ? "rima" : f.kind === "assonanza" ? "assonanza" : "manuale"} <code>{f.label}</code>: {[...new Set(f.members.map((m) => m.word))].join(", ")}</li>)}</ol>
    <p className="cy-note">{rhymeKindLabels.perfetta}: identità dalla vocale tonica. Le assonanze considerano solo le vocali. Gli esiti dipendono dalla pronuncia: correggi dove serve.</p>
  </details>;
}

/** Ipotesi retoriche: mai risultati. L'artista accetta, modifica o rifiuta; il rifiuto viene ricordato. */
function Figures({ api, hypotheses }: { api: EditorApi; hypotheses: FigureHypothesis[] }) {
  const action = useAction();
  const decided = new Map(api.annotations.filter((a) => a.kind === "figura").map((a) => [`${a.label}:${a.lineId}`, a]));
  const pending = hypotheses.filter((h) => !decided.has(`${h.figure}:${h.lineIds[0]}`));
  const accepted = api.annotations.filter((a) => a.kind === "figura" && a.status !== "rejected");
  const [manual, setManual] = useState({ lineId: "", label: "", body: "" });
  async function decide(h: FigureHypothesis, status: "accepted" | "rejected") {
    await action.run(async () => {
      await request(`${base}/texts/${api.text.id}/annotations`, { method: "POST", body: JSON.stringify({ kind: "figura", status, lineId: h.lineIds[0], label: h.figure, body: h.evidence, quote: h.lineIds.join(", ") }) });
      api.reloadAnnotations();
    });
  }
  async function update(a: CypherAnnotation, status: CypherAnnotation["status"]) {
    await action.run(async () => { await request(`${base}/annotations/${a.id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: a.version, status }) }); api.reloadAnnotations(); });
  }
  const lines = api.draft.sections.flatMap((s) => s.lines.map((l, i) => ({ id: `${s.id}:${i}`, text: l }))).filter((l) => l.text.trim());
  return <details className="cy-panel" open>
    <summary><h2>Figure retoriche</h2></summary>
    <p className="cy-note">Segnali formali proposti come ipotesi. Metafore, ironie e doppi sensi dipendono dall'interpretazione: aggiungili tu.</p>
    {pending.length > 0 && <ul className="cy-rows">{pending.map((h) => <li key={h.id}><span><span className="cy-badge">ipotesi</span> <strong>{h.figure}</strong> · {h.evidence}</span>
      <span className="cy-actions"><button type="button" onClick={() => void decide(h, "accepted")}>Accetta</button><button type="button" onClick={() => void decide(h, "rejected")}>Rifiuta</button></span></li>)}</ul>}
    {accepted.length > 0 && <><h3>Annotate</h3><ul className="cy-rows">{accepted.map((a) => <li key={a.id}><span><strong>{a.label}</strong> {a.status === "hypothesis" ? "(proposta di JARVIS, da valutare)" : ""} · {a.body}</span>
      <span className="cy-actions">{a.status === "hypothesis" && <button type="button" onClick={() => void update(a, "accepted")}>Accetta</button>}<button type="button" onClick={() => void update(a, "rejected")}>Rifiuta</button></span></li>)}</ul></>}
    <form className="cy-form" onSubmit={(e) => {
      e.preventDefault();
      if (!manual.lineId || !manual.label.trim()) return;
      void action.run(async () => { await request(`${base}/texts/${api.text.id}/annotations`, { method: "POST", body: JSON.stringify({ kind: "figura", ...manual }) }); setManual({ lineId: "", label: "", body: "" }); api.reloadAnnotations(); }, "Figura annotata.");
    }}>
      <h3>Aggiungi una figura</h3>
      <div className="cy-form__row">
        <label>Riga<select value={manual.lineId} onChange={(e) => setManual({ ...manual, lineId: e.target.value })}><option value="">Scegli…</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.text.slice(0, 50)}</option>)}</select></label>
        <label>Figura<input value={manual.label} onChange={(e) => setManual({ ...manual, label: e.target.value })} placeholder="metafora, doppio senso…" list="cy-figure-names" /></label>
      </div>
      <datalist id="cy-figure-names">{["metafora", "similitudine", "metonimia", "ossimoro", "antitesi", "chiasmo", "ironia", "doppio senso", "punchline", "callback", "iperbole"].map((f) => <option key={f} value={f} />)}</datalist>
      <label>Interpretazione<textarea rows={2} value={manual.body} onChange={(e) => setManual({ ...manual, body: e.target.value })} /></label>
      <button type="submit" disabled={action.busy}>Annota</button>
    </form>
    <Feedback error={action.error} done={action.done} />
  </details>;
}

export { analyzeWord };
