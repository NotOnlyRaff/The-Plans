import { useMemo, useState } from "react";
import type { BodyAnatomy, BodyExercise } from "@the-plan/contracts/world-body";
import { worldHref } from "../../registry";
import { bodySend, bodyUpload, fileUrl, levelLabel, patternLabel, purposeLabel, useBody } from "../api";
import { MissionLink } from "../missions";
import { groupForExercise } from "../muscleGroups";
import { equipmentText } from "./browse";
import { ExerciseForm } from "./ExerciseForm";

/** One exercise: how it is done, the muscles it trains (each opens on the 3D body), personal notes and images. */
export function ExerciseCard({ id }: { id: string }) {
  const ex = useBody<BodyExercise>(`/exercises/${encodeURIComponent(id)}`);
  const anatomy = useBody<BodyAnatomy>("/anatomy");
  const [notes, setNotes] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const names = useMemo(() => new Map((anatomy.data?.structures ?? []).map((s) => [s.id, s.nameIt])), [anatomy.data]);
  if (ex.error) return <p className="body-error" role="alert">{ex.error}</p>;
  if (!ex.data) return <p className="body-loading" aria-busy="true">Carico l’esercizio…</p>;
  const e = ex.data;
  const group = groupForExercise(e);
  const muscles = (label: string, ids: string[], primary = false) => ids.length > 0 && (
    <><dt>{label}</dt><dd className="pills">{ids.map((m) => <a key={m} className={`pill${primary ? " pill--primary" : ""}`} href={worldHref("body", "", { s: m })}>{names.get(m) ?? m}</a>)}</dd></>
  );
  const variants = (label: string, ids: string[]) => ids.length > 0 && (
    <><dt>{label}</dt><dd className="pills">{ids.map((r) => <a key={r} className="pill" href={worldHref("body", `esercizi/${r}`)}>{e.variantNames[r] ?? r}</a>)}</dd></>
  );
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setStatus("Carico l’immagine…");
    try { await bodyUpload("exercise", e.id, file, { title: file.name, license: "personale" }); setStatus("Immagine salvata in locale."); } catch (err) { setStatus(err instanceof Error ? err.message : "Caricamento non riuscito."); }
  };
  return (
    <article className="exercise" aria-labelledby="page-title">
      <header className="body-head">
        <div>
          <a className="back" href={worldHref("body", "esercizi", { regione: group?.region, gruppo: group?.id })}>← {group?.name ?? "Esercizi"}</a>
          <h1 id="page-title" tabIndex={-1}>{e.nameIt}</h1>
          <p className="body-note">{[e.nameEn, ...e.aliases].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="actions">
          <MissionLink primary title={`Eseguire ${e.nameIt}`}>+ Crea Missione su questo esercizio</MissionLink>
          <a className="button" href={worldHref("body", "schede")}>Vai alle Schede</a>
          <a className="button" href={worldHref("body", "schede", { vista: "storico", esercizio: e.id })}>Storico</a>
        </div>
      </header>
      {e.summary && <p className="lead">{e.summary}</p>}
      {e.note && <p className="callout">{e.note}</p>}
      <div className="exercise__grid">
        <section aria-label="Come si esegue" className="panel">
          {e.setup && <><h2>Posizione di partenza</h2><p>{e.setup}</p></>}
          {e.execution.length > 0 && <><h2>Esecuzione</h2><ol className="steps">{e.execution.map((s) => <li key={s}>{s}</li>)}</ol></>}
          {e.cues.length > 0 && <><h2>Indicazioni</h2><ul className="ticks">{e.cues.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {e.errors.length > 0 && <><h2>Errori comuni</h2><ul className="ticks ticks--warn">{e.errors.map((s) => <li key={s}>{s}</li>)}</ul></>}
          {!e.setup && e.execution.length === 0 && <p className="empty">Nessuna descrizione dell’esecuzione{e.origin === "catalog" ? "." : ": puoi aggiungerla da «Modifica esercizio»."}</p>}
        </section>
        <aside>
          <section className="panel" aria-label="Muscoli e attrezzatura">
            <h2>Muscoli</h2>
            <dl className="facts">
              {muscles("Principali", e.primary, true)}{muscles("Secondari", e.secondary)}{muscles("Stabilizzatori", e.stabilizers)}
              <dt>Attrezzatura</dt><dd>{equipmentText(e)}</dd>
              <dt>Livello</dt><dd>{levelLabel[e.level]}</dd>
              {e.pattern !== "unclassified" && <><dt>Schema</dt><dd>{patternLabel[e.pattern] ?? e.pattern}</dd></>}
              {e.purposes.length > 0 && <><dt>Finalità</dt><dd>{e.purposes.map((p) => purposeLabel[p] ?? p).join(", ")}</dd></>}
              {variants("Più facile", e.regressions)}{variants("Più difficile", e.progressions)}
            </dl>
          </section>
          {e.alternatives.length > 0 && (
            <section className="panel" aria-label="Alternative">
              <h2>Alternative</h2>
              <ul className="lines">{e.alternatives.slice(0, 5).map((a) => <li key={a.id}><a href={worldHref("body", `esercizi/${a.id}`)}>{a.nameIt}</a></li>)}</ul>
            </section>
          )}
        </aside>
      </div>
      <section className="panel" aria-label="Note e immagini personali">
        <h2>Note e immagini personali</h2>
        <p className="body-note">Restano sul tuo computer, fuori dal catalogo, e JARVIS non legge le note.</p>
        <textarea value={notes ?? e.personalNotes ?? ""} onChange={(ev) => setNotes(ev.target.value)} rows={4} aria-label="Note personali sull’esercizio" />
        {e.media.length > 0 && <ul className="media">{e.media.map((m) => <li key={m.id}><img src={fileUrl(m.url)} alt={m.title} loading="lazy" /><small>{m.title} · {m.license}{m.author ? ` · ${m.author}` : ""}{m.origin === "import" ? " · importata" : ""}</small></li>)}</ul>}
        <div className="actions">
          <button disabled={notes === null} onClick={() => void bodySend(`/exercises/${e.id}/notes`, "PUT", { notes: notes ?? "" }).then(() => { setNotes(null); setStatus("Note salvate."); }, (err: Error) => setStatus(err.message))}>Salva note</button>
          <label className="button">Aggiungi immagine<input className="sr-only" type="file" accept="image/png,image/jpeg" onChange={(ev) => void upload(ev.target.files?.[0])} /></label>
          {status && <p className="body-note" role="status">{status}</p>}
        </div>
      </section>
      {e.origin !== "catalog" && (
        <section aria-label="Modifica esercizio">
          <div className="actions">
            <button onClick={() => setEditing(!editing)}>{editing ? "Chiudi modifica" : "Modifica esercizio"}</button>
            <button onClick={() => void bodySend(`/exercises/${e.id}/archive`, "POST", { archived: !e.archived }).catch((err: Error) => setStatus(err.message))}>{e.archived ? "Ripristina" : "Archivia"}</button>
          </div>
          {editing && <ExerciseForm key={e.version} initial={e} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />}
        </section>
      )}
    </article>
  );
}
