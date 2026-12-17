import { useCallback, useEffect, useRef, useState } from "react";
import type { CypherAnnotation } from "@the-plan/contracts/world-cypher";
import { base, formatDate, request } from "../api";
import { Feedback, State, useAction } from "../ui";
import type { EditorApi } from "./Editor";
import { sectionName } from "./notebook";
import { goToLine } from "./Sheet";

/** What is being written in the panel and is not saved yet: it survives closing the panel and reloading the page. */
export interface CommentDraft { on: "page" | "line"; body: string; edits: Record<string, string> }
const empty: CommentDraft = { on: "page", body: "", edits: {} };
const draftKey = (textId: string) => `the-plan:cypher:comments:${textId}`;
function storedDraft(textId: string): CommentDraft {
  try { return { ...empty, ...JSON.parse(window.sessionStorage.getItem(draftKey(textId)) ?? "{}") as Partial<CommentDraft> }; } catch { return empty; }
}

/** Comments of a text, read again at every new version: only the API knows where each verse has gone. */
export function useComments(textId: string, version: number | undefined) {
  const [items, setItems] = useState<CypherAnnotation[] | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState(() => storedDraft(textId));
  const turn = useRef(0);
  const reload = useCallback(() => {
    const mine = ++turn.current;
    return request<{ items: CypherAnnotation[] }>(`${base}/texts/${textId}/annotations`).then(
      (result) => { if (mine === turn.current) { setItems(result.items); setError(undefined); } },
      (reason: unknown) => { if (mine === turn.current) setError(reason instanceof Error ? reason.message : "Commenti non disponibili."); });
  }, [textId]);
  useEffect(() => { if (version !== undefined) void reload(); }, [reload, version]);
  useEffect(() => {
    try {
      if (draft.body || Object.keys(draft.edits).length) window.sessionStorage.setItem(draftKey(textId), JSON.stringify(draft));
      else window.sessionStorage.removeItem(draftKey(textId));
    } catch { /* the draft lasts until the page is closed */ }
  }, [draft, textId]);
  const personal = items?.filter((entry) => entry.kind === "nota");
  return { personal, analysis: items?.filter((entry) => entry.kind !== "nota" && entry.status !== "rejected") ?? [], error, reload, draft, setDraft };
}
export type CommentsApi = ReturnType<typeof useComments>;

const plain = async <T,>(action: () => Promise<T>) => { try { return await action(); } catch (reason) { throw new Error(reason instanceof Error ? reason.message : "Operazione non riuscita.", { cause: reason }); } };
const short = (line: string) => (line.length > 64 ? `${line.slice(0, 62)}…` : line);

