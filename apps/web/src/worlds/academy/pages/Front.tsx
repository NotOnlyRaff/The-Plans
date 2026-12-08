import { useState } from "react";
import type { AcademyOverview, AcademyProfile, AcademySearchHit } from "@the-plan/contracts/world-academy";
import { academySend, daysBetween, formatDate, romeToday, subjectKindLabel, useAcademy } from "../api";
import { BookmarkSwatch } from "../book/Bookmarks";
import { chapterPath, folios, frontPages, spreads } from "../book/locations";
import { Fleuron } from "../book/Ornaments";
import { Empty, Field, Form, href, Loading, PageTitle, Pill, Select, Section, val, num } from "../ui";
import type { Ctx, Spread } from "./types";

/** Sprint 07 · THE ACADEMY front matter: frontispiece, general index, search. */
export const frontispiece = (ctx: Ctx): Spread => ({ left: <ExLibris overview={ctx.overview} />, right: <TitlePage profile={ctx.overview.profile} />, heads: ["Frontespizio", "THE ACADEMY"] });
export const generalIndex = (ctx: Ctx): Spread => ({ left: <FrontIndex ctx={ctx} />, right: <ChapterIndex ctx={ctx} />, heads: ["Indice generale", "Capitoli"] });
export const searchSpread = (ctx: Ctx): Spread => ({ left: <SearchForm q={ctx.query.get("q") ?? ""} />, right: <SearchResults q={ctx.query.get("q") ?? ""} ctx={ctx} />, heads: ["Ricerca", "Risultati"] });

function ExLibris({ overview }: { overview: AcademyOverview }) {
  const live = overview.liveSession;
  const next = overview.upcomingSittings[0];
  return (
    <div className="exlibris">
      <div className="exlibris__plate">
        <p className="exlibris__ex">Ex libris</p>
        <p className="exlibris__name">{overview.profile.displayName || "Il proprietario di questo libro"}</p>
        <Fleuron />
        {overview.profile.motto ? <p className="exlibris__motto">«{overview.profile.motto}»</p> : <p className="muted">Puoi scrivere qui una frase che ti accompagni, dal frontespizio.</p>}
      </div>
      <Section title="Il libro, oggi">
        <dl className="facts">
          <div><dt>Capitoli</dt><dd>{overview.book.chapters}</dd></div>
          <div><dt>Pagine scritte</dt><dd>{overview.book.pages}</dd></div>
          <div><dt>Fogli del blocco</dt><dd>{overview.book.leaves}</dd></div>
          <div><dt>Flashcard da ripassare</dt><dd>{overview.dueFlashcards}</dd></div>
        </dl>
        <p className="note">Lo spessore del libro cresce con i capitoli e le pagine che scrivi davvero.</p>
      </Section>
      {live && <p className="live-strip"><Pill tone="wine">{live.status === "paused" ? "In pausa" : "In corso"}</Pill> Sessione di studio{live.subjectTitle ? ` · ${live.subjectTitle}` : ""} — <a href={href("sessione")}>riprendi</a></p>}
      {next && <p className="note">Prossimo appello: <a href={href("esami")}>{next.examTitle}</a>, {next.onDate ? `${formatDate(next.onDate, "long")} (tra ${daysBetween(romeToday(), next.onDate)} giorni)` : "data non nota"}{next.certainty !== "confirmed" ? ` · data ${next.certainty === "provisional" ? "provvisoria" : "stimata"}` : ""}.</p>}
      {overview.recentPages.length > 0 && (
        <Section title="Riprendi da">
          <ul className="plain">{overview.recentPages.map((p) => <li key={p.id}><a href={href(`pagina/${p.id}`)}>{p.title}</a> <span className="muted">· {formatDate(p.updatedAt)}</span></li>)}</ul>
        </Section>
      )}
    </div>
  );
}

