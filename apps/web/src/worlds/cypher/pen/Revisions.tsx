import { useState } from "react";
import type { CypherRevision } from "@the-plan/contracts/world-cypher";
import { base, formatDate, request, useData } from "../api";
import { Drawer, Feedback, State, useAction } from "../ui";
import type { EditorApi } from "./Editor";
import { diffLines, flatten } from "./diff";

const reasons = { checkpoint: "Automatica", snapshot: "Versione salvata", restore: "Prima di un ripristino", import: "Importazione" } as const;

/** History: a named version now, line by line comparison with the draft, restore (the present state stays in the history). */
export default function Revisions({ api, onClose }: { api: EditorApi; onClose: () => void }) {
  const [saves, setSaves] = useState(0);
  const { data, loading, error } = useData<{ items: CypherRevision[] }>(`${base}/texts/${api.text.id}/revisions?v=${api.text.version}.${saves}`);
  const [open, setOpen] = useState<CypherRevision | null>(null);
  const [note, setNote] = useState("");
  const action = useAction();
  async function keep() {
    const kept = await action.run(async () => { if (!await api.saveNow({ note: note.trim() })) throw new Error("Versione non salvata: controlla l'avviso sul testo."); return true; }, "Versione salvata.");
    if (kept) { setNote(""); setSaves(saves + 1); }
  }
  const view = (revision: CypherRevision) => action.run(async () => setOpen(await request<CypherRevision>(`${base}/texts/${api.text.id}/revisions/${revision.id}`)));
  async function restore(revision: CypherRevision) {
    if (!window.confirm(`Ripristinare la versione ${revision.version}? Lo stato attuale resterà nella cronologia.`)) return;
    await action.run(async () => { await api.restore(revision.id); setOpen(null); }, `Versione ${revision.version} ripristinata.`);
  }
  const diff = open?.snapshot ? diffLines(flatten(open.snapshot.sections), flatten(api.draft.sections)) : [];
  return <Drawer eyebrow={api.text.title} title="Revisioni" onClose={onClose}>
    {!api.text.archivedAt && <form className="cy-inline" onSubmit={(event) => { event.preventDefault(); void keep(); }}>
      <label className="cy-grow"><span className="sr-only">Nota della versione</span><input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Nota, per esempio: prima stesura" /></label>
      <button type="submit" className="cy-primary" disabled={action.busy}>Salva versione</button>
    </form>}
    <Feedback error={action.error} done={action.done} />
    {open && <div className="cy-diff" aria-label={`Differenze tra la versione ${open.version} e la bozza attuale`}>
      <h3>Dalla versione {open.version} alla bozza attuale</h3>
      <p className="cy-meta"><span className="cy-diff__del">− solo nella versione {open.version}</span> · <span className="cy-diff__add">+ solo nella bozza</span></p>
      <ol>{diff.map((entry, index) => <li key={index} className={`cy-diff__${entry.kind}`}><span aria-hidden="true">{entry.kind === "add" ? "+" : entry.kind === "del" ? "−" : " "}</span>{entry.text || " "}</li>)}</ol>
      <button type="button" className="cy-quiet" onClick={() => setOpen(null)}>Chiudi il confronto</button>
    </div>}
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna versione precedente: la cronologia si riempie mentre scrivi." : undefined}>
      <ul className="cy-rows">{data?.items.map((revision) => <li key={revision.id}>
        <span>{reasons[revision.reason]}{revision.note && `: «${revision.note}»`}<br /><span className="cy-meta">versione {revision.version} · {formatDate(revision.savedAt)}, {new Date(revision.savedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span></span>
        <span className="cy-actions"><button type="button" className="cy-quiet" onClick={() => void view(revision)}>Confronta</button>{!api.text.archivedAt && <button type="button" className="cy-quiet" onClick={() => void restore(revision)} disabled={action.busy}>Ripristina</button>}</span>
      </li>)}</ul>
    </State>
  </Drawer>;
}
