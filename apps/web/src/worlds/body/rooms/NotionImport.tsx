import { useState } from "react";
import type { BodyAnatomy, BodyImportPreview, BodyImportResult } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, useBody } from "../api";

interface ExportFile { path: string; content: string; encoding?: "base64" }

const actionText = { create: "Nuovo esercizio", update: "Aggiorna", unchanged: "Invariato", duplicate: "Già nel catalogo: collega e salva le note" } as const;

/** Reads the chosen export folder locally: CSV and Markdown as text, PNG/JPEG as base64. Nothing leaves the computer except to the local API. */
async function readExport(list: FileList): Promise<ExportFile[]> {
  const out: ExportFile[] = [];
  for (const file of [...list]) {
    const path = (file.webkitRelativePath || file.name).split("/").slice(file.webkitRelativePath ? 1 : 0).join("/");
    if (/\.(csv|md)$/i.test(file.name)) out.push({ path, content: await file.text() });
    else if (/\.(png|jpe?g)$/i.test(file.name) && file.size <= 8 * 1024 * 1024) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      out.push({ path, content: btoa(binary), encoding: "base64" });
    }
  }
  return out;
}

/** Sprint 07 · Notion import: preview first, then an explicit, idempotent apply. Page bodies become private notes only. */
export function NotionImport() {
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const names = new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt]));
  const [files, setFiles] = useState<ExportFile[] | null>(null);
  const [preview, setPreview] = useState<BodyImportPreview | null>(null);
  const [result, setResult] = useState<BodyImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setError(null); setPreview(null); setResult(null); setBusy(true);
    try {
      const read = await readExport(list);
      setFiles(read);
      setPreview(await bodySend<BodyImportPreview>("/import/notion/preview", "POST", { files: read }));
    } catch (e) { setError(e instanceof RequestError ? e.message : "Lettura dell’esportazione non riuscita."); } finally { setBusy(false); }
  };
  const apply = async () => {
    if (!preview || !files) return;
    setBusy(true); setError(null);
    try { setResult(await bodySend<BodyImportResult>(`/import/notion/${preview.runId}/apply`, "POST", { files })); setPreview(null); }
    catch (e) { setError(e instanceof RequestError ? e.message : "Importazione non riuscita."); } finally { setBusy(false); }
  };
  return (
    <div className="narrow">
      <header className="body-head"><div><a className="back" href={worldHref("body", "schede")}>← Schede</a><h1 id="page-title" tabIndex={-1}>Importa da Notion</h1></div></header>
      <ol className="steps">
        <li>In Notion apri il database degli esercizi e scegli <em>Esporta → Markdown e CSV</em>, includendo le sottopagine e i file.</li>
        <li>Estrai l’archivio e seleziona qui la cartella. La lettura avviene sul tuo computer.</li>
        <li>Controlla l’anteprima: nulla viene salvato finché non confermi. Ripetere l’importazione non crea doppioni.</li>
      </ol>
      <p className="callout">I testi delle pagine diventano note personali private (mai istruzioni). I collegamenti temporanei di Notion (che scadono dopo pochi minuti) non vengono salvati: le immagini vengono importate solo se presenti nella cartella.</p>
      <label className="upload">Cartella dell’esportazione
        <input type="file" multiple onChange={(e) => void pick(e.target.files)} {...{ webkitdirectory: "", directory: "" }} />
      </label>
      {busy && <p className="body-loading" aria-busy="true">Elaboro…</p>}
      {error && <p className="body-error" role="alert">{error}</p>}
      {preview && (
        <section aria-label="Anteprima">
          <h2>Anteprima: {preview.exercises.length} esercizi</h2>
          <ul className="warnings">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          <div className="table-scroll"><table className="import-table">
            <thead><tr><th scope="col">Esercizio</th><th scope="col">Azione</th><th scope="col">Muscoli riconosciuti</th><th scope="col">Non riconosciuti</th><th scope="col">Note / file</th></tr></thead>
            <tbody>{preview.exercises.map((e) => (
              <tr key={e.externalId} className={`is-${e.action}`}>
                <th scope="row">{e.name}</th><td>{e.action === "create" && e.mappedStructures.length === 0 ? "Escluso: nessun muscolo riconosciuto" : actionText[e.action]}{e.matchedId && e.action === "duplicate" ? <> · <a href={worldHref("body", `esercizi/${e.matchedId}`)}>scheda</a></> : null}</td>
                <td>{e.mappedStructures.map((id) => names.get(id) ?? id).join(", ") || "—"}</td><td>{e.unmapped.join(", ") || "—"}</td><td>{e.hasPrivateNotes ? "note private" : ""}{e.files.length ? ` · ${e.files.length} immagini` : ""}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <div className="actions"><button onClick={() => void bodySend(`/import/notion/${preview.runId}/cancel`, "POST").then(() => setPreview(null))}>Annulla</button><button className="primary" disabled={busy} onClick={() => void apply()}>Importa</button></div>
        </section>
      )}
      {result && <p className="body-note" role="status">Importazione completata: {result.created} creati, {result.updated} aggiornati, {result.unchanged} invariati, {result.skipped} esclusi. <a href={worldHref("body", "esercizi", { origine: "import" })}>Vedi gli esercizi importati</a></p>}
    </div>
  );
}
