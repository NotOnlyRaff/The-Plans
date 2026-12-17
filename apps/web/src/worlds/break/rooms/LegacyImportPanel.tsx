import { useState } from "react";
import type { BreakLegacyImportReport } from "@the-plan/contracts/world-break-catalog";
import { missionRequest, mutateMission } from "../../../missions/missionClient";
import { breakBase } from "../api";

const maxFileSize = 768 * 1024;
const labels = {
  progress: "Progressi e appunti", week: "Settimane", task: "Attività aggiunte",
  resource: "Risorse", journal: "Voci del diario", override: "Modifiche e rimozioni",
} as const;

export function LegacyImportPanel() {
  const [backup, setBackup] = useState<{ name: string; content: string }>();
  const [report, setReport] = useState<BreakLegacyImportReport>();
  const [applied, setApplied] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function choose(file?: File) {
    setBackup(undefined);
    setReport(undefined);
    setApplied(false);
    setError("");
    if (!file) return;
    if (file.size > maxFileSize) { setError("Scegli un file fino a 768 KiB."); return; }
    setPending(true);
    try {
      setBackup({ name: file.name, content: await file.text() });
    } catch {
      setError("Non è stato possibile leggere il file.");
    } finally { setPending(false); }
  }

  async function check() {
    if (!backup) return;
    setError("");
    setReport(undefined);
    setApplied(false);
    setPending(true);
    try {
      const preview = await missionRequest<BreakLegacyImportReport>(`${breakBase}/legacy/preview`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: backup.content }),
      });
      setReport(preview);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Anteprima non disponibile."); }
    finally { setPending(false); }
  }

  async function apply() {
    if (!backup || !report || applied) return;
    setError("");
    setPending(true);
    try {
      const result = await mutateMission<BreakLegacyImportReport>(`${breakBase}/legacy/apply`, "POST", {
        content: backup.content, digest: report.digest, confirm: true,
      });
      setReport(result);
      setApplied(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Importazione non riuscita."); }
    finally { setPending(false); }
  }

  return <section className="brk-panel" aria-label="Importazione archivio originale">
    <h2>Importa archivio originale</h2>
    <p>Scegli il backup JSON esportato dal vecchio THE BREAK o una copia HTML con i progressi incorporati. L’anteprima mostra quante voci verranno aggiunte.</p>
    <label>Backup THE BREAK<input type="file" accept=".json,.html,application/json,text/html" disabled={pending}
      onChange={(event) => void choose(event.target.files?.[0])} /></label>
    {backup && <p>File selezionato: {backup.name}</p>}
    <div className="brk-actions"><button type="button" onClick={() => void check()} disabled={!backup || pending}>Controlla backup</button></div>
    {pending && <p role="status">Attendere…</p>}
    {error && <p role="alert">{error}</p>}
    {report && <div>
      <h3>{applied ? "Risultato dell’importazione" : "Anteprima del backup"}</h3>
      <p role="status">{report.insert} {applied ? "aggiunte" : "da aggiungere"}, {report.unchanged} già salvate, {report.conflicts.length} in conflitto.</p>
      <ul>{Object.entries(report.counts).filter(([, count]) => count > 0).map(([kind, count]) => <li key={kind}>{labels[kind as keyof typeof labels]}: {count}</li>)}</ul>
      {report.warnings.map((warning) => <p key={warning}>{warning}</p>)}
      {!!report.conflicts.length && <details><summary>Conflitti preservati</summary>
        <p>Le versioni già archiviate restano disponibili. Verranno importate solo le nuove voci.</p>
        <ul>{report.conflicts.map(({ legacyId, kind }) => <li key={legacyId}>{labels[kind]} <code>{legacyId}</code></li>)}</ul>
      </details>}
      {!applied && report.insert > 0 && <button type="button" disabled={pending} onClick={() => void apply()}>Importa voci nuove</button>}
    </div>}
  </section>;
}
