import { useState } from "react";
import type { WorldProject } from "@the-plan/contracts";
import type { BreakItem } from "@the-plan/contracts/world-break";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { mutateMission, useMissionData } from "../../../missions/missionClient";
import { asText, breakHref, missionMusicHref, musicArea, useBreakRows } from "../api";
import { AudioPlayer, BreakCollection, BreakEditor, BreakHeading } from "./Records";

export function Workshop({ section }: { section: string }) {
  if (section === "journal") return <StudioJournal />;
  if (section) return <Production id={section} />;
  return <ProjectList />;
}

function ProjectList() {
  const projects = useMissionData<WorldProject[]>(musicArea + "/projects");
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const filtered = projects.data?.filter((row) => !row.archivedAt && row.title.toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <BreakHeading title="The Workshop"><p>Progetti musicali, versioni e decisioni di studio.</p></BreakHeading>
    <div className="brk-actions"><a href={breakHref("workshop/journal")}>Studio Journal</a><a href={breakHref("crates/audio")}>Audio locale</a>
      <a href="#/mondo/briefcase/toolkit">Toolkit professionale</a><a href="#/strategy?section=economy">Registro economico</a></div>
    <section className="brk-panel"><h2>Produzioni</h2><div className="brk-actions">
      <label>Cerca progetti<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <button type="button" disabled={adding} onClick={() => setAdding(true)}>Nuovo progetto musicale</button>
    </div>
      {adding && <MusicProjectForm onClose={() => setAdding(false)} onSave={(row) => { window.location.hash = breakHref("workshop/" + row.id); }} />}
      {projects.loading && <p role="status">Caricamento…</p>}{projects.error && <p role="alert">{projects.error}</p>}
      {filtered?.length === 0 && <p>Nessun progetto musicale in questa vista.</p>}
      <ul className="brk-list">{filtered?.map((row) => <li key={row.id}><a href={breakHref("workshop/" + row.id)}>{row.title}</a>
        <span>{[row.genre, row.daw, row.bpm ? `${row.bpm} BPM` : ""].filter(Boolean).join(" · ")}</span></li>)}</ul>
    </section>
  </>;
}

function MusicProjectForm({ initial, onSave, onClose }: { initial?: WorldProject; onSave: (row: WorldProject) => void; onClose: () => void }) {
  const [snapshot] = useState(initial);
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const get = (key: string) => String(data.get(key) ?? "").trim();
    setError("");
    try {
      const row = await mutateMission<WorldProject>(musicArea + "/projects" + (snapshot ? "/" + snapshot.id : ""), snapshot ? "PATCH" : "POST", {
        title: get("title"), description: get("description") || null, bpm: get("bpm") ? Number(get("bpm")) : null,
        musicalKey: get("key") || null, genre: get("genre") || null, daw: get("daw") || null,
        ...(snapshot && { status: get("status"), expectedUpdatedAt: snapshot.updatedAt }),
      });
      if (!leaving) onSave(row);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); return false; }
  });
  return <form {...draft} className="brk-editor" aria-label="Progetto musicale">
    <label>Nome del progetto<input name="title" defaultValue={snapshot?.title} maxLength={160} required autoFocus /></label>
    <label>Descrizione<textarea name="description" rows={3} defaultValue={snapshot?.description ?? ""} maxLength={1000} /></label>
    <div className="brk-fields">
      <label>BPM<input name="bpm" type="number" min={1} max={999} defaultValue={snapshot?.bpm ?? ""} /></label>
      <label>Tonalità<input name="key" defaultValue={snapshot?.musicalKey ?? ""} maxLength={30} /></label>
      <label>Genere<input name="genre" defaultValue={snapshot?.genre ?? ""} maxLength={60} /></label>
      <label>DAW<input name="daw" defaultValue={snapshot?.daw ?? ""} maxLength={60} /></label>
      {snapshot && <label>Stato<select name="status" defaultValue={snapshot.status}><option value="PLANNED">Pianificato</option><option value="ACTIVE">Attivo</option><option value="PAUSED">In pausa</option><option value="COMPLETED">Completato</option></select></label>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="brk-actions"><button>Salva progetto</button><button type="button" onClick={() => void leaveEditor(onClose)}>Annulla</button></div>
  </form>;
}

