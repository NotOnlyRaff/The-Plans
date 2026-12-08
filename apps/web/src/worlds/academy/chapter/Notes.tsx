import type { AcademyLink, AcademyPage, AcademyPageSummary, AcademyResource, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { academySend, academyUpload, consultLabel, formatDate, pageKindLabel, provenanceLabel, resourceKindLabel, useAcademy } from "../api";
import { chapterPath } from "../book/locations";
import { DocumentView } from "../editor/BlockView";
import { PageEditor } from "../editor/PageEditor";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Pill, Section, Select, num, val } from "../ui";
import type { Ctx, Spread } from "../pages/types";

/** Sprint 07 · notes (pages of knowledge) and library. A resource is linked to many topics without being duplicated. */
export const notesSpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <PageList ctx={ctx} subject={s} />, right: <LatestPage subject={s} />, heads: [`${s.title} · Appunti`, "Ultima pagina"] });
export const pageSpread = (ctx: Ctx, page: AcademyPage, subject: AcademySubject | undefined): Spread => ({
  left: <PageMeta ctx={ctx} page={page} subject={subject} />,
  right: <PageEditor key={page.id} page={page} expandHref={href(`studio/pagina/${page.id}`, { da: ctx.route })} />,
  heads: [subject ? `${subject.title} · Appunti` : "Appunti", page.title],
});
export const librarySpread = (ctx: Ctx, s: AcademySubject): Spread => ({ left: <ResourceList ctx={ctx} subject={s} />, right: <ResourceSide ctx={ctx} subject={s} />, heads: [`${s.title} · Biblioteca`, "Scheda"] });

const emptyDoc = { format: "academy-blocks/1", blocks: [] };

