import { useState } from "react";
import type { AcademyImportPreview, AcademyPeriod, AcademySubject } from "@the-plan/contracts/world-academy";
import { RequestError } from "../../../missions/missionClient";
import { academySend, errorText, materialLabel, moduleLabel, subjectKindLabel, useAcademy } from "../api";
import { BookmarkSwatch } from "../book/Bookmarks";
import { chapterPath } from "../book/locations";
import { Action, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, num, val } from "../ui";
import { QuickChapter } from "./Front";
import type { Ctx, Spread } from "./types";

/** Sprint 07 · bookmark and chapter management, archive and imports. Removing a bookmark never removes its chapter. */
export const manageSpread = (ctx: Ctx): Spread => ({ left: <ChapterList ctx={ctx} />, right: <ChapterEditor ctx={ctx} />, heads: ["Materie", ctx.query.has("capitolo") ? "Gestione" : "Nuovo capitolo"] });
export const archiveSpread = (ctx: Ctx): Spread => ({ left: <Archived />, right: <Importer ctx={ctx} />, heads: ["Archivio", "Importazioni"] });

function ChapterList({ ctx }: { ctx: Ctx }) {
  const selected = ctx.query.get("capitolo");
  const [filter, setFilter] = useState("");
  const [ordering, setOrdering] = useState(false);
  const matches = new Set(ctx.subjects.filter((s) => s.title.toLocaleLowerCase("it").includes(filter.trim().toLocaleLowerCase("it"))));
  const reorder = (index: number, delta: number) => {
    const ids = ctx.subjects.map((s) => s.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return Promise.resolve();
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    return academySend("/subjects/reorder", "POST", { ids });
  };
  return (
    <div>
      <PageTitle kicker="Indice del libro" id="page-title">Materie</PageTitle>
      {ctx.subjects.length === 0 && <Empty>Nessun capitolo attivo.</Empty>}
      {ctx.subjects.length > 0 && <Field label="Trova una materia"><input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Cerca per titolo" /></Field>}
      {filter && !matches.size && <Empty>Nessuna materia trovata.</Empty>}
      <div className="row">
        <a className="add-subject" href={href("materie", { nuova: "1" })}>+ Aggiungi materia</a>
        {!filter && ctx.subjects.length > 1 && <button type="button" className="link" aria-pressed={ordering} onClick={() => setOrdering(!ordering)}>{ordering ? "Fine riordino" : "Riordina"}</button>}
      </div>
      <ol className="manage-list">
        {ctx.subjects.map((s, i) => matches.has(s) && (
          <li key={s.id} aria-current={s.id === selected ? "true" : undefined}>
            {s.bookmark ? <BookmarkSwatch subject={{ ...s, bookmark: s.bookmark }} /> : <span className="toc__nomark" title="Senza segnalibro">—</span>}
            <a href={href(chapterPath(s.id))}>{s.title}</a>
            <span className="muted small">{subjectKindLabel[s.kind]}{s.bookmark && !s.bookmark.visible ? " · segnalibro nascosto" : ""}</span>
            <a className="manage-edit" aria-label={`Gestisci ${s.title}`} href={href("materie", { capitolo: s.id })}>Gestisci</a>
            {ordering && !filter && <span className="manage-list__order">
              <Action className="icon" label={<>↑<span className="sr-only">Sposta {s.title} in alto</span></>} run={() => reorder(i, -1)} disabled={i === 0} />
              <Action className="icon" label={<>↓<span className="sr-only">Sposta {s.title} in basso</span></>} run={() => reorder(i, 1)} disabled={i === ctx.subjects.length - 1} />
            </span>}
          </li>
        ))}
      </ol>
      <p className="note"><a href={href("archivio")}>Archivio e import</a></p>
    </div>
  );
}

function ChapterEditor({ ctx }: { ctx: Ctx }) {
  const id = ctx.query.get("capitolo") ?? (ctx.route.startsWith("segnalibri") ? ctx.subjects[0]?.id : undefined);
  const subject = useAcademy<AcademySubject>(id ? `/subjects/${id}` : null);
  const periods = useAcademy<{ items: AcademyPeriod[] }>("/periods");
  if (!id) return <div><PageTitle kicker="Nuovo capitolo">Aggiungi materia</PageTitle><QuickChapter />
    <p className="note">Puoi anche raccogliere corsi, lingue e percorsi di studio. Scegli Gestisci accanto a una materia per personalizzarne il segnalibro.</p></div>;
  if (!subject.data) return <Loading error={subject.error} />;
  const s = subject.data;
  return (
    <div key={`${s.id}:${s.version}:${s.bookmark?.version ?? 0}`}>
      <PageTitle kicker="Gestione della materia">{s.title}</PageTitle>
      <p className="row"><a href={href(chapterPath(s.id))}>Apri materia</a><a href={href("materie")}>Chiudi gestione</a></p>
      <Form submit="Salva il capitolo" reset={false} onSubmit={(d) => academySend(`/subjects/${s.id}`, "PUT", {
        expectedVersion: s.version, title: val(d, "title"), kind: val(d, "kind"), description: val(d, "description") ?? "", color: val(d, "color"), symbol: val(d, "symbol") ?? "",
        teacher: val(d, "teacher") ?? "", credits: num(d, "credits") ?? null, objective: val(d, "objective") ?? "", periodId: val(d, "periodId") ?? null, status: val(d, "status"),
        modules: s.modules.map((m) => ({ key: m.key, visible: m.key === "intro" || d.get(`module:${m.key}`) === "on" })),
      })}>
        <Field label="Nome"><input name="title" defaultValue={s.title} required maxLength={120} /></Field>
        <div className="row">
          <Select label="Tipo" name="kind" options={subjectKindLabel} defaultValue={s.kind} />
          <Select label="Stato" name="status" options={{ active: "Attivo", paused: "In pausa", completed: "Completato" }} defaultValue={s.status} />
        </div>
        <div className="row">
          <Field label="Colore"><input name="color" type="color" defaultValue={s.color} /></Field>
          <Field label="Simbolo"><input name="symbol" defaultValue={s.symbol} maxLength={4} placeholder="∫" /></Field>
          <Field label="CFU"><input name="credits" type="number" min={0} max={60} defaultValue={s.credits ?? ""} /></Field>
        </div>
        <div className="row">
          <Field label="Docente"><input name="teacher" defaultValue={s.teacher} maxLength={160} /></Field>
          <Select label="Periodo" name="periodId" defaultValue={s.periodId ?? ""} options={[["", "—"], ...(periods.data?.items ?? []).map((p) => [p.id, p.label] as [string, string])]} />
        </div>
        <Field label="Obiettivo"><input name="objective" defaultValue={s.objective} maxLength={500} /></Field>
        <Field label="Descrizione"><textarea name="description" defaultValue={s.description} rows={3} maxLength={4000} /></Field>
        <fieldset className="checks"><legend>Moduli visibili nel capitolo</legend>
          {s.modules.filter((m) => m.key !== "intro").map((m) => <label key={m.key} className="check"><input type="checkbox" name={`module:${m.key}`} defaultChecked={m.visible} /> {moduleLabel[m.key]}</label>)}
        </fieldset>
      </Form>
      <Section title="Segnalibro">
        {s.bookmark ? (
          <>
            <BookmarkSwatch subject={{ ...s, bookmark: s.bookmark }} />
            <Form submit="Salva il segnalibro" reset={false} onSubmit={(d) => academySend(`/bookmarks/${s.bookmark!.id}`, "PUT", {
              expectedVersion: s.bookmark!.version, label: val(d, "label"), material: val(d, "material"), color: val(d, "color"), groupLabel: val(d, "group") ?? "", visible: d.get("visible") === "on",
            })}>
              <div className="row">
                <Field label="Etichetta (max 4)"><input name="label" defaultValue={s.bookmark.label} maxLength={4} required /></Field>
                <Select label="Materiale" name="material" options={materialLabel} defaultValue={s.bookmark.material} />
                <Field label="Colore"><input name="color" type="color" defaultValue={s.bookmark.color} /></Field>
              </div>
              <div className="row">
                <Field label="Gruppo"><input name="group" defaultValue={s.bookmark.groupLabel} maxLength={40} placeholder="es. Primo anno" /></Field>
                <label className="check"><input type="checkbox" name="visible" defaultChecked={s.bookmark.visible} /> Visibile sul libro</label>
              </div>
            </Form>
            <Action className="link" label="Togli il segnalibro (il capitolo resta)" run={() => academySend(`/bookmarks/${s.bookmark!.id}`, "DELETE")} />
          </>
        ) : <Action className="primary" label="Aggiungi un segnalibro" run={() => academySend(`/subjects/${s.id}/bookmark`, "POST", {})} />}
      </Section>
      <Section title="Altre azioni">
        <p className="row">
          <Action className="link" label="Duplica la struttura" run={async () => { const c = await academySend<{ id: string }>(`/subjects/${s.id}/duplicate`, "POST", {}); window.location.hash = href("materie", { capitolo: c.id }); }} />
          <Action className="link danger" label="Archivia" run={() => academySend(`/subjects/${s.id}/archive`, "POST", { archived: true, version: s.version })} />
        </p>
        <p className="note">Archiviare conserva tutto e toglie il capitolo dal libro; lo ritrovi nell’Archivio.</p>
      </Section>
    </div>
  );
}

function Archived() {
  const list = useAcademy<{ items: AcademySubject[] }>("/subjects?archived=archived");
  return (
    <div>
      <PageTitle kicker="Archivio" id="page-title">Capitoli archiviati</PageTitle>
      {!list.data ? <Loading error={list.error} /> : list.data.items.length === 0 ? <Empty>Nessun capitolo archiviato.</Empty> : (
        <ul className="plain archive-list">{list.data.items.map((s) => <ArchivedItem key={s.id} subject={s} />)}</ul>
      )}
      <p className="note">L’eliminazione definitiva è possibile solo da qui, scrivendo il nome esatto del capitolo. Gli argomenti e le risorse condivisi con l’area Università vengono archiviati, non cancellati; gli eventi del calendario restano nello storico come annullati.</p>
    </div>
  );
}

function ArchivedItem({ subject }: { subject: AcademySubject }) {
  const [deleting, setDeleting] = useState(false);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const total = Object.values(subject.counts).reduce((a, b) => a + b, 0);
  return (
    <li>
      <strong>{subject.title}</strong> <span className="muted small">· {subjectKindLabel[subject.kind]} · {total} elementi</span>
      <span className="row small">
        <Action className="link" label="Ripristina" run={() => academySend(`/subjects/${subject.id}/archive`, "POST", { archived: false, version: subject.version })} />
        <button type="button" className="link danger" onClick={() => setDeleting(!deleting)}>Elimina definitivamente…</button>
      </span>
      {deleting && (
        <Form submit="Elimina per sempre" onSubmit={async (d) => {
          try { await academySend(`/subjects/${subject.id}/delete`, "POST", { confirmTitle: val(d, "confirm") ?? "", deleteContent: d.get("content") === "on" }); }
          catch (e) { if (e instanceof RequestError && e.details.code === "HAS_CONTENT") setCounts(e.details.counts as Record<string, number>); throw e; }
        }}>
          <Field label={`Scrivi «${subject.title}» per confermare`}><input name="confirm" required autoComplete="off" /></Field>
          <label className="check"><input type="checkbox" name="content" /> Elimina anche appunti, esercizi, flashcard, esami e sessioni del capitolo</label>
          {counts && <p className="form-error">Contenuti presenti: {Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(", ")}.</p>}
        </Form>
      )}
    </li>
  );
}

interface Picked { path: string; content: string }

function Importer({ ctx }: { ctx: Ctx }) {
  const [format, setFormat] = useState<"notion" | "markdown" | "csv">("notion");
  const [files, setFiles] = useState<Picked[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [subjectTitle, setSubjectTitle] = useState("");
  const [preview, setPreview] = useState<AcademyImportPreview | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const body = () => ({ format, files, ...(subjectId ? { subjectId } : subjectTitle ? { subjectTitle } : {}) });
  const pick = async (list: FileList | null) => {
    setPreview(null); setResult(null); setError(null);
    if (!list) return;
    const chosen = [...list].filter((f) => /\.(md|csv)$/i.test(f.name)).slice(0, 500);
    const skipped = list.length - chosen.length;
    setFiles(await Promise.all(chosen.map(async (f) => ({ path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, content: await f.text() }))));
    if (skipped) setError(`${skipped} file non Markdown/CSV esclusi (immagini e altri allegati vanno caricati nella biblioteca).`);
  };
  const run = async (action: () => Promise<void>) => { setBusy(true); setError(null); try { await action(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); } };
  const counts = preview ? preview.items.reduce<Record<string, number>>((m, i) => ({ ...m, [i.action]: (m[i.action] ?? 0) + 1 }), {}) : {};
  return (
    <div>
      <PageTitle kicker="Archivio">Importa appunti</PageTitle>
      <p className="note">Da un’esportazione Notion «Markdown & CSV» (estratta dallo .zip), da una cartella di file Markdown o da tabelle CSV con colonne Domanda/Risposta (flashcard) e Provenienza (domande d’esame). Prima vedi l’anteprima, poi confermi. Il contenuto importato è testo: non viene eseguito né inviato altrove.</p>
      <Field label="Formato">
        <select value={format} onChange={(e) => { setFormat(e.target.value as typeof format); setPreview(null); }}>
          <option value="notion">Esportazione Notion</option><option value="markdown">Cartella Markdown</option><option value="csv">Tabelle CSV</option>
        </select>
      </Field>
      <label className="field"><span className="field__label">Cartella</span>
        <input type="file" multiple onChange={(e) => void pick(e.target.files)} {...{ webkitdirectory: "", directory: "" }} />
      </label>
      <label className="field"><span className="field__label">oppure singoli file</span><input type="file" multiple accept=".md,.csv,text/markdown,text/csv" onChange={(e) => void pick(e.target.files)} /></label>
      {files.length > 0 && <p className="small">{files.length} file pronti.</p>}
      <div className="row">
        <Field label="Nel capitolo"><select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Nuovo capitolo</option>{ctx.subjects.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
        {!subjectId && <Field label="Nome del nuovo capitolo"><input value={subjectTitle} onChange={(e) => setSubjectTitle(e.target.value)} maxLength={120} /></Field>}
      </div>
      <p className="row">
        <button type="button" className="primary" disabled={!files.length || busy} onClick={() => run(async () => { setPreview(await academySend<AcademyImportPreview>("/import/preview", "POST", body())); })}>Anteprima</button>
      </p>
      {preview && (
        <Section title="Anteprima">
          <p className="small">{counts.create ?? 0} da creare · {counts.update ?? 0} da aggiornare · {counts.unchanged ?? 0} invariati</p>
          <ul className="plain small import-list">
            {preview.items.slice(0, 80).map((i) => <li key={i.externalId}><Pill tone={i.action === "create" ? "ink" : i.action === "update" ? "warn" : "muted"}>{{ create: "nuovo", update: "aggiorna", unchanged: "invariato" }[i.action]}</Pill> {{ topic: "Argomento", page: "Pagina", flashcard: "Flashcard", question: "Domanda" }[i.entity]}: {i.title}</li>)}
          </ul>
          {preview.unsupported.length > 0 && <><p className="small"><strong>Non importati</strong></p><ul className="plain small">{preview.unsupported.map((u) => <li key={u}>{u}</li>)}</ul></>}
          {preview.warnings.map((w) => <p key={w} className="note">{w}</p>)}
          <p className="row">
            <button type="button" className="primary" disabled={busy} onClick={() => run(async () => {
              const r = await academySend<{ subjectId: string; created: number; updated: number; unchanged: number }>(`/import/${preview.runId}/apply`, "POST", body());
              setResult(`${r.created} creati, ${r.updated} aggiornati, ${r.unchanged} invariati.`); setPreview(null);
              window.location.hash = href(chapterPath(r.subjectId, "notes"));
            })}>Importa</button>
            <button type="button" disabled={busy} onClick={() => run(async () => { await academySend(`/import/${preview.runId}/cancel`, "POST", {}); setPreview(null); })}>Annulla</button>
          </p>
        </Section>
      )}
      {result && <p role="status">{result}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
