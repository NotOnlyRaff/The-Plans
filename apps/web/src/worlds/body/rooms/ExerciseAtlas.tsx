import { useMemo, useState } from "react";
import type { BodyAnatomy, BodyCoverageRow, BodyExercise, BodyExerciseSummary } from "@the-plan/contracts/world-body";
import { RequestError } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, bodyUpload, equipmentLabel, fileUrl, levelLabel, patternLabel, purposeLabel, useBody } from "../api";

const queryString = (filters: Record<string, string>) => new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();

/** Sprint 07 · Exercise Atlas: one canonical exercise per movement, multidimensional filters, coverage and explicit gaps. */
export function ExerciseAtlas({ query, navigate }: { query: URLSearchParams; navigate: (path: string, params?: Record<string, string | undefined>) => void }) {
  const filters = { q: query.get("q") ?? "", structure: query.get("struttura") ?? "", pattern: query.get("schema") ?? "", equipment: query.get("attrezzo") ?? "", purpose: query.get("scopo") ?? "", level: query.get("livello") ?? "", origin: query.get("origine") ?? "" };
  const list = useBody<{ items: BodyExerciseSummary[] }>(`/exercises?${queryString(filters)}`);
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const [tab, setTab] = useState<"elenco" | "copertura" | "nuovo">(query.get("vista") === "copertura" ? "copertura" : "elenco");
  const set = (key: string, value: string) => navigate("esercizi", { q: filters.q, struttura: filters.structure, schema: filters.pattern, attrezzo: filters.equipment, scopo: filters.purpose, livello: filters.level, origine: filters.origin, [key]: value || undefined });
  const names = useMemo(() => new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt])), [anatomy.data]);
  const muscleOptions = useMemo(() => (anatomy.data?.structures ?? []).filter((s) => ["region", "group", "muscle", "portion", "head"].includes(s.kind)), [anatomy.data]);

  return (
    <div className="atlas">
      <header className="body-head">
        <h1 id="page-title" tabIndex={-1}>Atlante esercizi</h1>
        <div className="seg" role="tablist" aria-label="Vista dell’atlante">
          {(["elenco", "copertura", "nuovo"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{{ elenco: "Esercizi", copertura: "Copertura", nuovo: "Nuovo esercizio" }[t]}</button>)}
        </div>
      </header>
      {tab === "elenco" && (
        <>
          <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
            <input type="search" aria-label="Cerca esercizio" placeholder="Cerca per nome o alias" defaultValue={filters.q} onChange={(e) => set("q", e.target.value)} />
            <select aria-label="Muscolo o regione" value={filters.structure} onChange={(e) => set("struttura", e.target.value)}>
              <option value="">Tutti i muscoli</option>
              {muscleOptions.map((s) => <option key={s.id} value={s.id}>{s.kind === "region" ? s.nameIt.toUpperCase() : `· ${s.nameIt}`}</option>)}
            </select>
            <select aria-label="Schema di movimento" value={filters.pattern} onChange={(e) => set("schema", e.target.value)}><option value="">Ogni schema</option>{Object.entries(patternLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select aria-label="Attrezzatura" value={filters.equipment} onChange={(e) => set("attrezzo", e.target.value)}><option value="">Ogni attrezzo</option>{Object.entries(equipmentLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select aria-label="Finalità" value={filters.purpose} onChange={(e) => set("scopo", e.target.value)}><option value="">Ogni finalità</option>{Object.entries(purposeLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select aria-label="Livello" value={filters.level} onChange={(e) => set("livello", e.target.value)}><option value="">Ogni livello</option>{Object.entries(levelLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select aria-label="Origine" value={filters.origin} onChange={(e) => set("origine", e.target.value)}><option value="">Catalogo e personali</option><option value="catalog">Catalogo</option><option value="personal">Personali</option><option value="import">Importati</option></select>
          </form>
          {list.error && <p className="body-error" role="alert">{list.error}</p>}
          {list.data && <p className="body-note" aria-live="polite">{list.data.items.length} esercizi{filters.structure ? ` per ${names.get(filters.structure) ?? filters.structure}` : ""}.</p>}
          <ul className="exercise-grid">
            {list.data?.items.map((e) => (
              <li key={e.id}>
                <a href={worldHref("body", `esercizi/${e.id}`)} className="exercise-tile">
                  <span className="exercise-tile__name">{e.nameIt}</span>
                  <span className="exercise-tile__meta">{patternLabel[e.pattern] ?? e.pattern} · {levelLabel[e.level]}{e.origin !== "catalog" ? " · personale" : ""}</span>
                  <span className="exercise-tile__muscles">{e.primary.map((p) => names.get(p) ?? p).join(", ")}</span>
                  <span className="exercise-tile__media">{e.hasMedia ? "Con immagine" : "Senza immagine"}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === "copertura" && <Coverage navigate={navigate} />}
      {tab === "nuovo" && <ExerciseForm structures={muscleOptions.map((s) => ({ id: s.id, nameIt: s.nameIt }))} onSaved={(id) => navigate(`esercizi/${id}`)} />}
    </div>
  );
}

function Coverage({ navigate }: { navigate: (path: string, params?: Record<string, string | undefined>) => void }) {
  const data = useBody<{ rows: BodyCoverageRow[] }>("/coverage");
  const [only, setOnly] = useState(false);
  if (!data.data) return <p className="body-loading" aria-busy="true">Calcolo la copertura…</p>;
  const rows = data.data.rows.filter((r) => !only || r.primary === 0);
  const max = Math.max(...data.data.rows.filter((r) => r.kind !== "region").map((r) => r.primary), 1);
  return (
    <section aria-label="Matrice di copertura">
      <p className="body-note">Numero di esercizi del catalogo (e personali) che allenano ogni struttura: conteggi reali, nessuna percentuale inventata. Una riga a zero è una lacuna dichiarata.</p>
      <label className="eco"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Solo lacune</label>
      <table className="coverage">
        <thead><tr><th scope="col">Struttura</th><th scope="col">Principale</th><th scope="col">Secondario</th><th scope="col">Stabilizzatore</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.structureId} className={`coverage__${r.kind}${r.primary === 0 ? " is-gap" : ""}`}>
              <th scope="row"><button onClick={() => navigate("esercizi", { struttura: r.structureId })}>{r.nameIt}</button></th>
              <td><span className="bar" style={{ width: `${Math.min(100, (r.primary / max) * 100)}%` }} />{r.primary}</td>
              <td>{r.secondary}</td><td>{r.stabilizer}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ExerciseForm({ structures, onSaved, initial }: { structures: { id: string; nameIt: string }[]; onSaved: (id: string) => void; initial?: BodyExercise }) {
  const [form, setForm] = useState({ nameIt: initial?.nameIt ?? "", pattern: initial?.pattern ?? "squat", level: initial?.level ?? "base", laterality: initial?.laterality ?? "bilateral", primary: initial?.primary ?? [] as string[], equipment: initial?.equipment ?? [] as string[], purposes: initial?.purposes ?? [] as string[], summary: initial?.summary ?? "", setup: initial?.setup ?? "", execution: (initial?.execution ?? []).join("\n") });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = (key: "equipment" | "purposes", v: string) => setForm((f) => ({ ...f, [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] }));
  const submit = async () => {
    setBusy(true); setError(null);
    const body = { ...form, execution: form.execution.split("\n").map((l) => l.trim()).filter(Boolean), ...(initial ? { version: initial.version } : {}) };
    try {
      const saved = initial ? await bodySend<BodyExercise>(`/exercises/${initial.id}`, "PUT", body) : await bodySend<{ id: string }>("/exercises", "POST", body);
      onSaved(saved.id);
    } catch (e) { setError(e instanceof RequestError ? e.message : "Salvataggio non riuscito."); } finally { setBusy(false); }
  };
  return (
    <form className="body-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <p className="body-note">Gli esercizi personali restano separati dal catalogo pubblico. Indica almeno un muscolo principale.</p>
      <label>Nome<input required maxLength={160} value={form.nameIt} onChange={(e) => setForm({ ...form, nameIt: e.target.value })} /></label>
      <div className="row">
        <label>Schema<select value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })}>{Object.entries(patternLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Livello<select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as typeof form.level })}>{Object.entries(levelLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Lateralità<select value={form.laterality} onChange={(e) => setForm({ ...form, laterality: e.target.value as typeof form.laterality })}><option value="bilateral">Bilaterale</option><option value="unilateral">Unilaterale</option><option value="alternating">Alternato</option></select></label>
      </div>
      <label>Muscoli principali<select multiple size={6} value={form.primary} onChange={(e) => setForm({ ...form, primary: [...e.target.selectedOptions].map((o) => o.value) })}>{structures.map((s) => <option key={s.id} value={s.id}>{s.nameIt}</option>)}</select></label>
      <fieldset><legend>Attrezzatura</legend>{Object.entries(equipmentLabel).map(([k, v]) => <label key={k} className="check"><input type="checkbox" checked={form.equipment.includes(k)} onChange={() => toggle("equipment", k)} />{v}</label>)}</fieldset>
      <fieldset><legend>Finalità</legend>{Object.entries(purposeLabel).map(([k, v]) => <label key={k} className="check"><input type="checkbox" checked={form.purposes.includes(k)} onChange={() => toggle("purposes", k)} />{v}</label>)}</fieldset>
      <label>Descrizione<textarea maxLength={1000} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
      <label>Posizione di partenza<textarea maxLength={1000} value={form.setup} onChange={(e) => setForm({ ...form, setup: e.target.value })} /></label>
      <label>Esecuzione (un passaggio per riga)<textarea value={form.execution} onChange={(e) => setForm({ ...form, execution: e.target.value })} /></label>
      {error && <p className="body-error" role="alert">{error}</p>}
      <button className="primary" disabled={busy || !form.nameIt.trim() || form.primary.length === 0}>{initial ? "Salva modifiche" : "Crea esercizio"}</button>
    </form>
  );
}

/** Exercise card: catalog content, media with provenance, personal notes, alternatives and history link. */
export function ExerciseCard({ id }: { id: string }) {
  const ex = useBody<BodyExercise>(`/exercises/${id}`);
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const [notes, setNotes] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const names = useMemo(() => new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt])), [anatomy.data]);
  if (ex.error) return <p className="body-error" role="alert">{ex.error}</p>;
  if (!ex.data) return <p className="body-loading" aria-busy="true">Carico la scheda…</p>;
  const e = ex.data;
  const muscles = (ids: string[]) => ids.map((m) => <a key={m} className="chip" href={worldHref("body", "anatomia", { s: m })}>{names.get(m) ?? m}</a>);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setStatus("Carico l’immagine…");
    try { await bodyUpload("exercise", e.id, file, { title: file.name, license: "personale" }); setStatus("Immagine salvata in locale."); } catch (err) { setStatus(err instanceof Error ? err.message : "Caricamento non riuscito."); }
  };
  return (
    <article className="exercise-card" aria-labelledby="page-title">
      <p className="eyebrow"><a href={worldHref("body", "esercizi")}>Atlante</a> · {patternLabel[e.pattern] ?? e.pattern} · {levelLabel[e.level]} · {e.origin === "catalog" ? "Catalogo THE PLAN" : e.origin === "import" ? "Importato" : "Personale"}</p>
      <h1 id="page-title" tabIndex={-1}>{e.nameIt}</h1>
      <p className="structure-card__en">{e.nameEn}{e.aliases.length ? ` · ${e.aliases.join(", ")}` : ""}</p>
      <div className="exercise-card__grid">
        <section>
          {e.summary && <p className="lead">{e.summary}</p>}
          {e.pattern === "unclassified" && <p className="callout">Schema di movimento non indicato nell’origine: modificalo per includerlo nei filtri.</p>}
          {e.setup && <><h2>Posizione</h2><p>{e.setup}</p></>}
          {e.execution.length > 0 && <><h2>Esecuzione</h2><ol>{e.execution.map((s) => <li key={s}>{s}</li>)}</ol></>}
          {e.cues.length > 0 && <><h2>Indicazioni</h2><ul>{e.cues.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {e.errors.length > 0 && <><h2>Errori comuni</h2><ul>{e.errors.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {e.note && <p className="callout">{e.note}</p>}
        </section>
        <aside>
          <h2>Muscoli</h2>
          <p><strong>Principali</strong> {muscles(e.primary)}</p>
          {e.secondary.length > 0 && <p><strong>Secondari</strong> {muscles(e.secondary)}</p>}
          {e.stabilizers.length > 0 && <p><strong>Stabilizzatori</strong> {muscles(e.stabilizers)}</p>}
          <p className="body-note">Attrezzatura: {e.equipment.map((q) => equipmentLabel[q] ?? q).join(", ") || "—"} · Finalità: {e.purposes.map((p) => purposeLabel[p] ?? p).join(", ") || "—"}</p>
          <h2>Immagini</h2>
          {e.media.length === 0 ? <p className="body-note">Nessuna immagine: THE PLAN non inventa né scarica immagini. Puoi aggiungere una tua foto (resta sul tuo computer).</p> : (
            <ul className="media">{e.media.map((m) => <li key={m.id}><img src={fileUrl(m.url)} alt={m.title} loading="lazy" /><small>{m.title} · {m.license}{m.author ? ` · ${m.author}` : ""}{m.origin === "import" ? " · importata" : ""}</small></li>)}</ul>
          )}
          <label className="upload">Aggiungi immagine (PNG o JPEG)<input type="file" accept="image/png,image/jpeg" onChange={(ev) => void upload(ev.target.files?.[0])} /></label>
          {status && <p className="body-note" role="status">{status}</p>}
          {(e.regressions.length > 0 || e.progressions.length > 0) && <>
            <h2>Varianti</h2>
            {e.regressions.length > 0 && <p><strong>Più facile</strong> {e.regressions.map((r) => <a key={r} className="chip" href={worldHref("body", `esercizi/${r}`)}>{e.variantNames[r] ?? r}</a>)}</p>}
            {e.progressions.length > 0 && <p><strong>Più difficile</strong> {e.progressions.map((r) => <a key={r} className="chip" href={worldHref("body", `esercizi/${r}`)}>{e.variantNames[r] ?? r}</a>)}</p>}
          </>}
          {e.alternatives.length > 0 && <><h2>Alternative</h2><p className="body-note">Stesso schema e muscoli principali in comune (dal catalogo, non un consiglio).</p><ul>{e.alternatives.map((a) => <li key={a.id}><a href={worldHref("body", `esercizi/${a.id}`)}>{a.nameIt}</a></li>)}</ul></>}
          <p><a className="more" href={worldHref("body", "storico", { esercizio: e.id })}>Storico personale →</a></p>
        </aside>
      </div>
      <section className="private-notes" aria-label="Note personali">
        <h2>Note personali</h2>
        <p className="body-note">Private: non fanno parte del catalogo e JARVIS non le legge.</p>
        <textarea value={notes ?? e.personalNotes ?? ""} onChange={(ev) => setNotes(ev.target.value)} rows={4} aria-label="Note personali sull’esercizio" />
        <button disabled={notes === null} onClick={() => void bodySend(`/exercises/${e.id}/notes`, "PUT", { notes: notes ?? "" }).then(() => { setNotes(null); setStatus("Note salvate."); }, (err: Error) => setStatus(err.message))}>Salva note</button>
      </section>
      {e.origin !== "catalog" && (
        <section aria-label="Modifica esercizio">
          <button onClick={() => setEditing(!editing)}>{editing ? "Chiudi modifica" : "Modifica esercizio"}</button>
          <button onClick={() => void bodySend(`/exercises/${e.id}/archive`, "POST", { archived: !e.archived })}>{e.archived ? "Ripristina" : "Archivia"}</button>
          {editing && <ExerciseForm initial={e} structures={(anatomy.data?.structures ?? []).filter((s) => ["group", "muscle", "portion", "head"].includes(s.kind))} onSaved={() => setEditing(false)} />}
        </section>
      )}
    </article>
  );
}