/** Comments of the owner, on the whole page or on a verse. They never touch the text. */
export default function Comments({ api, comments }: { api: EditorApi; comments: CommentsApi }) {
  const { draft, setDraft, personal, reload, analysis } = comments;
  const action = useAction();
  const [removed, setRemoved] = useState<CypherAnnotation | null>(null);
  const verses = api.draft.sections.flatMap((section) => section.lines.map((line, index) => ({ id: `${section.id}:${index}`, text: line.trim(), section: section.id }))).filter((line) => line.text);
  const chosen = verses.find((line) => line.id === api.chosenLine);
  const order = new Map(verses.map((line, index) => [line.id, index]));
  const onPage = personal?.filter((entry) => entry.anchor === "page") ?? [];
  const onLines = personal?.filter((entry) => entry.anchor === "line").sort((a, b) => (order.get(a.lineId!) ?? 0) - (order.get(b.lineId!) ?? 0)) ?? [];
  const lost = personal?.filter((entry) => entry.anchor === "lost") ?? [];

  async function add() {
    if (!draft.body.trim() || action.busy) return;
    const line = draft.on === "line" ? chosen : undefined;
    if (draft.on === "line" && !line) { action.setError("Scegli il verso da commentare."); return; }
    const saved = await action.run(() => plain(async () => {
      // the address of a verse is valid on the saved text: what is being written is saved first, never replaced
      if (line && !await api.saveNow()) throw new Error("Prima serve salvare il testo: controlla l'avviso in alto. Il commento resta qui.");
      return request<CypherAnnotation>(`${base}/texts/${api.text.id}/annotations`, { method: "POST", body: JSON.stringify({ kind: "nota", body: draft.body.trim(), ...(line ? { lineId: line.id, quote: line.text } : {}) }) });
    }), "Commento salvato.");
    if (saved) { setRemoved(null); setDraft((current) => ({ ...current, body: "" })); await reload(); }
  }
  async function edit(entry: CypherAnnotation, body: string) {
    const saved = await action.run(() => plain(() => request(`${base}/annotations/${entry.id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: entry.version, body: body.trim() }) })), "Commento aggiornato.");
    if (saved) stopEditing(entry.id);
    await reload();
  }
  async function remove(entry: CypherAnnotation, archived: boolean) {
    const saved = await action.run(() => plain(() => request<CypherAnnotation>(`${base}/annotations/${entry.id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: entry.version, archived }) })));
    if (saved) { setRemoved(archived ? saved : null); if (archived) stopEditing(entry.id); }
    await reload();
  }
  const stopEditing = (id: string) => setDraft((current) => ({ ...current, edits: Object.fromEntries(Object.entries(current.edits).filter(([key]) => key !== id)) }));

  const item = (entry: CypherAnnotation) => {
    const body = draft.edits[entry.id];
    const changed = entry.anchor === "line" && entry.currentLine !== entry.quote;
    return <li key={entry.id} className="cy-comment" data-anchor={entry.anchor}>
      {entry.anchor === "line" && <button type="button" className="cy-comment__verse" onClick={() => goToLine(entry.lineId!)} aria-label={`Vai al verso: ${entry.currentLine}`}>{entry.currentLine}</button>}
      {changed && <p className="cy-comment__was">Il verso è cambiato. Quando hai commentato era: <q>{entry.quote}</q></p>}
      {entry.anchor === "lost" && <p className="cy-comment__was">Questo verso è cambiato o non c'è più. Era: <q>{entry.quote || "verso non registrato"}</q></p>}
      {body === undefined ? <>
        <p className="cy-comment__body">{entry.body || entry.label}</p>
        <div className="cy-comment__foot"><span className="cy-meta">{formatDate(entry.updatedAt)}</span>
          {!api.readOnly && <span><button type="button" className="cy-quiet" onClick={() => setDraft((current) => ({ ...current, edits: { ...current.edits, [entry.id]: entry.body } }))}>Modifica</button>
            <button type="button" className="cy-quiet" disabled={action.busy} onClick={() => void remove(entry, true)}>Rimuovi</button></span>}</div>
      </> : <form className="cy-form" onSubmit={(event) => { event.preventDefault(); if (body.trim()) void edit(entry, body); }}>
        <label><span className="sr-only">Modifica il commento</span><textarea autoFocus rows={3} maxLength={4000} value={body} onChange={(event) => setDraft((current) => ({ ...current, edits: { ...current.edits, [entry.id]: event.target.value } }))} /></label>
        <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy || !body.trim()}>Salva</button><button type="button" className="cy-quiet" onClick={() => stopEditing(entry.id)}>Annulla</button></div>
      </form>}
    </li>;
  };

  return <>
    {!api.readOnly && <form className="cy-comments__new" aria-label="Nuovo commento" onSubmit={(event) => { event.preventDefault(); void add(); }}
      onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void add(); } }}>
      <div className="cy-pills" role="group" aria-label="Dove va il commento">
        <button type="button" aria-pressed={draft.on === "page"} onClick={() => setDraft({ ...draft, on: "page" })}>Tutta la pagina</button>
        <button type="button" aria-pressed={draft.on === "line"} disabled={!verses.length} onClick={() => setDraft({ ...draft, on: "line" })}>Un verso</button>
      </div>
      {draft.on === "line" && <label><span className="sr-only">Verso da commentare</span><select value={chosen?.id ?? ""} onChange={(event) => api.chooseLine(event.target.value)}>
        <option value="">Tocca un verso nella pagina, o sceglilo qui</option>
        {api.draft.sections.map((section) => { const own = verses.filter((line) => line.section === section.id); return own.length > 0 && <optgroup key={section.id} label={sectionName(api.draft.sections, section.id)}>{own.map((line) => <option key={line.id} value={line.id}>{short(line.text)}</option>)}</optgroup>; })}
      </select></label>}
      <label><span className="sr-only">Commento</span><textarea rows={3} maxLength={4000} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} placeholder={draft.on === "page" ? "Cosa funziona, cosa manca, cosa provare…" : "Una nota su questo verso…"} /></label>
      <div className="cy-actions"><button type="submit" className="cy-primary" disabled={action.busy || !draft.body.trim() || (draft.on === "line" && !chosen)}>Aggiungi commento</button></div>
    </form>}
    <Feedback error={action.error} done={action.done} />
    {removed && <p className="cy-done" role="status">Commento rimosso. <button type="button" className="cy-quiet" onClick={() => void remove(removed, false)}>Annulla</button></p>}
    <State loading={!personal && !comments.error} error={personal ? undefined : comments.error}>
      {personal?.length === 0 && <p className="cy-note">{api.readOnly ? "Nessun commento su questa pagina." : "Ancora nessun commento. Restano qui, accanto alla pagina, e non entrano nel testo."}</p>}
      {onPage.length > 0 && <section aria-label="Sulla pagina"><h3>Sulla pagina</h3><ul className="cy-comments">{onPage.map(item)}</ul></section>}
      {onLines.length > 0 && <section aria-label="Sui versi"><h3>Sui versi</h3><ul className="cy-comments">{onLines.map(item)}</ul></section>}
      {lost.length > 0 && <section aria-label="Verso non più presente"><h3>Verso non più presente</h3><ul className="cy-comments">{lost.map(item)}</ul></section>}
      {analysis.length > 0 && <details className="cy-fold"><summary>Annotazioni dell'analisi e di JARVIS ({analysis.length})</summary>
        <ul className="cy-rows">{analysis.map((entry) => <li key={entry.id}><span>{entry.label && <strong>{entry.label}</strong>}{entry.label && entry.body && ". "}{entry.body}{entry.status === "hypothesis" && <span className="cy-meta"> (ipotesi)</span>}</span></li>)}</ul></details>}
    </State>
  </>;
}
