import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CypherAnnotation, CypherSection, CypherSectionKind, CypherText } from "@the-plan/contracts/world-cypher";
import { RequestError } from "../../../missions/missionClient";
import { base, href, mutate, request, useData } from "../api";
import { errorText } from "../ui";

const Analysis = lazy(() => import("./Analysis"));
const Revisions = lazy(() => import("./Revisions"));
const Workshop = lazy(() => import("./Workshop"));
const Performance = lazy(() => import("./Performance"));

export type Mode = "free" | "workshop" | "analysis" | "performance";
const modes: { id: Mode; label: string; hint: string }[] = [
  { id: "free", label: "Free Writing", hint: "Solo la pagina" },
  { id: "workshop", label: "Workshop", hint: "Pannelli contestuali" },
  { id: "analysis", label: "Analysis", hint: "Sillabe, rime, figure" },
  { id: "performance", label: "Performance", hint: "Lettura in esecuzione" },
];
export const sectionKinds: { id: CypherSectionKind; label: string }[] = [
  { id: "strofa", label: "Strofa" }, { id: "ritornello", label: "Ritornello" }, { id: "intro", label: "Intro" }, { id: "outro", label: "Outro" },
  { id: "bridge", label: "Bridge" }, { id: "barre", label: "Barre" }, { id: "verso-libero", label: "Versi liberi" }, { id: "monologo", label: "Monologo" }, { id: "altro", label: "Altro" },
];

export type Draft = Pick<CypherText, "title" | "form" | "concept" | "theme" | "genre" | "mood" | "pointOfView" | "bpm" | "beatRef" | "projectId" | "sections" | "notes" | "overrides">;
const fields: (keyof Draft)[] = ["title", "form", "concept", "theme", "genre", "mood", "pointOfView", "bpm", "beatRef", "projectId", "sections", "notes", "overrides"];
const pick = (t: CypherText): Draft => Object.fromEntries(fields.map((k) => [k, t[k]])) as Draft;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

let counter = 0;
export function newSectionId(existing: CypherSection[]) {
  let id = "";
  do { counter += 1; id = `s${Date.now().toString(36).slice(-4)}${counter}`; } while (existing.some((s) => s.id === id));
  return id;
}

export interface EditorApi {
  text: CypherText;
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  setSections: (sections: CypherSection[]) => void;
  annotations: CypherAnnotation[];
  reloadAnnotations: () => void;
  saveNow: (snapshot?: { note: string }) => Promise<void>;
  /** Replaces the document with a version returned by the server (idea inserted, restore…). */
  replace: (text: CypherText) => void;
  latestVersion: () => number;
}

/**
 * Editor dei testi: bozza locale, salvataggio automatico (1,5 s dopo l'ultima modifica) con versione attesa,
 * conflitti 409 senza perdita della bozza, quattro modalità che condividono la stessa bozza e la stessa posizione.
 */
