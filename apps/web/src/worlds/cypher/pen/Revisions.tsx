import { useState } from "react";
import type { CypherRevision, CypherText } from "@the-plan/contracts/world-cypher";
import { base, formatDate, mutate, request, useData } from "../api";
import { Feedback, Panel, State, useAction } from "../ui";
import type { EditorApi } from "./Editor";
import { diffLines, flatten } from "./diff";

const reasons = { checkpoint: "Automatica", snapshot: "Versione salvata", restore: "Prima di un ripristino", import: "Importazione" } as const;

/** Cronologia: confronto riga per riga con la bozza attuale e ripristino (la versione corrente resta nella cronologia). */
export default function Revisions({ api, onRestored }: { api: EditorApi; onRestored: (text: CypherText) => void }) {
  const { data, loading, error } = useData<{ items: CypherRevision[] }>(`${base}/texts/${api.text.id}/revisions?v=${api.text.version}`);
  const [open, setOpen] = useState<CypherRevision | null>(null);
  const action = useAction();
  async function view(revision: CypherRevision) {
    await action.run(async () => setOpen(await request<CypherRevision>(`${base}/texts/${api.text.id}/revisions/${revision.id}`)));
  }
  async function restore(revision: CypherRevision) {
    if (!window.confirm(`Ripristinare la versione ${revision.version}? Lo stato attuale resterà nella cronologia.`)) return;
    await api.saveNow();
    await action.run(async () => {
      const text = await mutate<CypherText>(`${base}/texts/${api.text.id}/revisions/${revision.id}/restore`, "POST", { expectedVersion: api.latestVersion() });
      onRestored(text); setOpen(null);
    }, `Versione ${revision.version} ripristinata.`);
  }
  const diff = open?.snapshot ? diffLines(flatten(open.snapshot.sections), flatten(api.draft.sections)) : [];
  return <Panel title="Versioni" className="cy-revisions">
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna versione precedente: la cronologia si riempie mentre scrivi." : false}>
      <ul className="cy-rows">{data?.items.map((r) => <li key={r.id}>
        <span><strong>v{r.version}</strong> · {reasons[r.reason]}{r.note && ` · «${r.note}»`}<br /><span className="cy-meta">{formatDate(r.savedAt)} {new Date(r.savedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}</span></span>
        <span className="cy-actions"><button type="button" onClick={() => void view(r)}>Confronta</button><button type="button" onClick={() => void restore(r)} disabled={action.busy}>Ripristina</button></span>
      </li>)}</ul>
    </State>
    {open && <div className="cy-diff" aria-label={`Differenze tra la versione ${open.version} e la bozza attuale`}>
      <h3>v{open.version} → bozza attuale</h3>
      <p className="cy-meta"><span className="cy-diff__del">− solo nella v{open.version}</span> · <span className="cy-diff__add">+ solo nella bozza</span></p>
      <ol>{diff.map((d, i) => <li key={i} className={`cy-diff__${d.kind}`}><span aria-hidden="true">{d.kind === "add" ? "+" : d.kind === "del" ? "−" : " "}</span>{d.text || " "}</li>)}</ol>
      <button type="button" className="cy-link" onClick={() => setOpen(null)}>Chiudi il confronto</button>
    </div>}
    <Feedback error={action.error} done={action.done} />
  </Panel>;
}
