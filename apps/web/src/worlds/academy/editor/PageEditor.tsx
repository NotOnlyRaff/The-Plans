import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { AcademyBlock, AcademyDocument, AcademyPage, AcademyResource } from "@the-plan/contracts/world-academy";
import { versionConflict } from "../../../missions/missionClient";
import { academySend, academyUpload, errorText, formatTime, pageKindLabel, useAcademy } from "../api";
import { BlockView, calloutLabel, DocumentView } from "./BlockView";
import { clearDraft, readDraft, sameDocument, writeDraft, type PageDraft } from "./draft";
import { createHistory, record, redo, undo, type History } from "./history";
import { Code, Tex } from "./rich";

/**
 * Sprint 07 · THE ACADEMY knowledge editor. One block at a time is a plain field (no contenteditable, no HTML), the page is
 * read typeset. Document-level undo/redo; every change is copied locally at once and saved to the server after a short pause.
 * "Salvato" appears only after the server answered; a stale save becomes a conflict to resolve, never a silent overwrite.
 */
interface State { title: string; kind: string; document: AcademyDocument }
type Status = "saved" | "dirty" | "saving" | "error" | "conflict";

const languages = ["plain", "python", "c", "cpp", "java", "javascript", "typescript", "sql", "bash", "json", "haskell", "pseudocode"] as const;
const blockId = () => `b${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export const insertable: { label: string; make: () => AcademyBlock }[] = [
  { label: "Paragrafo", make: () => ({ id: blockId(), type: "paragraph", text: "" }) },
  { label: "Titolo", make: () => ({ id: blockId(), type: "heading", level: 2, text: "" }) },
  { label: "Elenco", make: () => ({ id: blockId(), type: "list", ordered: false, items: [""] }) },
  { label: "Elenco numerato", make: () => ({ id: blockId(), type: "list", ordered: true, items: [""] }) },
  { label: "Checklist", make: () => ({ id: blockId(), type: "checklist", items: [{ text: "", done: false }] }) },
  { label: "Citazione", make: () => ({ id: blockId(), type: "quote", text: "", cite: "" }) },
  { label: "Tabella", make: () => ({ id: blockId(), type: "table", header: true, rows: [["", ""], ["", ""]] }) },
  { label: "Formula", make: () => ({ id: blockId(), type: "math", tex: "" }) },
  { label: "Codice", make: () => ({ id: blockId(), type: "code", language: "python", code: "" }) },
  ...(["definition", "theorem", "proof", "example", "question", "remark", "annotation"] as const).map((variant) => ({ label: calloutLabel[variant]!, make: (): AcademyBlock => ({ id: blockId(), type: "callout", variant, title: "", text: "" }) })),
  { label: "Separatore", make: () => ({ id: blockId(), type: "divider" }) },
];

export function PageEditor({ page, wide = false, expandHref }: { page: AcademyPage; wide?: boolean; expandHref?: string }) {
  const initial = useMemo<State>(() => ({ title: page.title, kind: page.kind, document: page.document }), [page.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hist, setHist] = useState<History<State>>(() => createHistory(initial));
  const [base, setBase] = useState({ version: page.version, saved: JSON.stringify(initial) });
  const [status, setStatus] = useState<Status>("saved");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ version: number; title: string; blocks: AcademyDocument } | null>(null);
  const [offer, setOffer] = useState<PageDraft | null>(() => {
    const d = readDraft(page.id);
    return d && (!sameDocument(d.document, page.document) || d.title !== page.title) ? d : null;
  });
  const [mode, setMode] = useState<"read" | "write">(page.document.blocks.length ? "read" : "write");
  const [localCopy, setLocalCopy] = useState(true);
  const state = hist.present;
  const dirty = JSON.stringify(state) !== base.saved;
  const saving = useRef(false);
  const resources = useAcademy<{ items: AcademyResource[] }>(`/resources?subjectId=${page.subjectId}`);

  // A newer version saved elsewhere is adopted only when nothing local is pending (adjusted during render, not in an effect).
  const [seenVersion, setSeenVersion] = useState(page.version);
  if (page.version !== seenVersion) {
    setSeenVersion(page.version);
    if (page.version > base.version && !dirty && status !== "saving") {
      const next = { title: page.title, kind: page.kind, document: page.document };
      setHist(createHistory(next));
      setBase({ version: page.version, saved: JSON.stringify(next) });
    }
  }

  // Every change (typing, undo, redo, restore) is copied to this browser at once, in the same event that makes it.
  const commit = (next: History<State>) => {
    setHist(next);
    setStatus((s) => (s === "conflict" ? s : "dirty"));
    if (JSON.stringify(next.present) !== base.saved) setLocalCopy(writeDraft(page.id, { baseVersion: base.version, ...next.present }));
  };
  const change = (next: State, group: string | null = null) => commit(record(hist, next, group));

  const save = useCallback(async (force?: number) => {
    if (saving.current) return;
    saving.current = true;
    const snapshot = JSON.stringify(state);
    setStatus("saving"); setMessage(null);
    try {
      const result = await academySend<AcademyPage>(`/pages/${page.id}`, "PUT", { expectedVersion: force ?? base.version, title: state.title, kind: state.kind, document: state.document });
      setBase({ version: result.version, saved: snapshot });
      setConflict(null);
      if (JSON.stringify(hist.present) === snapshot) clearDraft(page.id);
      setStatus("saved"); setSavedAt(new Date().toISOString());
    } catch (error) {
      if (versionConflict(error)) {
        const current = error.details.current as { version: number; title: string; blocks: AcademyDocument };
        setConflict(current); setStatus("conflict");
      } else { setStatus("error"); setMessage(errorText(error)); }
    } finally { saving.current = false; }
  }, [state, base.version, page.id, hist.present]);

  // Autosave after a pause in typing; a conflict waits for the owner's choice.
  useEffect(() => {
    if (!dirty || status === "conflict" || status === "saving") return;
    const id = window.setTimeout(() => void save(), 1200);
    return () => window.clearTimeout(id);
  }, [state, dirty, status, save]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const k = event.key.toLowerCase();
    if (k === "z" && !event.shiftKey) { event.preventDefault(); commit(undo(hist)); }
    else if ((k === "z" && event.shiftKey) || k === "y") { event.preventDefault(); commit(redo(hist)); }
    else if (k === "s") { event.preventDefault(); void save(); }
  };

  const setBlocks = (blocks: AcademyBlock[], group: string | null = null) => change({ ...state, document: { ...state.document, blocks } }, group);
  const updateBlock = (index: number, block: AcademyBlock) => setBlocks(state.document.blocks.map((b, i) => (i === index ? block : b)), `block:${block.id}`);
  const insertAt = (index: number, block: AcademyBlock) => { const blocks = [...state.document.blocks]; blocks.splice(index, 0, block); setBlocks(blocks); };
  const move = (index: number, delta: number) => {
    const blocks = [...state.document.blocks]; const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    [blocks[index], blocks[target]] = [blocks[target]!, blocks[index]!];
    setBlocks(blocks);
  };
  const remove = (index: number) => setBlocks(state.document.blocks.filter((_, i) => i !== index));
  const resourceTitle = (id: string) => resources.data?.items.find((r) => r.id === id)?.title;

  const statusText = status === "saving" ? "Salvataggio…" : status === "conflict" ? "Conflitto di versione" : status === "error" ? "Non salvato" : dirty ? (localCopy ? "Modifiche in attesa · copia locale" : "Modifiche in attesa · copia locale non disponibile") : savedAt ? `Salvato alle ${formatTime(savedAt)}` : "Salvato";

  return (
    <div className={`editor${wide ? " editor--wide" : ""}`} onKeyDown={onKeyDown} data-mode={mode}>
      <div className="editor__bar no-turn">
        <div className="editor__modes" role="group" aria-label="Modalità">
          <button type="button" aria-pressed={mode === "read"} onClick={() => setMode("read")}>Leggi</button>
          <button type="button" aria-pressed={mode === "write"} onClick={() => setMode("write")}>Scrivi</button>
        </div>
        <button type="button" className="icon" onClick={() => commit(undo(hist))} disabled={!hist.past.length} aria-label="Annulla (Ctrl+Z)" title="Annulla (Ctrl+Z)">↶</button>
        <button type="button" className="icon" onClick={() => commit(redo(hist))} disabled={!hist.future.length} aria-label="Ripeti (Ctrl+Maiusc+Z)" title="Ripeti (Ctrl+Maiusc+Z)">↷</button>
        <span className={`editor__status editor__status--${dirty && status === "saved" ? "dirty" : status}`} role="status" aria-live="polite">{statusText}</span>
        {(dirty || status === "error") && status !== "saving" && status !== "conflict" && <button type="button" className="link" onClick={() => void save()}>Salva ora</button>}
        {expandHref && <a className="editor__expand" href={expandHref}>Espandi ⤢</a>}
      </div>
      {message && <p className="form-error" role="alert">{message} La copia locale resta in questo browser.</p>}
      {offer && (
        <div className="notice no-turn" role="alert">
          <p>C’è una bozza non salvata di questa pagina del {new Date(offer.at).toLocaleString("it-IT")}{offer.baseVersion < page.version ? ", scritta su una versione precedente" : ""}.</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => { change({ title: offer.title, kind: offer.kind, document: offer.document }); setMode("write"); setOffer(null); }}>Ripristina la bozza</button>
            <button type="button" onClick={() => { clearDraft(page.id); setOffer(null); }}>Scarta</button>
          </div>
        </div>
      )}
      {conflict && (
        <div className="notice notice--warn no-turn" role="alert">
          <p>Questa pagina è stata salvata altrove (versione {conflict.version}) mentre la modificavi. La tua versione è conservata in questo browser.</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => void save(conflict.version)}>Salva la mia versione sopra</button>
            <button type="button" onClick={() => {
              const next = { title: conflict.title, kind: state.kind, document: conflict.blocks };
              setHist(createHistory(next)); setBase({ version: conflict.version, saved: JSON.stringify(next) }); setConflict(null); setStatus("saved"); clearDraft(page.id);
            }}>Usa la versione salvata</button>
          </div>
        </div>
      )}
      {mode === "read" ? (
        <article className="editor__read">
          <h2 className="doc-title">{state.title}</h2>
          <DocumentView document={state.document} resourceTitle={resourceTitle} />
        </article>
      ) : (
        <div className="editor__write">
          <label className="field field--title"><span className="sr-only">Titolo della pagina</span>
            <input value={state.title} maxLength={200} onChange={(e) => change({ ...state, title: e.target.value }, "title")} aria-label="Titolo della pagina" />
          </label>
          <label className="field field--inline"><span>Tipo</span>
            <select value={state.kind} onChange={(e) => change({ ...state, kind: e.target.value })}>{Object.entries(pageKindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <p className="editor__hint">Scrittura: **grassetto**, *corsivo*, ==evidenziato==, `codice`, $formula$, [testo](https://…). Ctrl+Z annulla, Ctrl+S salva subito.</p>
          <Inserter onInsert={(b) => insertAt(0, b)} subjectId={page.subjectId} resources={resources.data?.items ?? []} />
          {state.document.blocks.map((block, index) => (
            <div key={block.id} className="editor__block">
              <div className="editor__tools" role="group" aria-label={`Blocco ${index + 1}`}>
                <span className="editor__type">{block.type === "callout" ? calloutLabel[block.variant] : blockLabel[block.type]}</span>
                <button type="button" className="icon" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Sposta su">↑</button>
                <button type="button" className="icon" onClick={() => move(index, 1)} disabled={index === state.document.blocks.length - 1} aria-label="Sposta giù">↓</button>
                <button type="button" className="icon" onClick={() => remove(index)} aria-label="Elimina il blocco">✕</button>
              </div>
              <BlockFields block={block} onChange={(b) => updateBlock(index, b)} resources={resources.data?.items ?? []} />
              <Inserter onInsert={(b) => insertAt(index + 1, b)} subjectId={page.subjectId} resources={resources.data?.items ?? []} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const blockLabel: Record<string, string> = { paragraph: "Paragrafo", heading: "Titolo", list: "Elenco", checklist: "Checklist", quote: "Citazione", table: "Tabella", image: "Immagine", math: "Formula", code: "Codice", callout: "Riquadro", attachment: "Allegato", divider: "Separatore" };

function Inserter({ onInsert, resources }: { onInsert: (block: AcademyBlock) => void; subjectId: string; resources: AcademyResource[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="inserter no-turn">
      <button type="button" className="inserter__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Chiudi" : "+ Inserisci"}</button>
      {open && (
        <div className="inserter__menu" role="group" aria-label="Inserisci un blocco">
          {insertable.map((item) => <button key={item.label} type="button" onClick={() => { onInsert(item.make()); setOpen(false); }}>{item.label}</button>)}
          <button type="button" onClick={() => fileRef.current?.click()}>Immagine…</button>
          {resources.length > 0 && (
            <select aria-label="Allegato dalla biblioteca" value="" onChange={(e) => { if (e.target.value) { onInsert({ id: blockId(), type: "attachment", resourceId: e.target.value, label: "", pages: "" }); setOpen(false); } }}>
              <option value="">Allegato dalla biblioteca…</option>
              {resources.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
            </select>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={async (e) => {
            const file = e.target.files?.[0]; e.target.value = "";
            if (!file) return;
            try { const up = await academyUpload(file); onInsert({ id: blockId(), type: "image", fileId: up.id, caption: "", alt: file.name.replace(/\.[a-z]+$/i, "") }); setOpen(false); setError(null); }
            catch (err) { setError(errorText(err)); }
          }} />
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}

function Area({ value, onChange, label, mono = false, rows = 2 }: { value: string; onChange: (v: string) => void; label: string; mono?: boolean; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; } }, [value]);
  return (
    <textarea ref={ref} className={mono ? "mono" : undefined} aria-label={label} value={value} rows={rows} spellCheck={!mono}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (mono && e.key === "Tab" && !e.shiftKey) {
          e.preventDefault();
          const el = e.currentTarget; const { selectionStart: s, selectionEnd: t } = el;
          onChange(`${value.slice(0, s)}  ${value.slice(t)}`);
          requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2; });
        }
      }} />
  );
}

function BlockFields({ block, onChange, resources }: { block: AcademyBlock; onChange: (b: AcademyBlock) => void; resources: AcademyResource[] }) {
  switch (block.type) {
    case "paragraph": return <Area label="Paragrafo" value={block.text} onChange={(text) => onChange({ ...block, text })} />;
    case "heading": return (
      <div className="row">
        <select aria-label="Livello del titolo" value={block.level} onChange={(e) => onChange({ ...block, level: Number(e.target.value) as 1 | 2 | 3 })}><option value={1}>Titolo 1</option><option value={2}>Titolo 2</option><option value={3}>Titolo 3</option></select>
        <input className="grow" aria-label="Testo del titolo" value={block.text} maxLength={300} onChange={(e) => onChange({ ...block, text: e.target.value })} />
      </div>
    );
    case "list": return (
      <>
        <Area label="Voci dell’elenco, una per riga" value={block.items.join("\n")} onChange={(v) => onChange({ ...block, items: v.split("\n").slice(0, 300) })} rows={3} />
        <label className="check"><input type="checkbox" checked={block.ordered} onChange={(e) => onChange({ ...block, ordered: e.target.checked })} /> Numerato</label>
      </>
    );
    case "checklist": return (
      <ul className="checklist checklist--edit">
        {block.items.map((item, i) => (
          <li key={i}>
            <input type="checkbox" aria-label={`Voce ${i + 1} fatta`} checked={item.done} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) })} />
            <input className="grow" aria-label={`Voce ${i + 1}`} value={item.text} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
            <button type="button" className="icon" aria-label={`Togli la voce ${i + 1}`} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}>✕</button>
          </li>
        ))}
        <li><button type="button" className="link" onClick={() => onChange({ ...block, items: [...block.items, { text: "", done: false }] })}>+ voce</button></li>
      </ul>
    );
    case "quote": return (
      <>
        <Area label="Citazione" value={block.text} onChange={(text) => onChange({ ...block, text })} />
        <input aria-label="Fonte della citazione" placeholder="Fonte" value={block.cite} maxLength={300} onChange={(e) => onChange({ ...block, cite: e.target.value })} />
      </>
    );
    case "table": return (
      <>
        <Area label="Tabella: una riga per linea, celle separate da |" mono value={block.rows.map((r) => r.join(" | ")).join("\n")}
          onChange={(v) => onChange({ ...block, rows: v.split("\n").slice(0, 60).map((line) => line.split("|").slice(0, 12).map((c) => c.trim())) })} rows={3} />
        <label className="check"><input type="checkbox" checked={block.header} onChange={(e) => onChange({ ...block, header: e.target.checked })} /> Prima riga di intestazione</label>
        <div className="preview"><BlockView block={block} /></div>
      </>
    );
    case "image": return (
      <>
        <BlockView block={block} />
        <input aria-label="Didascalia" placeholder="Didascalia" value={block.caption} maxLength={1000} onChange={(e) => onChange({ ...block, caption: e.target.value })} />
        <input aria-label="Descrizione per chi non vede l’immagine" placeholder="Testo alternativo" value={block.alt} maxLength={500} onChange={(e) => onChange({ ...block, alt: e.target.value })} />
      </>
    );
    case "math": return (
      <>
        <Area label="Formula LaTeX" mono value={block.tex} onChange={(tex) => onChange({ ...block, tex })} />
        {block.tex.trim() && <div className="preview"><Tex tex={block.tex} display /></div>}
      </>
    );
    case "code": return (
      <>
        <select aria-label="Linguaggio" value={block.language} onChange={(e) => onChange({ ...block, language: e.target.value as typeof block.language })}>{languages.map((l) => <option key={l} value={l}>{l === "plain" ? "Testo" : l}</option>)}</select>
        <Area label="Codice (non viene eseguito)" mono value={block.code} onChange={(code) => onChange({ ...block, code })} rows={4} />
        {block.code.trim() && <div className="preview"><Code code={block.code} language={block.language} /></div>}
      </>
    );
    case "callout": return (
      <>
        <div className="row">
          <select aria-label="Tipo di riquadro" value={block.variant} onChange={(e) => onChange({ ...block, variant: e.target.value as typeof block.variant })}>{Object.entries(calloutLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input className="grow" aria-label="Titolo del riquadro" placeholder="Titolo (facoltativo)" value={block.title} maxLength={200} onChange={(e) => onChange({ ...block, title: e.target.value })} />
        </div>
        <Area label={`Testo: ${calloutLabel[block.variant]}`} value={block.text} onChange={(text) => onChange({ ...block, text })} rows={3} />
      </>
    );
    case "attachment": return (
      <div className="row">
        <select aria-label="Risorsa allegata" value={block.resourceId} onChange={(e) => onChange({ ...block, resourceId: e.target.value })}>{resources.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select>
        <input aria-label="Etichetta" placeholder="Etichetta" value={block.label} maxLength={300} onChange={(e) => onChange({ ...block, label: e.target.value })} />
        <input aria-label="Pagine" placeholder="Pagine, es. 12-15" value={block.pages} maxLength={40} onChange={(e) => onChange({ ...block, pages: e.target.value })} />
      </div>
    );
    case "divider": return <hr className="doc-divider" />;
  }
}
