import { useState } from "react";
import type { CypherImportPreview } from "@the-plan/contracts/world-cypher";
import { base, href, mutate } from "../api";
import { Feedback, Heading, Panel, useAction } from "../ui";

const formats = { txt: "Testo semplice (.txt)", markdown: "Markdown (.md)", csv: "CSV (idee o lessico)", json: "JSON (testi, idee, lessico)" } as const;
type Format = keyof typeof formats;

function guess(name: string): Format {
  const ext = name.toLowerCase().split(".").pop();
  return ext === "md" || ext === "markdown" ? "markdown" : ext === "csv" ? "csv" : ext === "json" ? "json" : "txt";
}

/**
 * Importazione in due passi: anteprima (nulla viene scritto) e conferma degli elementi scelti. Idempotente: un elemento
 * già importato viene riconosciuto dall'impronta e saltato. HTML e caratteri di controllo vengono rimossi; il contenuto
 * è trattato come dato, mai come istruzione. Il file resta nel browser fino alla conferma.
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
    if (result) { setPreview(result); setSelected(new Set(result.items.filter((i) => !i.duplicate && i.title).map((i) => i.externalId))); }
  }
  async function apply() {
    const result = await action.run(() => mutate<{ created: unknown[]; skipped: number }>(`${base}/import/apply`, "POST", { format, content, select: [...selected] }));
    if (result) { setPreview(null); setContent(""); setName(""); action.setError(null); }
    return result;
  }
  return <>
    <Heading title="Importa" intro="Porta in THE CYPHER testi, idee o parole da file tuoi. Prima vedi l'anteprima, poi scegli cosa importare."><a href={href("pen")}>← Testi</a></Heading>
    <Panel title="1 · File">
      <div className="cy-form">
        <div className="cy-form__row">
          <label>File<input type="file" accept=".txt,.md,.markdown,.csv,.json,text/plain,text/markdown,text/csv,application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} /></label>
          <label>Formato<select value={format} onChange={(e) => { setFormat(e.target.value as Format); setPreview(null); }}>{Object.entries(formats).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <label>Oppure incolla<textarea rows={6} value={content} onChange={(e) => { setContent(e.target.value); setPreview(null); }} placeholder="Testi separati da righe «---», con il titolo come prima riga; CSV con colonne title/body o word/meaning" /></label>
        {name && <p className="cy-meta">{name} · {(content.length / 1024).toFixed(1)} kB</p>}
        <div><button type="button" onClick={() => void check()} disabled={!content.trim() || action.busy}>Anteprima</button></div>
      </div>
    </Panel>
    {preview && <Panel title="2 · Anteprima" actions={<span className="cy-meta">{preview.items.length} elementi · {preview.format}</span>}>
      {preview.warnings.map((w) => <p key={w} className="cy-note">{w}</p>)}
      <ul className="cy-rows">{preview.items.map((i) => <li key={i.externalId}>
        <label style={{ display: "flex", gap: ".5rem", alignItems: "center", color: "inherit", fontSize: ".9rem" }}>
          <input type="checkbox" disabled={i.duplicate || !i.title} checked={selected.has(i.externalId)} onChange={() => { const next = new Set(selected); if (next.has(i.externalId)) next.delete(i.externalId); else next.add(i.externalId); setSelected(next); }} />
          <span><strong>{i.title || "(senza titolo)"}</strong> · {i.kind === "text" ? `testo, ${i.lines} righe` : i.kind === "idea" ? "idea" : "parola"}</span></label>
        <span>{i.duplicate ? "già importato" : i.warnings.join(" ")}</span></li>)}</ul>
      <div className="cy-actions"><button type="button" className="cy-primary" disabled={!selected.size || action.busy} onClick={() => void apply().then((r) => r && action.run(async () => r, `Importati ${(r.created as unknown[]).length} elementi, ${r.skipped} saltati.`))}>Importa {selected.size} elementi</button></div>
    </Panel>}
    <Feedback error={action.error} done={action.done} />
  </>;
}