export function Editor({ id, query }: { id: string; query: URLSearchParams }) {
  const mode = (modes.find((m) => m.id === query.get("mode"))?.id ?? "workshop") as Mode;
  const loaded = useData<CypherText>(`${base}/texts/${id}`);
  const [server, setServer] = useState<CypherText | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState<CypherText | null>(null);
  const [showRevisions, setShowRevisions] = useState(false);
  const [annotations, setAnnotations] = useState<CypherAnnotation[]>([]);
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef(false);
  const preserve = useRef(false);
  const latest = useRef<{ server: CypherText | null; draft: Draft | null }>({ server: null, draft: null });
  useLayoutEffect(() => { latest.current = { server, draft }; });

  // versione dal server: adottata solo se non c'è una bozza in sospeso (aggiornamento durante il render)
  const [seen, setSeen] = useState<CypherText | undefined>(undefined);
  if (loaded.data && loaded.data !== seen) {
    setSeen(loaded.data);
    if ((!server || loaded.data.version > server.version) && status !== "dirty" && status !== "saving") { setServer(loaded.data); setDraft(pick(loaded.data)); }
  }

  const reloadAnnotations = useCallback(() => {
    void request<{ items: CypherAnnotation[] }>(`${base}/texts/${id}/annotations`).then((r) => setAnnotations(r.items), () => undefined);
  }, [id]);
  useEffect(() => { reloadAnnotations(); }, [reloadAnnotations]);

  const saveNow = useCallback(async (snapshot?: { note: string }) => {
    const { server: current, draft: next } = latest.current;
    if (!current || !next || saving.current) return;
    const patch = Object.fromEntries(fields.filter((k) => !same(next[k], current[k])).map((k) => [k, next[k]]));
    if (!Object.keys(patch).length && !snapshot) { setStatus("saved"); return; }
    saving.current = true;
    setStatus("saving");
    try {
      const saved = await request<CypherText>(`${base}/texts/${id}`, { method: "PATCH", body: JSON.stringify({ expectedVersion: current.version, patch, snapshot: snapshot ?? null, preserve: preserve.current }) });
      preserve.current = false;
      setServer(saved);
      setConflict(null);
      const stillSame = same(latest.current.draft, next);
      setStatus(stillSame ? "saved" : "dirty");
      setMessage(snapshot ? `Versione salvata: «${snapshot.note || "senza nota"}».` : null);
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 409) { setConflict(reason.details.current as CypherText); setStatus("error"); }
      else { setStatus("error"); setMessage(errorText(reason)); }
    } finally { saving.current = false; }
  }, [id]);

  useEffect(() => {
    if (status !== "dirty" || conflict) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void saveNow(); }, 1500);
    return () => window.clearTimeout(timer.current);
  }, [draft, status, conflict, saveNow]);

  // salvataggio all'uscita dalla pagina (best effort) e avviso se ci sono modifiche non salvate
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (latest.current.server && latest.current.draft && fields.some((k) => !same(latest.current.draft![k], latest.current.server![k]))) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); void saveNow(); };
  }, [saveNow]);

  const update = useCallback((patch: Partial<Draft>) => { setDraft((d) => (d ? { ...d, ...patch } : d)); setStatus("dirty"); }, []);
  const setSections = useCallback((sections: CypherSection[]) => update({ sections }), [update]);

  if (loaded.error && !server) return <p className="cy-error" role="alert">{loaded.error}</p>;
  if (!server || !draft) return <p className="cy-state" role="status">Apertura del testo…</p>;
  const api: EditorApi = {
    text: server, draft, update, setSections, annotations, reloadAnnotations, saveNow,
    replace: (t) => { setServer(t); setDraft(pick(t)); setStatus("saved"); }, latestVersion: () => latest.current.server?.version ?? server.version,
  };

  async function archive() {
    if (!server) return;
    await saveNow();
    const result = await mutate<CypherText>(`${base}/texts/${id}/archive`, "POST", { expectedVersion: latest.current.server!.version, archived: !server.archivedAt }).catch((r: unknown) => { setMessage(errorText(r)); return null; });
    if (result) { setServer(result); setDraft(pick(result)); }
  }
  async function snapshot() {
    const note = window.prompt("Nota della versione (facoltativa):", "") ;
    if (note === null) return;
    await saveNow({ note });
  }
  const statusLabel = { saved: `Salvato · versione ${server.version}`, dirty: "Modifiche non salvate", saving: "Salvataggio…", error: "Non salvato" }[status];

  return <div className={`cy-editor is-${mode}`} data-focus={mode === "free" ? "on" : undefined}>
    <header className="cy-editor__bar">
      <a className="cy-editor__back" href={href("pen")} onClick={() => void saveNow()}>← Testi</a>
      <label className="sr-only" htmlFor="cy-title">Titolo</label>
      <input id="cy-title" className="cy-editor__title" value={draft.title} maxLength={160} onChange={(e) => update({ title: e.target.value })} />
      <nav className="cy-editor__modes" aria-label="Modalità di scrittura">
        {modes.map((m) => <a key={m.id} href={href(`pen/${id}`, { mode: m.id })} aria-current={m.id === mode ? "page" : undefined} title={m.hint}>{m.label}</a>)}
      </nav>
      <span className={`cy-editor__status is-${status}`} role="status">{statusLabel}</span>
      {mode !== "free" && <div className="cy-actions">
        <button type="button" onClick={() => void saveNow()} disabled={status === "saving"}>Salva</button>
        <button type="button" onClick={() => void snapshot()}>Salva versione</button>
        <button type="button" onClick={() => setShowRevisions((v) => !v)} aria-expanded={showRevisions}>Versioni</button>
        <button type="button" onClick={() => void archive()}>{server.archivedAt ? "Ripristina" : "Archivia"}</button>
      </div>}
    </header>
    {message && <p className="cy-done" role="status">{message}</p>}
    {server.archivedAt && <p className="cy-note">Testo archiviato: ripristinalo per modificarlo.</p>}
    {conflict && <div className="cy-conflict" role="alert">
      <p>Questo testo è stato salvato altrove (versione {conflict.version}). La tua bozza è ancora qui.</p>
      <div className="cy-actions">
        <button type="button" onClick={() => { preserve.current = true; setServer(conflict); setConflict(null); setStatus("dirty"); }}>Mantieni la mia bozza come nuova versione</button>
        <button type="button" onClick={() => { setServer(conflict); setDraft(pick(conflict)); setConflict(null); setStatus("saved"); }}>Usa la versione salvata</button>
      </div>
    </div>}
    <Suspense fallback={<p className="cy-state" role="status">Caricamento…</p>}>
      {showRevisions && <Revisions api={api} onRestored={(t) => { setServer(t); setDraft(pick(t)); setStatus("saved"); }} />}
      {mode === "free" && <div className="cy-free"><Sheet api={api} minimal /><p className="cy-free__exit"><a href={href(`pen/${id}`, { mode: "workshop" })}>Esci dalla scrittura libera</a> · {statusLabel}</p></div>}
      {mode === "workshop" && <Workshop api={api} />}
      {mode === "analysis" && <Analysis api={api} />}
      {mode === "performance" && <Performance api={api} />}
    </Suspense>
  </div>;
}