function PageList({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const topicId = ctx.query.get("argomento");
  const pages = useAcademy<{ items: AcademyPageSummary[] }>(`/pages?subjectId=${subject.id}${topicId ? `&topicId=${topicId}` : ""}`);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  const topicTitle = (id: string) => topics.data?.items.find((t) => t.id === id)?.title;
  return (
    <div>
      <PageTitle kicker="Appunti" id="page-title">Pagine di conoscenza</PageTitle>
      {topics.data && topics.data.items.length > 0 && (
        <nav className="filters" aria-label="Filtra per argomento">
          <a href={href(chapterPath(subject.id, "notes"))} aria-current={!topicId ? "true" : undefined}>Tutte</a>
          {topics.data.items.filter((t) => !t.parentId).map((t) => <a key={t.id} href={href(chapterPath(subject.id, "notes"), { argomento: t.id })} aria-current={topicId === t.id ? "true" : undefined}>{t.title}</a>)}
        </nav>
      )}
      {!pages.data ? <Loading error={pages.error} /> : pages.data.items.length === 0 ? <Empty>Nessuna pagina{topicId ? " su questo argomento" : ""}.</Empty> : (
        <ol className="pages">
          {pages.data.items.map((p) => (
            <li key={p.id}>
              <a href={href(`pagina/${p.id}`)}><strong>{p.title}</strong></a> <span className="muted small">· {pageKindLabel[p.kind]} · {formatDate(p.updatedAt)}</span>
              {p.provenance !== "personal" && <Pill tone="muted">{provenanceLabel[p.provenance] ?? p.provenance}</Pill>}
              {p.excerpt && <p className="pages__excerpt">{p.excerpt}</p>}
              {p.topicIds.length > 0 && <p className="small muted">{p.topicIds.map(topicTitle).filter(Boolean).join(" · ")}</p>}
            </li>
          ))}
        </ol>
      )}
      <Form className="form--inline" submit="Crea la pagina" onSubmit={async (d) => {
        const p = await academySend<{ id: string }>("/pages", "POST", { subjectId: subject.id, title: val(d, "title"), kind: val(d, "kind"), document: emptyDoc, ...(topicId ? { topicIds: [topicId] } : {}) });
        window.location.hash = href(`pagina/${p.id}`);
      }}>
        <Field label="Nuova pagina"><input name="title" required maxLength={200} placeholder="Titolo" /></Field>
        <Select label="Tipo" name="kind" options={pageKindLabel} defaultValue="notes" />
      </Form>
    </div>
  );
}

function LatestPage({ subject }: { subject: AcademySubject }) {
  const pages = useAcademy<{ items: AcademyPageSummary[] }>(`/pages?subjectId=${subject.id}`);
  const latest = pages.data?.items.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const page = useAcademy<AcademyPage>(latest ? `/pages/${latest.id}` : null);
  if (!pages.data) return <Loading error={pages.error} />;
  if (!latest) return (
    <div className="guide">
      <PageTitle kicker="Come si scrive">La prima pagina</PageTitle>
      <p>Una pagina è fatta di blocchi: paragrafi, titoli, elenchi, checklist, citazioni, tabelle, immagini, formule LaTeX, codice con evidenziazione, allegati della biblioteca e riquadri didattici (definizione, teorema, dimostrazione, esempio, domanda, osservazione, annotazione).</p>
      <p>Si scrive in un campo semplice e si legge impaginato. Ogni modifica è copiata subito in questo browser e salvata sul server dopo una breve pausa.</p>
    </div>
  );
  if (!page.data) return <Loading error={page.error} />;
  return (
    <article className="editor__read">
      <p className="pt__kicker">Ultima modifica · {formatDate(page.data.updatedAt, "long")}</p>
      <h2 className="doc-title"><a href={href(`pagina/${page.data.id}`)}>{page.data.title}</a></h2>
      <DocumentView document={{ ...page.data.document, blocks: page.data.document.blocks.slice(0, 12) }} />
      {page.data.document.blocks.length > 12 && <p><a href={href(`pagina/${page.data.id}`)}>Continua a leggere ›</a></p>}
    </article>
  );
}

function PageMeta({ ctx, page, subject }: { ctx: Ctx; page: AcademyPage; subject: AcademySubject | undefined }) {
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${page.subjectId}/topics`);
  const links = page.links;
  return (
    <div className="page-meta">
      <p className="pt__kicker">{subject ? <a href={href(chapterPath(subject.id, "notes"))}>{subject.title}</a> : "Capitolo archiviato"} · {pageKindLabel[page.kind]}</p>
      <h2 className="page-meta__title" id="page-title" tabIndex={-1}>{page.title}</h2>
      <dl className="facts">
        <div><dt>Versione</dt><dd>{page.version}</dd></div>
        <div><dt>Aggiornata</dt><dd>{formatDate(page.updatedAt, "long")}</dd></div>
        <div><dt>Provenienza</dt><dd>{provenanceLabel[page.provenance] ?? page.provenance}</dd></div>
      </dl>
      <Section title="Argomenti">
        <form className="checks" onChange={(e) => {
          const form = e.currentTarget; const ids = new FormData(form).getAll("t").map(String);
          void academySend(`/pages/${page.id}`, "PUT", { expectedVersion: page.version, topicIds: ids });
        }}>
          {(topics.data?.items ?? []).map((t) => <label key={t.id} className="check"><input type="checkbox" name="t" value={t.id} defaultChecked={page.topicIds.includes(t.id)} /> {t.title}</label>)}
          {topics.data && topics.data.items.length === 0 && <span className="muted">Il capitolo non ha argomenti.</span>}
        </form>
      </Section>
      <Section title="Collegamenti">
        {links.length === 0 ? <p className="muted small">Nessun collegamento.</p> : (
          <ul className="plain small">{links.map((l: AcademyLink) => <li key={l.id}>{l.title} {l.note && <span className="muted">· {l.note}</span>} <Action className="link" label="togli" run={() => academySend(`/links/${l.id}`, "DELETE")} /></li>)}</ul>
        )}
        <p className="note">Nel testo: [[page:id|etichetta]] o [[topic:id|etichetta]] creano un rimando che si apre nel libro.</p>
      </Section>
      {page.revisions.length > 0 && (
        <Disclosure summary={`Revisioni (${page.revisions.length})`}>
          <ul className="plain small">{page.revisions.map((r) => <li key={r.id}>v{r.pageVersion} · {new Date(r.createdAt).toLocaleString("it-IT")} <Action className="link" label="ripristina" confirm="La versione attuale verrà conservata tra le revisioni. Ripristinare?" run={() => academySend(`/pages/${page.id}/revisions/${r.id}/restore`, "POST", { expectedVersion: page.version })} /></li>)}</ul>
        </Disclosure>
      )}
      <p className="row small">
        <a className="button" href={href(`studio/pagina/${page.id}`, { da: ctx.route })}>Study Mode espanso</a>
        <a href={href("sessione", { capitolo: page.subjectId, pagina: page.id })}>Studia questa pagina</a>
        <Action className="link danger" label="Archivia la pagina" run={async () => { await academySend(`/pages/${page.id}/archive`, "POST", { archived: true }); window.location.hash = href(chapterPath(page.subjectId, "notes")); }} />
      </p>
    </div>
  );
}

function ResourceList({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const kind = ctx.query.get("tipo") ?? "";
  const list = useAcademy<{ items: AcademyResource[] }>(`/resources?subjectId=${subject.id}${kind ? `&kind=${kind}` : ""}`);
  return (
    <div>
      <PageTitle kicker="Biblioteca" id="page-title">Materiali del capitolo</PageTitle>
      <nav className="filters" aria-label="Tipologia">
        <a href={href(chapterPath(subject.id, "library"))} aria-current={!kind ? "true" : undefined}>Tutti</a>
        {["pdf", "handout", "slides", "book", "past_exam", "website"].map((k) => <a key={k} href={href(chapterPath(subject.id, "library"), { tipo: k })} aria-current={kind === k ? "true" : undefined}>{resourceKindLabel[k]}</a>)}
      </nav>
      {!list.data ? <Loading error={list.error} /> : list.data.items.length === 0 ? <Empty>Nessun materiale.</Empty> : (
        <ul className="shelf">
          {list.data.items.map((r) => (
            <li key={r.id} className={`spine spine--${r.kind}`}>
              <a href={href(chapterPath(subject.id, "library"), { risorsa: r.id, ...(kind ? { tipo: kind } : {}) })}><strong>{r.title}</strong></a>
              <span className="small muted">{resourceKindLabel[r.kind]}{r.author ? ` · ${r.author}` : ""}{r.year ? ` · ${r.year}` : ""} · {consultLabel[r.consultState]}</span>
              {r.file && <a className="small" href={href(`studio/risorsa/${r.id}`, { da: ctx.route })}>Leggi {r.file.mime === "application/pdf" ? "il PDF" : "l’immagine"} ›</a>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ResourceSide({ ctx, subject }: { ctx: Ctx; subject: AcademySubject }) {
  const id = ctx.query.get("risorsa");
  const resource = useAcademy<AcademyResource>(id ? `/resources/${id}` : null);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  if (id && !resource.data) return <Loading error={resource.error} />;
  const r = resource.data;
  return (
    <div key={r ? `${r.id}:${r.version}` : "new"}>
      <PageTitle kicker="Biblioteca">{r ? r.title : "Nuovo materiale"}</PageTitle>
      {r?.file && <p><a className="button" href={href(`studio/risorsa/${r.id}`, { da: ctx.route })}>Apri nel leggio</a> <span className="small muted">{r.file.filename} · {Math.round(r.file.size / 1024)} kB</span></p>}
      <Form submit={r ? "Salva la scheda" : "Aggiungi alla biblioteca"} reset={!r} onSubmit={async (d) => {
        const file = d.get("file");
        let fileId: string | undefined;
        if (file instanceof File && file.size) fileId = (await academyUpload(file)).id;
        const topicsPayload = d.getAll("topics").map(String).map((topicId) => ({ topicId, pages: val(d, `pages:${topicId}`) ?? "" }));
        const payload = {
          title: val(d, "title"), kind: val(d, "kind"), author: val(d, "author") ?? "", year: num(d, "year") ?? null, url: val(d, "url") ?? null, notes: val(d, "notes") ?? "",
          consultState: val(d, "consult"), provenance: val(d, "provenance"), topics: topicsPayload, ...(fileId ? { fileId } : {}),
        };
        if (r) await academySend(`/resources/${r.id}`, "PUT", { ...payload, expectedVersion: r.version });
        else { const c = await academySend<{ id: string }>("/resources", "POST", { ...payload, subjectId: subject.id }); window.location.hash = href(chapterPath(subject.id, "library"), { risorsa: c.id }); }
      }}>
        <Field label="Titolo"><input name="title" defaultValue={r?.title} required maxLength={300} /></Field>
        <div className="row">
          <Select label="Tipologia" name="kind" options={resourceKindLabel} defaultValue={r?.kind ?? "pdf"} />
          <Select label="Provenienza" name="provenance" options={{ personal: "Personale", teacher: "Docente", official: "Ufficiale", other: "Altro" }} defaultValue={r?.provenance ?? "personal"} />
        </div>
        <div className="row">
          <Field label="Autore"><input name="author" defaultValue={r?.author} maxLength={300} /></Field>
          <Field label="Anno"><input name="year" type="number" min={1000} max={2200} defaultValue={r?.year ?? ""} /></Field>
        </div>
        <Field label="Indirizzo"><input name="url" type="url" defaultValue={r?.url ?? ""} maxLength={2000} /></Field>
        <Field label={r?.file ? "Sostituisci il file (PDF, PNG, JPEG)" : "File (PDF, PNG, JPEG)"} hint="Resta su questo computer, nella cartella degli allegati di THE PLAN."><input name="file" type="file" accept="application/pdf,image/png,image/jpeg" /></Field>
        <Select label="Consultazione" name="consult" options={consultLabel} defaultValue={r?.consultState ?? "to_read"} />
        <fieldset className="checks"><legend>Argomenti (con pagine facoltative)</legend>
          {(topics.data?.items ?? []).map((t) => {
            const link = r?.topics.find((x) => x.topicId === t.id);
            return <span key={t.id} className="check-row"><label className="check"><input type="checkbox" name="topics" value={t.id} defaultChecked={Boolean(link)} /> {t.title}</label><input name={`pages:${t.id}`} aria-label={`Pagine per ${t.title}`} placeholder="pp." defaultValue={link?.pages ?? ""} maxLength={40} /></span>;
          })}
        </fieldset>
        <Field label="Annotazioni"><textarea name="notes" rows={3} defaultValue={r?.notes} maxLength={8000} /></Field>
      </Form>
      {r && (
        <p className="row small">
          <a href={href(chapterPath(subject.id, "library"))}>+ Nuovo materiale</a>
          <Action className="link danger" label="Archivia" run={async () => { await academySend(`/resources/${r.id}/archive`, "POST", { archived: true }); window.location.hash = href(chapterPath(subject.id, "library")); }} />
        </p>
      )}
    </div>
  );
}