function TitlePage({ profile }: { profile: AcademyProfile }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <ProfileForm profile={profile} done={() => setEditing(false)} />;
  return (
    <div className="titlepage">
      <p className="titlepage__over">Il libro della conoscenza di</p>
      <h2 className="titlepage__name">{profile.displayName || "—"}</h2>
      <Fleuron />
      {profile.subtitle && <p className="titlepage__subtitle">{profile.subtitle}</p>}
      <p className="titlepage__course">{profile.degreeCourse || "Corso di studi non indicato"}{profile.degreeClass ? ` · ${profile.degreeClass}` : ""}</p>
      {profile.university && <p className="titlepage__uni">{profile.university}</p>}
      <p className="titlepage__year">{[profile.academicYear && `Anno accademico ${profile.academicYear}`, profile.courseYear && `${profile.courseYear}° anno`].filter(Boolean).join(" · ") || "Anno non indicato"}</p>
      <p className="titlepage__mark" aria-hidden="true">✦</p>
      <button type="button" className="link" onClick={() => setEditing(true)}>Modifica il frontespizio</button>
      <p className="note">Nessun dato universitario è precompilato: scrivi solo ciò che vuoi tenere nel libro.</p>
    </div>
  );
}

function ProfileForm({ profile, done }: { profile: AcademyProfile; done: () => void }) {
  return (
    <div>
      <PageTitle kicker="Frontespizio">Il tuo profilo accademico</PageTitle>
      <Form submit="Salva il frontespizio" reset={false} onSubmit={async (d) => {
        await academySend("/profile", "PUT", {
          expectedVersion: profile.version, displayName: val(d, "displayName") ?? "", subtitle: val(d, "subtitle") ?? "", motto: val(d, "motto") ?? "", university: val(d, "university") ?? "",
          degreeCourse: val(d, "degreeCourse") ?? "", degreeClass: val(d, "degreeClass") ?? "", academicYear: val(d, "academicYear") ?? "", courseYear: num(d, "courseYear") ?? null,
          plannedCredits: num(d, "plannedCredits") ?? null, enrollmentStatus: val(d, "enrollmentStatus"),
        });
        done();
      }}>
        <Field label="Nome"><input name="displayName" defaultValue={profile.displayName} maxLength={80} /></Field>
        <Field label="Sottotitolo"><input name="subtitle" defaultValue={profile.subtitle} maxLength={160} /></Field>
        <Field label="Frase personale"><input name="motto" defaultValue={profile.motto} maxLength={300} /></Field>
        <Field label="Ateneo"><input name="university" defaultValue={profile.university} maxLength={160} /></Field>
        <Field label="Corso di laurea"><input name="degreeCourse" defaultValue={profile.degreeCourse} maxLength={160} /></Field>
        <div className="row">
          <Field label="Classe"><input name="degreeClass" defaultValue={profile.degreeClass} maxLength={40} /></Field>
          <Field label="Anno accademico"><input name="academicYear" defaultValue={profile.academicYear} maxLength={20} placeholder="2026/2027" /></Field>
        </div>
        <div className="row">
          <Field label="Anno di corso"><input name="courseYear" type="number" min={1} max={10} defaultValue={profile.courseYear ?? ""} /></Field>
          <Field label="CFU previsti"><input name="plannedCredits" type="number" min={1} max={1000} defaultValue={profile.plannedCredits ?? ""} /></Field>
        </div>
        <Select label="Iscrizione" name="enrollmentStatus" defaultValue={profile.enrollmentStatus} options={{ unspecified: "Non indicata", enrolled: "Iscritto", part_time: "Tempo parziale", suspended: "Sospesa", graduated: "Laureato", withdrawn: "Rinuncia" }} />
      </Form>
      <button type="button" className="link" onClick={done}>Annulla</button>
    </div>
  );
}

function FrontIndex({ ctx }: { ctx: Ctx }) {
  return (
    <div>
      <PageTitle kicker="Indice generale" id="page-title">Pagine permanenti</PageTitle>
      <ol className="toc">
        {frontPages.map((p, i) => (
          <li key={p.id}><a href={href(p.path)}><span className="toc__label">{p.label}</span><span className="toc__dots" aria-hidden="true" /><span className="toc__folio">{folios(i)[0]}</span></a></li>
        ))}
      </ol>
      <SearchForm q="" compact />
      <p className="note">Frecce ← → o Pagina su/giù per sfogliare quando non stai scrivendo. Ogni segnalibro ha anche una voce qui accanto.</p>
      <p className="note">Hai {ctx.subjects.length} capitoli attivi; quelli archiviati sono nell’<a href={href("archivio")}>Archivio</a>.</p>
    </div>
  );
}

