import { useState } from "react";
import type { BreakAudio, BreakHistory, BreakInput, BreakItem, BreakKind } from "@the-plan/contracts/world-break";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { useMissionData } from "../../../missions/missionClient";
import { addBreak, asText, audioUrl, breakBase, breakHref, browserDate, changeBreak, missionMusicHref, musicArea, uploadBreakAudio, useBreakPage } from "../api";
import { breakForms, labIds } from "../forms";

export function BreakHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return <header className="brk-heading"><h1 id="page-title" tabIndex={-1}>{title}</h1>{children}</header>;
}

type Option = { id: string; title: string; archivedAt?: string | null };

function Picker({ name, label, url, current }: { name: string; label: string; url: string; current?: string | null }) {
  const values = useMissionData<Option[]>(url);
  const items = (values.data ?? []).filter((row) => !row.archivedAt || row.id === current);
  return <label>{label}<select name={name} defaultValue={current ?? ""}>
    <option value="">{values.loading ? "Caricamento…" : "Nessuno"}</option>
    {current && !items.some((row) => row.id === current) && <option value={current}>Riferimento esistente</option>}
    {items.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
  </select>{values.error && <small role="alert">{values.error}</small>}</label>;
}

export function BreakEditor({ kind, initial, defaults, fixed, fixedData, onClose, onDone }: {
  kind: BreakKind;
  initial?: BreakItem;
  defaults?: Partial<BreakInput>;
  fixed?: Partial<BreakInput>;
  fixedData?: Record<string, unknown>;
  onClose: () => void;
  onDone: (row: BreakItem) => void;
}) {
  const config = breakForms[kind];
  const [original] = useState(initial);
  const [error, setError] = useState("");
  const draft = useDraftForm(async (form, leaving) => {
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? "");
    const readOptional = (name: "projectId" | "goalId" | "taskId" | "resourceId") => data.has(name) ? value(name) || null : original?.[name];
    const payload: BreakInput = {
      title: value("title"), body: value("body"), state: value("state") || original?.state || "", date: value("date") || original?.date || null,
      projectId: readOptional("projectId"), goalId: readOptional("goalId"), taskId: readOptional("taskId"), resourceId: readOptional("resourceId"),
      ...fixed,
      data: { ...original?.data, ...Object.fromEntries((config?.fields ?? []).map(([name]) => [name, value("data-" + name)])), ...fixedData },
    };
    if (data.has("state")) payload.state = value("state");
    if (data.has("date")) payload.date = value("date") || null;
    setError("");
    try {
      const row = original ? await changeBreak(original, payload) : await addBreak(kind, payload);
      if (!leaving) onDone(row);
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito."); return false; }
  });
  return <form {...draft} className="brk-editor" aria-label={original ? "Modifica scheda musicale" : `Nuovo contenuto · ${config?.label ?? kind}`}>
    <div className="brk-fields">
      <label>Titolo<input name="title" defaultValue={original?.title ?? defaults?.title ?? fixed?.title} maxLength={200} required autoFocus /></label>
      {config?.date && <label>Data<input name="date" type="date" defaultValue={original?.date ?? browserDate()} /></label>}
      {config?.states && <label>Stato<select name="state" defaultValue={original?.state ?? ""}>
        <option value="">Scegli</option>{config.states.map((state) => <option key={state}>{state}</option>)}
      </select></label>}
    </div>
    <label>{config?.title ?? "Note e contenuto"}<textarea name="body" defaultValue={original?.body ?? defaults?.body} maxLength={24000} rows={4} /></label>
    {Boolean(config?.fields?.length || config?.links) && <details open>
      <summary>Dettagli e collegamenti</summary>
      <div className="brk-fields">{config?.fields?.map(([key, title, type]) => {
        const name = "data-" + key;
        const value = asText(original?.data[key] ?? defaults?.data?.[key] ?? fixedData?.[key]);
        if (type === "audio") return <Picker key={key} name={name} label={title} current={value} url={breakBase + "/audio"} />;
        return <label key={key}>{title}{type === "long" ? <textarea name={name} defaultValue={value} rows={2} maxLength={5000} />
          : <input name={name} type={type ?? "text"} defaultValue={value} maxLength={5000} />}</label>;
      })}
      {config?.links && <>
        {!fixed?.projectId && <Picker name="projectId" label="Progetto musicale" url={musicArea + "/projects"} current={original?.projectId} />}
        <Picker name="goalId" label="Obiettivo" url={musicArea + "/goals"} current={original?.goalId} />
        <Picker name="taskId" label="Missione musicale" url="/tasks?areaId=musica&limit=100" current={original?.taskId} />
        <Picker name="resourceId" label="Risorsa nell’area Musica" url={musicArea + "/resources"} current={original?.resourceId} />
      </>}
      </div>
    </details>}
    {error && <p role="alert">{error}</p>}
    <div className="brk-actions"><button type="submit">Salva</button><button type="button" onClick={() => void leaveEditor(onClose)}>Annulla</button></div>
  </form>;
}

export function BreakCollection({ kind, title, fixed, fixedData }: { kind: BreakKind; title?: string; fixed?: Partial<BreakInput>; fixedData?: Record<string, unknown> }) {
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const options = { q, offset: String(offset), archived: String(archived), ...(fixed?.projectId ? { projectId: fixed.projectId } : {}) };
  const page = useBreakPage(kind, options);
  return <section className="brk-panel">
    <h2>{title ?? "Archivio"}</h2>
    <div className="brk-actions">
      <form className="brk-actions" onSubmit={(event) => {
        event.preventDefault();
        setQ(String(new FormData(event.currentTarget).get("q") ?? "").trim());
        setOffset(0);
      }}><label>Cerca<input name="q" type="search" maxLength={180} /></label><button>Cerca</button></form>
      <label className="brk-check"><input type="checkbox" checked={archived} onChange={(e) => { setArchived(e.target.checked); setOffset(0); }} />Archiviati</label>
      {!archived && breakForms[kind] && <button type="button" disabled={adding} onClick={() => setAdding(true)}>Aggiungi · {breakForms[kind].label}</button>}
    </div>
    {adding && <BreakEditor kind={kind} fixed={fixed} fixedData={fixedData} onClose={() => setAdding(false)} onDone={() => setAdding(false)} />}
    {!page.loading && page.data?.items.length === 0 && <p>Nessuna scheda per questa vista.</p>}
    {page.loading && <p role="status">Caricamento…</p>}{page.error && <p role="alert">{page.error}</p>}
    <ul className="brk-list">{page.data?.items.map((row) => <li key={row.id}>
      <a href={breakHref("item/" + row.id)}>{row.title}</a><span>{[row.date, row.state, asText(row.data.artist)].filter(Boolean).join(" · ")}</span>
    </li>)}</ul>
    {page.data && (page.data.total > 24 || offset > 0) && <div className="brk-actions">
      <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 24))}>Precedente</button>
      <span>{page.data.total} schede</span>
      <button type="button" disabled={offset + 24 >= page.data.total} onClick={() => setOffset(offset + 24)}>Successiva</button>
    </div>}
  </section>;
}

