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
const kindLabel = (kind: MemoryKind) => kinds.find((entry) => entry.value === kind)?.label ?? kind;

/** Sprint 05.8 · stato leggibile: proposta, superata, sospesa, privata, condivisa o solo locale. */
export function memoryState(item: PersonalMemory): { key: "proposed" | "superseded" | "suspended" | "private" | "shared" | "local"; label: string } {
  if (item.status === "proposed") return { key: "proposed", label: "Suggerita" };
  if (item.status === "superseded") return { key: "superseded", label: "Superata" };
  if (item.status === "suspended") return { key: "suspended", label: "Sospesa · JARVIS non la usa" };
  if (item.sensitivity === "sensitive") return { key: "private", label: "Privata · mai inviata" };
  if (item.sharedConnectionIds.length) return { key: "shared", label: `Condivisa con ${item.sharedConnectionIds.length} ${item.sharedConnectionIds.length === 1 ? "connessione" : "connessioni"}` };
  return { key: "local", label: "Solo locale" };
}
const provenanceLabels: Record<PersonalMemory["provenance"], string> = {
  explicit: "Inserita da te", extracted: "Estratta da un tuo messaggio, su tua richiesta", inferred: "Dedotta",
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
  const [suggestedKey, setSuggestedKey] = useState(0);
  const listed = status === "proposed" ? items : items.filter((item) => item.status !== "proposed");

  const reload = useCallback(async (page = offset) => {
    const params = new URLSearchParams({ limit: "30", offset: String(page) });
    if (q) params.set("q", q);
    if (kind) params.set("kind", kind);
    if (status) params.set("status", status);
    try {
      const result = await aiRequest<{ items: PersonalMemory[]; hasMore: boolean }>(`/memory?${params}`);
      setItems(result.items); setHasMore(result.hasMore); setOffset(page); setError(""); setSuggestedKey((current) => current + 1);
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
    if (!window.confirm("Dimenticare questo ricordo? JARVIS non lo userà più; la conversazione o il dato da cui proviene rimane disponibile.")) return;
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
    <SuggestedMemories refreshKey={suggestedKey} onChanged={() => void reload()} onOpenSource={(item) => void openSource(item)} />
    {!error && listed.length === 0 && <p>Nessun ricordo per questa ricerca.</p>}
    <ul className="jv-memory__list">{listed.map((item) => <li key={item.id} data-state={memoryState(item).key}>
      <div className="jv-memory__summary"><strong>{kindLabel(item.kind)}</strong><span className="jv-memory__state" data-state={memoryState(item).key}>{memoryState(item).label}</span><span>{statusLabels[item.status]}</span></div>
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
        <p>Provenienza: {provenanceLabels[item.provenance]}{item.source?.title ? ` · «${item.source.title}»` : ""}{item.source?.observedAt ? ` · ${new Date(item.source.observedAt).toLocaleDateString("it-IT")}` : ""}</p>
        {item.source?.kind === "conversation_message" && <button type="button" onClick={() => void openSource(item)}>Apri il passaggio originale</button>}
        <p>Aggiornata il {new Date(item.updatedAt).toLocaleDateString("it-IT")}. Versione {item.version}.</p>
        <p>{item.sensitivity === "sensitive" ? "Privata: non viene inviata a nessuna connessione." : item.sharedConnectionIds.length ? `Inviabile solo a ${item.sharedConnectionIds.length} ${item.sharedConnectionIds.length === 1 ? "connessione autorizzata" : "connessioni autorizzate"}, e solo se l'autorizzazione «memoria» lo consente.` : "Resta sul computer: nessuna connessione la riceve."}</p>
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
          <button type="button" disabled={busy} onClick={() => void remove(item)}>Dimentica</button>
        </div>
        <p className="jv-memory__hint">Sospendi: JARVIS smette di usarla, puoi riattivarla. Revoca accesso: resta locale, la connessione non la riceve più. Dimentica: il ricordo sparisce, la fonte originale resta. Per eliminare la fonte elimina la conversazione dalla Chat.</p>
      </details>
    </li>)}</ul>
    <div className="jv-memory__pages"><button type="button" disabled={offset === 0 || busy} onClick={() => void reload(Math.max(0, offset - 30))}>Precedenti</button><button type="button" disabled={!hasMore || busy} onClick={() => void reload(offset + 30)}>Successivi</button></div>
  </section>;
}

/**
 * Sprint 05.8 · memorie suggerite: nascono solo da una tua richiesta esplicita su un messaggio (nessuna estrazione continua),
 * restano private e non usate finché non le accetti. Per ognuna: contenuto, categoria, fonte, motivo, riservatezza,
 * eventuali ricordi simili già confermati e regole di condivisione.
 */
function SuggestedMemories({ refreshKey, onChanged, onOpenSource }: { refreshKey: number; onChanged: () => void; onOpenSource: (item: PersonalMemory) => void }) {
  const [items, setItems] = useState<PersonalMemory[]>([]);
  const [similar, setSimilar] = useState<Record<string, PersonalMemory[]>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<MemoryKind>("fact");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    void aiRequest<{ items: PersonalMemory[] }>("/memory?status=proposed&limit=50").then(async (result) => {
      const found: Record<string, PersonalMemory[]> = {};
      await Promise.all(result.items.map(async (item) => {
        const words = item.content.split(/\s+/u).filter((word) => word.length > 3).slice(0, 4).join(" ");
        if (!words) return;
        const params = new URLSearchParams({ q: words, kind: item.kind, status: "confirmed", limit: "3" });
        found[item.id] = (await aiRequest<{ items: PersonalMemory[] }>(`/memory?${params}`).catch(() => ({ items: [] }))).items;
      }));
      if (live) { setItems(result.items); setSimilar(found); setError(""); }
    }, (cause) => { if (live) setError(cause instanceof Error ? cause.message : "Memorie suggerite non disponibili."); });
    return () => { live = false; };
  }, [refreshKey, tick]);

  async function decide(item: PersonalMemory, action: "accept" | "edit" | "reject") {
    setBusy(true); setError(""); setNotice("");
    try {
      if (action === "reject") {
        await aiRequest(`/memory/${item.id}`, { method: "DELETE", body: JSON.stringify({ version: item.version }) });
        setNotice("Suggerimento rifiutato: JARVIS non lo userà. Il messaggio originale resta nella conversazione.");
      } else {
        const patch = action === "edit" ? { content: text.trim(), status: "confirmed" } : { status: "confirmed" };
        if (action === "edit" && kind !== item.kind && item.source?.kind === "conversation_message") {
          // Il tipo non si cambia con PATCH: nuovo suggerimento con la stessa fonte e il tipo scelto, confermato; il precedente si scarta.
          const next = await aiRequest<PersonalMemory>("/memory/proposals", { method: "POST", body: JSON.stringify({ kind, content: text.trim(), sourceMessageId: item.source.id }) });
          await aiRequest(`/memory/${next.id}`, { method: "PATCH", body: JSON.stringify({ version: next.version, status: "confirmed" }) });
          await aiRequest(`/memory/${item.id}`, { method: "DELETE", body: JSON.stringify({ version: item.version }) });
        } else {
          await aiRequest(`/memory/${item.id}`, { method: "PATCH", body: JSON.stringify({ version: item.version, ...patch }) });
        }
        setNotice("Ricordo accettato: resta privato finché non lo rendi condivisibile e autorizzi una connessione.");
      }
      setEditing(null); setTick((current) => current + 1); onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Operazione non riuscita. Ricarica la memoria."); }
    finally { setBusy(false); }
  }

  if (!items.length && !error && !notice) return null;
  return <section className="jv-memory__suggested" aria-label="Memorie suggerite">
    <h4>Memorie suggerite <small>· {items.length} da valutare</small></h4>
    {error && <p role="alert" className="jv-ai__alert">{error}</p>}
    {notice && <p role="status" className="jv-ai__detail">{notice}</p>}
    <ul className="jv-memory__list">{items.map((item) => <li key={item.id} data-state="proposed">
      <div className="jv-memory__summary"><strong>{kindLabel(item.kind)}</strong><span className="jv-memory__state" data-state="proposed">Suggerita</span><span>{item.sensitivity === "sensitive" ? "Privata finché non decidi" : "Normale"}</span></div>
      {editing === item.id ? <form onSubmit={(event) => { event.preventDefault(); void decide(item, "edit"); }}>
        <label>Testo del ricordo<textarea value={text} maxLength={4000} rows={3} onChange={(event) => setText(event.target.value)} /></label>
        <label>Tipo <select value={kind} onChange={(event) => setKind(event.target.value as MemoryKind)}>{kinds.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></label>
        <div className="jv-memory__actions"><button disabled={busy || !text.trim()}>Salva e accetta</button><button type="button" onClick={() => setEditing(null)}>Annulla</button></div>
      </form> : <p>{item.content}</p>}
      <dl className="jv-memory__facts">
        <dt>Fonte</dt><dd>{item.source?.title ? `Conversazione «${item.source.title}»` : "Non disponibile"}{item.source?.observedAt ? `, ${new Date(item.source.observedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}` : ""}</dd>
        <dt>Motivo</dt><dd>{provenanceLabels[item.provenance]}: va confermato prima che JARVIS lo usi.</dd>
        <dt>Condivisione</dt><dd>Dopo l'accettazione resta privato. Per inviarlo a un modello servono «Rendi condivisibile», il consenso per la connessione e l'autorizzazione «memoria».</dd>
        {similar[item.id]?.length ? <><dt>Ricordi simili già confermati</dt><dd><ul>{(similar[item.id] ?? []).map((other) => <li key={other.id}>{other.content}</li>)}</ul><small>Se lo sostituisce, accettalo e poi usa «Sostituisci» sul ricordo precedente.</small></dd></> : null}
      </dl>
      <div className="jv-memory__actions">
        <button type="button" disabled={busy} onClick={() => void decide(item, "accept")}>Accetta</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(item.id); setText(item.content); setKind(item.kind); }}>Modifica e accetta</button>
        <button type="button" disabled={busy} onClick={() => void decide(item, "reject")}>Rifiuta</button>
        {item.source?.kind === "conversation_message" && <button type="button" onClick={() => onOpenSource(item)}>Apri la fonte</button>}
      </div>
    </li>)}</ul>
  </section>;
}