function ChapterIndex({ ctx }: { ctx: Ctx }) {
  const list = spreads(ctx.subjects);
  return (
    <div>
      <PageTitle kicker="Indice generale">Capitoli</PageTitle>
      {ctx.subjects.length === 0 && <Empty>Il libro non ha ancora capitoli. Aggiungine uno: basta il nome.</Empty>}
      <ol className="toc toc--chapters">
        {ctx.subjects.map((s, n) => {
          const index = list.findIndex((x) => x.key === `chapter:${s.id}:intro`);
          return (
            <li key={s.id}>
              {s.bookmark ? <BookmarkSwatch subject={{ ...s, bookmark: s.bookmark }} /> : <span className="toc__nomark" aria-hidden="true">—</span>}
              <a href={href(chapterPath(s.id))}>
                <span className="toc__num">{n + 1}.</span>
                <span className="toc__label">{s.title} <span className="muted">· {subjectKindLabel[s.kind]}</span></span>
                <span className="toc__dots" aria-hidden="true" /><span className="toc__folio">{folios(index)[0]}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <QuickChapter />
    </div>
  );
}

export function QuickChapter() {
  return (
    <Form className="form--inline" submit="Aggiungi il capitolo" onSubmit={async (d) => {
      const created = await academySend<{ id: string }>("/subjects", "POST", { title: val(d, "title"), kind: val(d, "kind") });
      window.location.hash = href(chapterPath(created.id));
    }}>
      <Field label="Nuovo capitolo"><input name="title" required maxLength={120} placeholder="Nome (es. Analisi Matematica 1)" /></Field>
      <Select label="Tipo" name="kind" options={subjectKindLabel} defaultValue="subject" />
    </Form>
  );
}

function SearchForm({ q, compact = false }: { q: string; compact?: boolean }) {
  return (
    <form role="search" className={`search${compact ? " search--compact" : ""}`} onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("q"); window.location.hash = href("cerca", { q: String(v ?? "") }); }}>
      {!compact && <PageTitle kicker="Ricerca" id="page-title">Cerca nel libro</PageTitle>}
      <label className="field"><span className="field__label">Cerca in capitoli, argomenti, appunti, biblioteca, esercizi, flashcard e domande</span>
        <span className="search__row"><input name="q" type="search" defaultValue={q} minLength={2} maxLength={120} required /><button type="submit" className="primary">Cerca</button></span>
      </label>
    </form>
  );
}

const hitLabel: Record<string, string> = { subject: "Capitolo", topic: "Argomento", page: "Appunto", resource: "Biblioteca", exercise: "Esercizio", flashcard: "Flashcard", question: "Domanda" };

function SearchResults({ q, ctx }: { q: string; ctx: Ctx }) {
  const result = useAcademy<{ hits: AcademySearchHit[] }>(q.trim().length >= 2 ? `/search?q=${encodeURIComponent(q.trim())}` : null);
  if (q.trim().length < 2) return <Empty>Scrivi almeno due lettere.</Empty>;
  if (!result.data) return <Loading error={result.error} />;
  const subjectTitle = (id: string | null) => ctx.subjects.find((s) => s.id === id)?.title;
  const target = (h: AcademySearchHit) => {
    if (h.kind === "subject") return href(chapterPath(h.id));
    if (h.kind === "page") return href(`pagina/${h.id}`);
    if (h.kind === "topic") return href(`argomento/${h.id}`);
    if (h.kind === "resource") return href(`studio/risorsa/${h.id}`);
    if (h.kind === "exercise") return href(`studio/esercizio/${h.id}`);
    return h.subjectId ? href(chapterPath(h.subjectId, h.kind === "flashcard" ? "review" : "exams")) : href("indice");
  };
  return (
    <div>
      <PageTitle kicker={`«${q}»`}>{result.data.hits.length} risultati</PageTitle>
      {result.data.hits.length === 0 && <Empty>Nessun risultato. La ricerca considera i contenuti non archiviati.</Empty>}
      <ul className="hits">
        {result.data.hits.map((h) => (
          <li key={`${h.kind}:${h.id}`}>
            <a href={target(h)}><Pill tone="muted">{hitLabel[h.kind]}</Pill> <strong>{h.title}</strong></a>
            {subjectTitle(h.subjectId) && <span className="muted"> · {subjectTitle(h.subjectId)}</span>}
            {h.snippet && <p className="hits__snippet">{h.snippet.replace(/<\/?b>/g, "")}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