/** La pagina: sezioni modificabili. In scrittura libera spariscono etichette e controlli. */
export function Sheet({ api, minimal = false }: { api: EditorApi; minimal?: boolean }) {
  const { draft, setSections } = api;
  const sections = draft.sections;
  const change = (index: number, patch: Partial<CypherSection>) => setSections(sections.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const move = (index: number, delta: number) => {
    const next = [...sections];
    const [item] = next.splice(index, 1);
    next.splice(Math.max(0, Math.min(next.length, index + delta)), 0, item!);
    setSections(next);
  };
  return <div className={`cy-sheet cy-paper ${minimal ? "is-minimal" : ""}`}>
    {sections.map((section, index) => <section key={section.id} className="cy-sheet__section" aria-label={section.label || sectionKinds.find((k) => k.id === section.kind)?.label}>
      {!minimal && <div className="cy-sheet__head">
        <input aria-label="Nome della sezione" value={section.label} placeholder={sectionKinds.find((k) => k.id === section.kind)?.label} onChange={(e) => change(index, { label: e.target.value })} />
        <select aria-label="Tipo di sezione" value={section.kind} onChange={(e) => change(index, { kind: e.target.value as CypherSectionKind })}>
          {sectionKinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
        <span className="cy-sheet__tools">
          <button type="button" aria-label="Sposta su" onClick={() => move(index, -1)} disabled={index === 0}>↑</button>
          <button type="button" aria-label="Sposta giù" onClick={() => move(index, 1)} disabled={index === sections.length - 1}>↓</button>
          <button type="button" onClick={() => setSections([...sections.slice(0, index + 1), { ...section, id: newSectionId(sections), label: section.label ? `${section.label} (copia)` : "" }, ...sections.slice(index + 1)])}>Duplica</button>
          <button type="button" onClick={() => { if (sections.length > 1 && window.confirm("Eliminare questa sezione? Resterà nelle versioni precedenti.")) setSections(sections.filter((_, i) => i !== index)); }} disabled={sections.length <= 1}>Elimina</button>
        </span>
      </div>}
      <LinesArea value={section.lines} label={`Righe di ${section.label || "sezione " + (index + 1)}`} onChange={(lines) => change(index, { lines })} />
    </section>)}
    <button type="button" className="cy-sheet__add" onClick={() => setSections([...sections, { id: newSectionId(sections), kind: "strofa", label: "", lines: [""], note: "" }])}>+ Sezione</button>
  </div>;
}

function LinesArea({ value, onChange, label }: { value: string[]; onChange: (lines: string[]) => void; label: string }) {
  const text = useMemo(() => value.join("\n"), [value]);
  return <textarea className="cy-sheet__lines" aria-label={label} spellCheck lang="it" value={text} rows={Math.max(3, value.length + 1)}
    onChange={(e) => onChange(e.target.value.split("\n").map((l) => l.slice(0, 500)))} />;
}
