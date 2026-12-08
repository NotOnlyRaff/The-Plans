import { useState } from "react";
import type { TaskDetail as TaskRecord } from "@the-plan/contracts";
import { useDraftForm } from "./draftGuard";
import { announceMissionChange, mutateMission } from "./missionClient";

export function TaskMaterials({ task }: { task: TaskRecord }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const upload = useDraftForm(async (form) => {
    const file = (new FormData(form).get("attachment") as File | null);
    if (!file || !file.size) return false;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/tasks/${task.id}/attachments`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => undefined) as { message?: string } | undefined;
        throw new Error(detail?.message ?? "Caricamento non riuscito.");
      }
      form.reset(); announceMissionChange(); setMessage("Allegato caricato."); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Caricamento non riuscito."); return false; }
    finally { setBusy(false); }
  });

  async function change(path: string, method: "POST" | "DELETE", success: string) {
    setBusy(true); setError(""); setMessage("");
    try { await mutateMission(path, method); setMessage(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Operazione non riuscita."); }
    finally { setBusy(false); }
  }

  return <section className="architect-materials architect-documents" aria-label="Documenti della missione">
    <h2>Documenti</h2>
    <ul>{task.attachments.map((file) => <li key={file.id}>
      <span>{file.filename} · {Math.ceil(file.size / 1024)} KB</span>
      {!file.deletedAt ? <><a href={`/api/tasks/${task.id}/attachments/${file.id}`}>Scarica</a><button type="button" disabled={busy || !!task.deletedAt} onClick={() => void change(`/tasks/${task.id}/attachments/${file.id}`, "DELETE", "Allegato nel cestino.")}>Rimuovi</button></>
        : <button type="button" disabled={busy || !!task.deletedAt} onClick={() => void change(`/tasks/${task.id}/attachments/${file.id}/restore`, "POST", "Allegato ripristinato.")}>Ripristina</button>}
    </li>)}</ul>
    {!task.deletedAt && <details className="architect-disclosure">
      <summary>Aggiungi documento</summary>
      <form {...upload}><label>File PDF, PNG o JPEG<input type="file" name="attachment" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" required /></label>
        <button disabled={busy}>Carica documento</button></form>
    </details>}
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
  </section>;
}
