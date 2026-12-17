import { useEffect, useMemo, useState } from "react";
import type { AcademyExam, AcademyOverview, AcademyPage, AcademyPlanner, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import type { WorldProps } from "../registry";
import { addDays, useAcademy, useLightMode, useNarrow, useReducedMotion } from "./api";
import { MissionLayer } from "./book/MissionLayer";
import { Book, type MotionMode } from "./book/Book";
import { Bookmarks, GutterRibbon } from "./book/Bookmarks";
import { bookmarkSides, chapterPath, folios, frontPages, parseLocation, position, spreads, type BookLocation } from "./book/locations";
import { examsSpread, exercisesSpread } from "./chapter/Practice";
import { librarySpread, notesSpread, pageSpread } from "./chapter/Notes";
import { openingSpread } from "./chapter/Opening";
import { programSpread } from "./chapter/Structure";
import { progressSpread, reviewSpread, sessionsSpread } from "./chapter/Study";
import { careerSpread, examPlannerSpread } from "./pages/Exams";
import { frontispiece, readingKey, searchSpread } from "./pages/Front";
import { archiveSpread, manageSpread } from "./pages/Manage";
import { plannerSpread, timetableSpread, weekOf } from "./pages/Planner";
import type { Ctx, Spread } from "./pages/types";
import { StudyDesk } from "./study/Desk";
import { LiveStudy } from "./study/Live";
import { href, Loading, PageTitle } from "./ui";
import "./academy.css";
import "./pages/reading.css";

/**
 * Sprint 07 · THE ACADEMY router (`#/mondo/academy/<path>?query`). The address is the position in the book: front pages,
 * chapters and their modules, single note pages and topics. Study tools and the live session leave the book for the
 * Expanded Study Mode and come back to the same route. The book stays mounted while the address changes, so every
 * navigation inside it is a real page turn.
 */
const openedKey = "the-plan.academy.opened";

const frontSpreads: Record<string, (ctx: Ctx) => Spread> = {
  frontispiece, index: manageSpread, planner: plannerSpread, timetable: timetableSpread, exams: examPlannerSpread,
  career: careerSpread, archive: archiveSpread,
};
const moduleSpreads: Record<string, (ctx: Ctx, s: AcademySubject) => Spread> = {
  intro: openingSpread, program: programSpread, notes: notesSpread, library: librarySpread, exercises: exercisesSpread,
  exams: examsSpread, review: reviewSpread, sessions: sessionsSpread, progress: progressSpread,
};

export default function AcademyWorld({ path, query }: WorldProps) {
  const overview = useAcademy<AcademyOverview>("/overview");
  const location = useMemo(() => parseLocation(path, query), [path, query]);
  // Both sides of the spread share the same calendar or exam snapshot.
  const week = location.kind === "front" && location.page === "planner" ? weekOf(query.get("settimana")) : null;
  const planner = useAcademy<AcademyPlanner>(week ? `/planner?from=${week}&to=${addDays(week, 6)}` : null);
  const exams = useAcademy<{ items: AcademyExam[] }>(location.kind === "front" && location.page === "exams" ? "/exams" : null);
  const page = useAcademy<AcademyPage>(location.kind === "page" ? `/pages/${location.pageId}` : null);
  const topic = useAcademy<AcademyTopic>(location.kind === "topic" ? `/topics/${location.topicId}` : null);
  useEffect(() => {
    if (page.data && !page.data.archivedAt) sessionStorage.setItem(readingKey, page.data.id);
  }, [page.data]);
  const [light, setLight] = useLightMode();
  const reduced = useReducedMotion();
  const narrow = useNarrow(900);
  const [opened, setOpened] = useState(() => path !== "" || sessionStorage.getItem(openedKey) === "1");
  const motion: MotionMode = light ? "light" : reduced ? "reduced" : "full";
  const search = query.toString();
  const route = `${path}${search ? `?${search}` : ""}`;

  if (!overview.data) {
    return <main className="academy-world" data-motion={motion}><h1 className="sr-only" id="page-title" tabIndex={-1}>THE ACADEMY</h1><div className="academy-state"><Loading error={overview.error} /></div></main>;
  }
  const data = overview.data;
  const subjects = data.subjects;

  if (location.kind === "study" || location.kind === "live") {
    return (
      <main className="academy-world academy-world--desk" data-motion={motion}>
        {location.kind === "study"
          ? <StudyDesk key={`${location.tool}:${location.id}`} tool={location.tool} id={location.id} query={query} subjects={subjects} />
          : <LiveStudy subjects={subjects} back={query.get("da")} subjectId={query.get("capitolo")} />}
      </main>
    );
  }

  const ctx: Ctx = { overview: data, subjects, query, route, planner, exams };
  const ownerSubject = location.kind === "page" ? page.data?.subjectId ?? null : location.kind === "topic" ? topic.data?.subjectId ?? null : null;
  const pending = (location.kind === "page" && !page.data && !page.error) || (location.kind === "topic" && !topic.data && !topic.error);
  const spread = pending ? null : spreadFor(location, ctx, subjects, page.data, topic.data, page.error ?? topic.error);
  const list = spreads(subjects);
  const at = position(location, subjects, ownerSubject);
  const currentSubjectId = location.kind === "chapter" ? location.subjectId : ownerSubject;
  const toHref = (i: number) => {
    const entry = list[i];
    if (!entry) return null;
    const [kind, id, module] = entry.key.split(":");
    if (kind === "front") return href(frontPages.find((p) => p.id === id)?.path ?? "");
    return href(chapterPath(id!, module));
  };

  const marked = subjects.filter((s): s is AcademySubject & { bookmark: NonNullable<AcademySubject["bookmark"]> } => Boolean(s.bookmark?.visible));
  const openingIndex = (s: AcademySubject) => list.findIndex((e) => e.key === `chapter:${s.id}:intro`);
  const sides = bookmarkSides(marked, currentSubjectId, at.index, openingIndex);
  const current = marked.find((s) => s.id === currentSubjectId);
  // The current chapter's ribbon lies in the gutter instead of hanging with the others.
  const inGutter = current?.bookmark.material === "ribbon" ? current.id : null;
  const rails = { left: sides.left.filter((s) => s.id !== inGutter), right: sides.right.filter((s) => s.id !== inGutter) };
  const open = opened || path !== "";
  const subject = subjects.find((s) => s.id === currentSubjectId);
  const detailFirst = narrow && ((location.kind === "page" && !!page.data) || (query.has("capitolo") || query.has("nuova")) && location.kind === "front" && location.page === "index");
  const agenda = location.kind === "front" && ["planner", "timetable", "exams"].includes(location.page);

  const setOpen = (value: boolean) => {
    if (value) sessionStorage.setItem(openedKey, "1"); else sessionStorage.removeItem(openedKey);
    setOpened(value);
    if (!value && path !== "") window.location.hash = href("");
  };

  return (
    <main className="academy-world" data-motion={motion} data-open={open ? "true" : "false"}>
      {open && (
        <div className="academy-tools" role="group" aria-label="Strumenti del libro">
          {!path && <button type="button" className="link" onClick={() => setOpen(false)}>Chiudi il libro</button>}
          {subject && <a className="link" href={location.kind === "chapter" && location.module === "intro" ? href("materie") : href(chapterPath(subject.id))}>
            ← {location.kind === "chapter" && location.module === "intro" ? "Materie" : "Torna alla materia"}
          </a>}
          {agenda && <nav aria-label="Viste agenda" className="agenda-tabs">
            {frontPages.filter((p) => ["planner", "timetable", "exams"].includes(p.id)).map((p) =>
              <a key={p.id} href={href(p.path, { settimana: query.get("settimana") ?? undefined })}
                aria-current={location.page === p.id ? "page" : undefined}>
                {p.id === "planner" ? "Settimana" : p.id === "timetable" ? "Orario" : "Appelli"}
              </a>)}
          </nav>}
          <a className="link" href={href("cerca")}>Cerca nel libro</a>
          {data.liveSession && <a className="academy-tools__live" href={href("sessione", { da: route })}>● Sessione in corso{data.liveSession.subjectTitle ? ` · ${data.liveSession.subjectTitle}` : ""}</a>}
          <label className="academy-tools__light"><input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} /> Versione leggera</label>
        </div>
      )}
      <MissionLayer query={query} subject={subject} />
      <Book
        open={open}
        onOpen={() => setOpen(true)}
        profile={data.profile}
        leaves={data.book.leaves}
        index={at.index}
        total={at.total}
        turnKey={[path, query.get("appello"), query.get("capitolo"), query.get("nuova"), query.get("settimana")].join(":")}
        pending={pending}
        heads={spread?.heads ?? ["THE ACADEMY", ""]}
        folios={folios(at.index)}
        left={detailFirst ? spread?.right : spread?.left ?? <Loading />}
        right={detailFirst ? spread?.left : spread?.right ?? null}
        prevHref={query.has("task") ? null : toHref(at.index - 1)}
        nextHref={query.has("task") ? null : toHref(at.index + 1)}
        marks={!narrow && marked.length > 0 ? <Bookmarks left={rails.left} right={rails.right} current={currentSubjectId} /> : undefined}
        gutter={current && inGutter ? <GutterRibbon color={current.bookmark.color || current.color} label={current.title} /> : undefined}
        motion={motion}
        single={narrow}
      />
      {!open && <p className="academy-hint">{data.book.chapters ? `${data.book.chapters} ${data.book.chapters === 1 ? "capitolo" : "capitoli"} · ${data.book.pages} ${data.book.pages === 1 ? "pagina" : "pagine"} di appunti` : "Un libro ancora da scrivere"}</p>}
    </main>
  );
}

