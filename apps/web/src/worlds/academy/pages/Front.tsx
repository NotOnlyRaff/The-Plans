import { useState } from "react";
import type { AcademyOverview, AcademyPage, AcademyProfile, AcademySearchHit } from "@the-plan/contracts/world-academy";
import { academySend, formatDate, romeToday, subjectKindLabel, useAcademy } from "../api";
import { chapterPath } from "../book/locations";
import { Fleuron } from "../book/Ornaments";
import { Empty, Field, Form, href, Loading, PageTitle, Pill, Select, Section, val, num } from "../ui";
import type { Ctx, Spread } from "./types";

/** Sprint 07 · THE ACADEMY front matter: frontispiece, recent pages and search. */
export const frontispiece = (ctx: Ctx): Spread => ({ left: <ExLibris overview={ctx.overview} />, right: <TitlePage profile={ctx.overview.profile} />, heads: ["Frontespizio", "THE ACADEMY"] });
export const searchSpread = (ctx: Ctx): Spread => ({ left: <SearchForm q={ctx.query.get("q") ?? ""} />, right: <SearchResults q={ctx.query.get("q") ?? ""} ctx={ctx} />, heads: ["Ricerca", "Risultati"] });

export const readingKey = "the-plan.academy.reading";

function ExLibris({ overview }: { overview: AcademyOverview }) {
  const subjects = new Map(overview.subjects.map((s) => [s.id, s.title]));
  const [readId] = useState(() => sessionStorage.getItem(readingKey));
  const recent = overview.recentPages.filter((p) => subjects.has(p.subjectId));
  const known = recent.find((p) => p.id === readId);
  const saved = useAcademy<AcademyPage>(readId && !known ? `/pages/${encodeURIComponent(readId)}` : null);
  const read = known ?? (saved.data && !saved.data.archivedAt && subjects.has(saved.data.subjectId) ? saved.data : undefined);
  const last = read ?? recent[0];
  const others = recent.filter((p) => p.id !== last?.id).slice(0, 4);
  const next = overview.upcomingSittings[0];
  return (
    <div className="reading-start">
      <PageTitle kicker="Il libro della conoscenza" id="page-title">
        {last ? "Riprendi da dove eri" : subjects.size ? "Da dove iniziamo?" : "La tua prima materia"}
      </PageTitle>
      {saved.error && <p role="status">L’ultima pagina letta non è disponibile. Scegli un altro appunto.</p>}
      {saved.loading ? <Loading /> : !subjects.size ? <><p>Ogni materia apre un capitolo in cui raccogliere argomenti, appunti e materiali.</p><QuickChapter /></> :
        last ? (
          <a className="resume-page" href={href(`pagina/${last.id}`)}>
            <span>{subjects.get(last.subjectId)}</span>
            <strong>{last.title}</strong>
            <span>Modificato il {formatDate(last.updatedAt, "long")}</span>
            <b>Riprendi la lettura →</b>
          </a>
        ) : <a className="button primary" href={href("materie")}>Scegli una materia</a>}
      {others.length > 0 && <Section title="Altri appunti recenti">
        <ul className="reading-list">{others.map((p) => <li key={p.id}><a href={href(`pagina/${p.id}`)}>{p.title}</a><span>{subjects.get(p.subjectId)}</span></li>)}</ul>
      </Section>}
      {next && <p className="note">Prossimo appello · <a href={href("esami", { appello: next.id })}>{next.examTitle}</a> · {next.onDate === romeToday() ? "oggi" : formatDate(next.onDate, "long")}{next.certainty !== "confirmed" ? ` · data ${next.certainty === "provisional" ? "provvisoria" : "stimata"}` : ""}</p>}
      {subjects.size > 0 && <p className="reading-stats">{overview.book.chapters} materie · {overview.book.pages} pagine · {overview.book.leaves} fogli · {overview.dueFlashcards} flashcard da ripassare</p>}
    </div>
  );
}

function TitlePage({ profile }: { profile: AcademyProfile }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <ProfileForm profile={profile} done={() => setEditing(false)} />;
  return (
    <div className="titlepage">
      <p className="titlepage__over">Ex libris</p>
      <h2 className="titlepage__name">{profile.displayName || "Il mio libro"}</h2>
      <Fleuron />
      {profile.motto && <p className="exlibris__motto">«{profile.motto}»</p>}
      {profile.subtitle && <p className="titlepage__subtitle">{profile.subtitle}</p>}
      <p className="titlepage__course">{profile.degreeCourse}{profile.degreeClass ? ` · ${profile.degreeClass}` : ""}</p>
      {profile.university && <p className="titlepage__uni">{profile.university}</p>}
      <p className="titlepage__year">{[profile.academicYear && `Anno accademico ${profile.academicYear}`, profile.courseYear && `${profile.courseYear}° anno`].filter(Boolean).join(" · ")}</p>
      <p className="titlepage__mark" aria-hidden="true">✦</p>
      <button type="button" className="link" onClick={() => setEditing(true)}>Modifica il frontespizio</button>
      <nav className="reading-links" aria-label="Gestione del libro">
        <a href={href("carriera")}>Carriera</a><a href={href("archivio")}>Archivio e import</a>
      </nav>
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

export function QuickChapter() {
  return (
    <Form className="form--inline" submit="Crea materia" onSubmit={async (d) => {
      const created = await academySend<{ id: string }>("/subjects", "POST", { title: val(d, "title"), kind: val(d, "kind") });
      window.location.hash = href(chapterPath(created.id));
    }}>
      <Field label="Nome della materia"><input name="title" required maxLength={120} placeholder="Nome (es. Analisi Matematica 1)" /></Field>
      <Select label="Tipo" name="kind" options={subjectKindLabel} defaultValue="subject" />
    </Form>
  );
}

function SearchForm({ q }: { q: string }) {
  return (
    <form role="search" className="search" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("q"); window.location.hash = href("cerca", { q: String(v ?? "") }); }}>
      <PageTitle kicker="Ricerca" id="page-title">Cerca nel libro</PageTitle>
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
    return h.subjectId ? href(chapterPath(h.subjectId, h.kind === "flashcard" ? "review" : "exams")) : href("materie");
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