export function BreakDetail({ id }: { id: string }) {
  const data = useMissionData<BreakItem>(`${breakBase}/record/${encodeURIComponent(id)}`);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const revisions = useMissionData<BreakHistory[]>(history ? `${breakBase}/record/${encodeURIComponent(id)}/history` : null);
  const row = data.data;
  if (data.loading) return <p role="status">Caricamento…</p>;
  if (!row || data.error) return <p role="alert">{data.error ?? "Scheda non disponibile."}</p>;
  const form = breakForms[row.kind];
  const back = row.kind === "version" || row.kind === "production" ? `workshop/${row.projectId}` : form?.section ?? "dashboard";
  const lab = asText(row.data.lab);
  const player = asText(row.data.audioId);
  async function archive(record: BreakItem) {
    setPending(true);
    setError("");
    try { await changeBreak(record, { archived: !record.archivedAt }); }
    catch (e) { setError(e instanceof Error ? e.message : "Operazione non riuscita."); }
    finally { setPending(false); }
  }
  return <article className="brk-panel">
    <a href={breakHref(back)}>Torna alla sezione</a>
    <BreakHeading title={row.title}><p>{[form?.label, row.date, row.state, row.archivedAt ? "Archiviata" : ""].filter(Boolean).join(" · ")}</p></BreakHeading>
    {editing && form ? <BreakEditor kind={row.kind} initial={row}
      fixed={row.kind === "production" || row.kind === "version" ? { projectId: row.projectId } : undefined}
      onClose={() => setEditing(false)} onDone={() => setEditing(false)} /> : <>
      {row.body && <p className="brk-text">{row.body}</p>}
      <dl className="brk-meta">{form?.fields?.filter(([key, , type]) => asText(row.data[key]) && type !== "audio").map(([key, label, type]) => <div key={key}>
        <dt>{label}</dt><dd>{type === "url" ? <a href={asText(row.data[key])} rel="noreferrer">Apri fonte</a> : asText(row.data[key])}</dd>
      </div>)}</dl>
      {player && <AudioPlayer id={player} label="Registrazione locale" />}
      <div className="brk-actions">
        {labIds.has(lab) && <a href={breakHref("lab/" + lab)}>Apri il laboratorio</a>}
        {row.projectId && <a href={breakHref("workshop/" + row.projectId)}>Progetto associato</a>}
        {row.taskId && <><a href={`#/task/${row.taskId}`}>Missione</a><a href={`#/calendar?task=${row.taskId}`}>Sessioni in calendario</a></>}
        {row.goalId && <a href={`#/strategy?entity=${row.goalId}`}>Obiettivo strategico</a>}
        {row.resourceId && <a href="#/settori/musica">Risorse dell’area</a>}
        {(row.kind === "practice" || row.kind === "activity") && <a href={missionMusicHref(row)}>Pianifica una missione</a>}
        {form && <button type="button" onClick={() => setEditing(true)}>Modifica</button>}
        {form && <button type="button" disabled={pending} onClick={() => void archive(row)}>{row.archivedAt ? "Ripristina" : "Archivia"}</button>}
        <button type="button" aria-expanded={history} onClick={() => setHistory(!history)}>Storico</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
    {history && <section><h2>Versioni precedenti</h2>{revisions.error && <p role="alert">{revisions.error}</p>}
      {revisions.data?.length === 0 && <p>Prima versione.</p>}
      {revisions.data?.map(({ version, snapshot }) => <details key={version}><summary>Versione {version} · {snapshot.title}</summary><p className="brk-text">{snapshot.body}</p></details>)}
    </section>}
  </article>;
}

export function AudioPlayer({ id, label }: { id: string; label: string }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  return <div className="brk-audio">{ready
    ? <audio controls preload="metadata" src={audioUrl(id)} aria-label={label} onError={() => setError(true)} />
    : <button type="button" onClick={() => setReady(true)}>{label}</button>}
    {error && <p role="alert">Il browser non riesce a riprodurre questo file.</p>}
  </div>;
}

export function AudioLibrary({ recent }: { recent?: (audio: BreakAudio) => void }) {
  const list = useMissionData<BreakAudio[]>(breakBase + "/audio");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  return <section className="brk-panel"><h2>Audio locale</h2>
    <form className="brk-editor" onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const file = data.get("file");
      if (!(file instanceof File) || !file.size) return;
      setBusy(true); setError(""); setStatus("");
      try {
        const entry = await uploadBreakAudio(file, String(data.get("title") || file.name), String(data.get("provenance") ?? ""));
        recent?.(entry);
        setStatus("Registrazione salvata nello storage locale.");
        form.reset();
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Caricamento non riuscito."); }
      finally { setBusy(false); }
    }}>
      <div className="brk-fields"><label>File audio<input name="file" type="file" accept=".wav,.mp3,.flac,.ogg,.opus" required /></label>
        <label>Titolo<input name="title" maxLength={200} /></label>
        <label>Fonte e diritti d’uso<input name="provenance" maxLength={600} required placeholder="Es. registrazione originale" /></label></div>
      <button type="submit" disabled={busy}>Salva file locale</button>
    </form>
    {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}{list.error && <p role="alert">{list.error}</p>}
    <ul className="brk-list">{list.data?.map((row) => <li key={row.id}><strong>{row.title}</strong><span>{row.provenance}</span>
      <AudioPlayer id={row.id} label="Mostra riproduttore" /></li>)}</ul>
  </section>;
}