function Production({ id }: { id: string }) {
  const project = useMissionData<WorldProject>(musicArea + "/projects/" + encodeURIComponent(id));
  const profiles = useBreakRows("production", { projectId: id });
  const versions = useBreakRows("version", { projectId: id });
  const [editing, setEditing] = useState<"project" | "profile" | "">("");
  const row = project.data;
  if (project.loading) return <p role="status">Caricamento del dossier…</p>;
  if (!row || project.error) return <p role="alert">{project.error ?? "Progetto musicale non disponibile."}</p>;
  const profile = profiles.data?.[0];

  return <>
    <a href={breakHref("workshop")}>Torna a The Workshop</a>
    <BreakHeading title={row.title}><p>{[row.bpm ? `${row.bpm} BPM` : "", row.musicalKey, row.genre, row.daw].filter(Boolean).join(" · ")}</p></BreakHeading>
    <section className="brk-panel"><h2>Dossier musicale</h2><p>{row.description || "Aggiungi una descrizione o compila il dossier."}</p>
      {profiles.error && <p role="alert">{profiles.error}</p>}
      {profile && <p className="brk-text">{profile.body}</p>}
      <div className="brk-actions">
        <button type="button" onClick={() => setEditing("project")} disabled={Boolean(editing)}>Modifica progetto</button>
        <button type="button" onClick={() => setEditing("profile")} disabled={Boolean(editing) || profiles.loading}>{profile ? "Modifica dossier" : "Aggiungi dossier"}</button>
        {profile && <a href={breakHref("item/" + profile.id)}>Metadati e fonti</a>}
        <a href={missionMusicHref({ projectId: id })}>Pianifica una missione</a><a href="#/strategy?section=economy">Economia e attribuzioni</a>
      </div>
      {editing === "project" && <MusicProjectForm initial={row} onClose={() => setEditing("")} onSave={() => setEditing("")} />}
      {editing === "profile" && <BreakEditor kind="production" initial={profile} fixed={{ projectId: id }} onClose={() => setEditing("")} onDone={() => setEditing("")} />}
    </section>
    <BreakCollection kind="version" title="Versioni della produzione" fixed={{ projectId: id }} />
    <CompareVersions rows={versions.data ?? []} />
    <BreakCollection kind="journal" title="Diario del progetto" fixed={{ projectId: id }} />
  </>;
}

function CompareVersions({ rows }: { rows: BreakItem[] }) {
  const versions = rows.filter((row) => asText(row.data.audioId));
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [active, setActive] = useState<"A" | "B">("A");
  const chosen = versions.find((row) => row.id === (active === "A" ? a : b));
  if (versions.length < 2) return null;
  return <section className="brk-panel"><h2>Confronto A/B</h2>
    <div className="brk-fields">
      <label>Versione A<select value={a} onChange={(e) => setA(e.target.value)}><option value="">Scegli</option>{versions.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>Versione B<select value={b} onChange={(e) => setB(e.target.value)}><option value="">Scegli</option>{versions.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
    </div>
    <div className="brk-actions"><button type="button" onClick={() => setActive("A")} aria-pressed={active === "A"}>Ascolta A</button>
      <button type="button" onClick={() => setActive("B")} aria-pressed={active === "B"}>Ascolta B</button></div>
    {chosen && <AudioPlayer key={chosen.id} id={asText(chosen.data.audioId)} label={chosen.title} />}
  </section>;
}

function StudioJournal() {
  const legacy = useBreakRows("legacy");
  const notes = legacy.data?.filter((row) => row.data.legacyKind === "journal");
  return <>
    <BreakHeading title="Studio Journal" /><BreakCollection kind="journal" title="Note di studio" />
    {legacy.error && <p role="alert">{legacy.error}</p>}
    {notes && notes.length > 0 && <section className="brk-panel"><h2>Note importate</h2>
      <ul className="brk-list">{notes.map((row) => <li key={row.id}><a href={breakHref("item/" + row.id)}>{row.title}</a>
        <span>{asText(row.data.date)}</span><p className="brk-text">{row.body}</p></li>)}</ul>
    </section>}
  </>;
}
