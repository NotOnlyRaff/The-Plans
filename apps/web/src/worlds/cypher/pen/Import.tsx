import { useState } from "react";
import type { CypherImportPreview } from "@the-plan/contracts/world-cypher";
import { base, href, linesLabel, mutate } from "../api";
import { Feedback, useAction } from "../ui";

const formats = { txt: "Testo semplice (.txt)", markdown: "Markdown (.md)", csv: "Tabella CSV", json: "JSON" } as const;
type Format = keyof typeof formats;
type Item = CypherImportPreview["items"][number];

function guess(name: string): Format {
  const extension = name.toLowerCase().split(".").pop();
  return extension === "md" || extension === "markdown" ? "markdown" : extension === "csv" ? "csv" : extension === "json" ? "json" : "txt";
}
/** Dictionary entries have no room in the Taccuino any more: they are shown, never proposed. */
const importable = (item: Item) => !item.duplicate && Boolean(item.title) && item.kind !== "lexeme";

/**
 * Importazione in due passi: anteprima (nulla viene scritto) e conferma degli elementi scelti. Idempotente: un elemento
 * già importato viene riconosciuto dall'impronta e saltato. Il contenuto è trattato come dato, mai come istruzione; il
 * file resta nel browser fino alla conferma.
 */
export default function Import() {
  const [format, setFormat] = useState<Format>("txt");
  const [content, setContent] = useState("");
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<CypherImportPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const action = useAction();
  async function read(file: File) {
    if (file.size > 2_000_000) { action.setError("File troppo grande (massimo 2 MB)."); return; }
    setName(file.name); setFormat(guess(file.name)); setContent(await file.text()); setPreview(null);
  }
  async function check() {
    const result = await action.run(() => mutate<CypherImportPreview>(`${base}/import/preview`, "POST", { format, content }));
    if (result) { setPreview(result); setSelected(new Set(result.items.filter(importable).map((item) => item.externalId))); }
  }
  async function apply() {
    const result = await action.run(() => mutate<{ created: unknown[]; skipped: number }>(`${base}/import/apply`, "POST", { format, content, select: [...selected] }), "Importazione completata: trovi tutto nel Taccuino.");
    if (result) { setPreview(null); setContent(""); setName(""); }
  }
  function toggle(id: string) {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  }
  return <div className="cy-import">
    <header className="cy-head"><div><a href={href("pen")}>← Taccuino</a><h1 id="page-title" tabIndex={-1}>Importa</h1><p>Porta qui testi e barre già scritti altrove. Prima vedi l'anteprima, poi scegli cosa tenere.</p></div></header>
    <div className="cy-form">
      <div className="cy-form__row">
        <label>File<input type="file" accept=".txt,.md,.markdown,.csv,.json,text/plain,text/markdown,text/csv,application/json" onChange={(event) => { const file = event.target.files?.[0]; if (file) void read(file); }} /></label>
        <label>Formato<select value={format} onChange={(event) => { setFormat(event.target.value as Format); setPreview(null); }}>{Object.entries(formats).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </div>
      <label>Oppure incolla<textarea rows={8} value={content} onChange={(event) => { setContent(event.target.value); setPreview(null); }} placeholder="Più testi si separano con una riga «---»; la prima riga è il titolo. In un CSV servono le colonne title e body." /></label>
      {name && <p className="cy-meta">{name} · {(content.length / 1024).toFixed(1)} kB</p>}
      <div className="cy-actions"><button type="button" className={preview ? "" : "cy-primary"} onClick={() => void check()} disabled={!content.trim() || action.busy}>Mostra anteprima</button></div>
    </div>
    {preview && <section aria-labelledby="cy-preview">
      <div className="cy-section"><h2 id="cy-preview">Anteprima</h2><span className="cy-meta">{preview.items.length === 1 ? "1 elemento" : `${preview.items.length} elementi`}</span></div>
      {preview.warnings.map((warning) => <p key={warning} className="cy-note">{warning}</p>)}
      <ul className="cy-rows">{preview.items.map((item) => <li key={item.externalId}>
        <label className="cy-check"><input type="checkbox" disabled={!importable(item)} checked={selected.has(item.externalId)} onChange={() => toggle(item.externalId)} />
          <span><strong>{item.title || "(senza titolo)"}</strong> · {item.kind === "text" ? `testo, ${linesLabel(item.lines)}` : item.kind === "idea" ? "barra sparsa" : "voce di dizionario"}</span></label>
        <span className="cy-meta">{item.duplicate ? "già importato" : item.kind === "lexeme" ? "non previsto nel Taccuino" : item.warnings.join(" ")}</span></li>)}</ul>
      <div className="cy-actions"><button type="button" className="cy-primary" disabled={!selected.size || action.busy} onClick={() => void apply()}>{selected.size === 1 ? "Importa 1 elemento" : `Importa ${selected.size} elementi`}</button></div>
    </section>}
    <Feedback error={action.error} done={action.done} />
  </div>;
}
