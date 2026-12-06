import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { MemoryKind, PersonalMemory } from "../../../../packages/contracts/memory.js";
import { aiRequest } from "./aiClient";

const kinds: { value: MemoryKind; label: string }[] = [
  { value: "fact", label: "Fatto" }, { value: "preference", label: "Preferenza" },
  { value: "interest", label: "Interesse" }, { value: "principle", label: "Principio" },
  { value: "decision", label: "Decisione" }, { value: "habit", label: "Abitudine" },
  { value: "goal", label: "Obiettivo" }, { value: "other", label: "Altro" },
];
const statusLabels: Record<PersonalMemory["status"], string> = {
  proposed: "Da confermare", confirmed: "Confermato", suspended: "Sospeso",
  superseded: "Superato", deleted: "Eliminato",
};

export function MemoryCenter({ connectionId, onOpenConversation }: {
  connectionId: string | null;
  onOpenConversation: (conversationId: string, messageId: string) => void;
}) {
  const [items, setItems] = useState<PersonalMemory[]>([]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftKind, setDraftKind] = useState<MemoryKind>("preference");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [replacing, setReplacing] = useState<string | null>(null);
  const [replacement, setReplacement] = useState("");

  const reload = useCallback(async (page = offset) => {
    const params = new URLSearchParams({ limit: "30", offset: String(page) });
    if (q) params.set("q", q);
    if (kind) params.set("kind", kind);
    if (status) params.set("status", status);
    try {
      const result = await aiRequest<{ items: PersonalMemory[]; hasMore: boolean }>(`/memory?${params}`);
      setItems(result.items); setHasMore(result.hasMore); setOffset(page); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Memoria locale non disponibile."); }
  }, [kind, offset, q, status]);

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams({ limit: "30", offset: "0" });
    if (q) params.set("q", q);
    if (kind) params.set("kind", kind);
    if (status) params.set("status", status);
    void aiRequest<{ items: PersonalMemory[]; hasMore: boolean }>(`/memory?${params}`).then(
      (result) => { if (live) { setItems(result.items); setHasMore(result.hasMore); setOffset(0); setError(""); } },
      (cause) => { if (live) setError(cause instanceof Error ? cause.message : "Memoria locale non disponibile."); },
    );
    return () => { live = false; };
  }, [kind, q, status]);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    setBusy(true);
    try {
      await aiRequest("/memory", { method: "POST", body: JSON.stringify({ kind: draftKind, content: draft.trim() }) });
      setDraft(""); await reload(0);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Salvataggio non riuscito."); }
    finally { setBusy(false); }
  }

  async function change(item: PersonalMemory, patch: object) {
    setBusy(true);
    try {
      await aiRequest(`/memory/${item.id}`, { method: "PATCH", body: JSON.stringify({ version: item.version, ...patch }) });
      setEditing(null); await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Modifica non riuscita. Ricarica il ricordo."); }
    finally { setBusy(false); }
  }

  async function remove(item: PersonalMemory) {
    if (!window.confirm("Eliminare questo ricordo dalla memoria di JARVIS? La fonte originale rimane disponibile.")) return;
    setBusy(true);
    try {
      await aiRequest(`/memory/${item.id}`, { method: "DELETE", body: JSON.stringify({ version: item.version }) });
      await reload();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Eliminazione non riuscita."); }
    finally { setBusy(false); }
  }

  async function replace(event: FormEvent, item: PersonalMemory) {
    event.preventDefault();
    if (!replacement.trim()) return;
    setBusy(true);
    try {
      await aiRequest(`/memory/${item.id}/replace`, { method: "POST", body: JSON.stringify({ version: item.version, content: replacement.trim() }) });
      setReplacing(null); setReplacement(""); await reload(0);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Sostituzione non riuscita. Il testo rimane disponibile."); }
    finally { setBusy(false); }
  }

  async function openSource(item: PersonalMemory) {
    if (item.source?.kind !== "conversation_message") return;
    try {
      const source = await aiRequest<{ conversationId: string; messageId: string }>(`/memory/sources/conversation_message/${item.source.id}`);
      onOpenConversation(source.conversationId, source.messageId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "La fonte non è più disponibile."); }
  }

  return <section className="jv-memory" aria-label="Memory Center">
    <header className="jv-memory__head"><h3>Memoria</h3><span>Ricordi locali verificabili</span></header>
    <form className="jv-memory__create" onSubmit={(event) => void create(event)}>
      <label>Ricorda
        <textarea value={draft} maxLength={4000} rows={2} onChange={(event) => setDraft(event.target.value)} placeholder="Un'informazione che vuoi conservare" />
      </label>
      <label>Tipo <select value={draftKind} onChange={(event) => setDraftKind(event.target.value as MemoryKind)}>{kinds.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></label>
      <button type="submit" disabled={busy || !draft.trim()}>Salva ricordo</button>
    </form>
    <div className="jv-memory__filters">
      <label>Cerca <input type="search" value={q} onChange={(event) => setQ(event.target.value)} /></label>
      <label>Tipo <select value={kind} onChange={(event) => setKind(event.target.value)}><option value="">Tutti</option>{kinds.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></label>
      <label>Stato <select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">Tutti</option><option value="confirmed">Confermati</option><option value="proposed">Da confermare</option><option value="suspended">Sospesi</option><option value="superseded">Superati</option></select></label>
    </div>
    {error && <p role="alert" className="jv-ai__alert">{error}</p>}
    {!error && items.length === 0 && <p>Nessun ricordo per questa ricerca.</p>}
    <ul className="jv-memory__list">{items.map((item) => <li key={item.id}>
      <div className="jv-memory__summary"><strong>{kinds.find((entry) => entry.value === item.kind)?.label}</strong><span>{statusLabels[item.status]}</span><span>{item.sensitivity === "sensitive" ? "Privato" : "Normale"}</span></div>
      {editing === item.id ? <form onSubmit={(event) => { event.preventDefault(); void change(item, { content: editText }); }}>
        <label className="sr-only" htmlFor={`memory-${item.id}`}>Modifica ricordo</label>
        <textarea id={`memory-${item.id}`} value={editText} onChange={(event) => setEditText(event.target.value)} rows={3} />
        <button disabled={busy || !editText.trim()}>Salva</button><button type="button" onClick={() => setEditing(null)}>Annulla</button>
      </form> : <p>{item.content}</p>}
      {replacing === item.id && <form onSubmit={(event) => void replace(event, item)}>
        <label>Nuovo ricordo<textarea value={replacement} maxLength={4000} rows={3} onChange={(event) => setReplacement(event.target.value)} /></label>
        <button disabled={busy || !replacement.trim()}>Conferma sostituzione</button>
        <button type="button" onClick={() => setReplacing(null)}>Annulla</button>
      </form>}
      <details><summary>Fonte e controlli</summary>
        <p>Fonte: {item.source?.title ?? (item.provenance === "explicit" ? "Inserita da te" : "Fonte non disponibile")}</p>
        {item.source?.kind === "conversation_message" && <button type="button" onClick={() => void openSource(item)}>Apri il passaggio originale</button>}
        <p>Aggiornata il {new Date(item.updatedAt).toLocaleDateString("it-IT")}. Versione {item.version}.</p>
        <p>Condivisa con {item.sharedConnectionIds.length} connessioni.</p>
        {item.supersedesId && <p>Sostituisce un ricordo precedente. La nuova condivisione richiede consenso esplicito.</p>}
        <div className="jv-memory__actions">
          <button type="button" disabled={busy} onClick={() => { setEditing(item.id); setEditText(item.content); }}>Modifica</button>
          {item.status === "proposed" && <button type="button" disabled={busy} onClick={() => void change(item, { status: "confirmed" })}>Conferma ricordo</button>}
          {item.status === "confirmed" && <button type="button" disabled={busy} onClick={() => { setReplacing(item.id); setReplacement(item.content); }}>Sostituisci</button>}
          {["confirmed", "suspended"].includes(item.status) && <button type="button" disabled={busy} onClick={() => void change(item, { status: item.status === "suspended" ? "confirmed" : "suspended" })}>{item.status === "suspended" ? "Riattiva" : "Sospendi"}</button>}
          {item.status === "confirmed" && <button type="button" disabled={busy} onClick={() => {
            if (item.sensitivity === "sensitive" && !window.confirm("Rendere questo ricordo condivisibile? Servirà comunque autorizzare separatamente una connessione.")) return;
            void change(item, item.sensitivity === "sensitive" ? { sensitivity: "normal" } : { sensitivity: "sensitive", sharedConnectionIds: [] });
          }}>{item.sensitivity === "sensitive" ? "Rendi condivisibile" : "Mantieni privata"}</button>}
          {connectionId && item.status === "confirmed" && item.sensitivity === "normal" && <button type="button" disabled={busy} onClick={() => void change(item, { sharedConnectionIds: item.sharedConnectionIds.includes(connectionId) ? item.sharedConnectionIds.filter((id) => id !== connectionId) : [...item.sharedConnectionIds, connectionId] })}>{item.sharedConnectionIds.includes(connectionId) ? "Revoca accesso" : "Consenti alla connessione attiva"}</button>}
          <button type="button" disabled={busy} onClick={() => void remove(item)}>Elimina</button>
        </div>
      </details>
    </li>)}</ul>
    <div className="jv-memory__pages"><button type="button" disabled={offset === 0 || busy} onClick={() => void reload(Math.max(0, offset - 30))}>Precedenti</button><button type="button" disabled={!hasMore || busy} onClick={() => void reload(offset + 30)}>Successivi</button></div>
  </section>;
}