function spreadFor(location: BookLocation, ctx: Ctx, subjects: AcademySubject[], page: AcademyPage | undefined, topic: AcademyTopic | undefined, error?: string): Spread {
  switch (location.kind) {
    case "front": return frontSpreads[location.page]!(ctx);
    case "search": return searchSpread(ctx);
    case "chapter": {
      const subject = subjects.find((s) => s.id === location.subjectId);
      if (!subject) return missing("Questo capitolo non è tra quelli attivi: potrebbe essere stato archiviato.");
      const make = moduleSpreads[location.module];
      return make ? make(ctx, subject) : missing("Questa sezione del capitolo non esiste.");
    }
    case "page": {
      if (!page) return missing(error ?? "Pagina non trovata.");
      return pageSpread(ctx, page, subjects.find((s) => s.id === page.subjectId));
    }
    case "topic": {
      const subject = topic && subjects.find((s) => s.id === topic.subjectId);
      if (!topic || !subject) return missing(error ?? "Argomento non trovato o in un capitolo archiviato.");
      return programSpread(ctx, subject, topic.id);
    }
    default: return missing("Questo indirizzo non corrisponde a nessuna pagina del libro.");
  }
}

function missing(message: string): Spread {
  return {
    left: <div><PageTitle kicker="Pagina mancante" id="page-title">Pagina non trovata</PageTitle><p>{message}</p></div>,
    right: <div className="center"><p><a className="button" href={href("materie")}>Torna alle materie</a></p><p><a href={href("archivio")}>Apri l’archivio</a></p></div>,
    heads: ["THE ACADEMY", "Indice"],
  };
}
