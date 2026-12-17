import type { AcademyFlashcard, AcademyPageSummary, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { academySend, formatDate, learningStateLabel, moduleLabel, useAcademy } from "../api";
import { chapterPath, roman, visibleModules } from "../book/locations";
import { openMission } from "../book/MissionLayer";
import { Action, Disclosure, Empty, href, Loading, PageTitle, Pill, Section } from "../ui";
import type { Ctx, Spread } from "../pages/types";

type Props = { ctx: Ctx; subject: AcademySubject };

export function openingSpread(ctx: Ctx, subject: AcademySubject): Spread {
  return {
    left: <Subject key={subject.id} ctx={ctx} subject={subject} />,
    right: <Notebook key={`notes:${subject.id}`} subject={subject} />,
    heads: ["Materia", "Quaderno e materiali"],
  };
}

function Subject({ ctx, subject: s }: Props) {
  const number = ctx.subjects.findIndex((entry) => entry.id === s.id) + 1;
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${s.id}/topics`);
  const due = useAcademy<{ items: AcademyFlashcard[] }>(`/review/due?subjectId=${s.id}`);
  const recent = ctx.overview.recentPages.find((p) => p.subjectId === s.id);
  const review = visibleModules(s.modules).includes("review") && due.data?.items.length;
  const states = new Map<string, number>();
  for (const t of topics.data?.items ?? []) {
    const label = learningStateLabel[t.learningState ?? ""] ?? "Senza stato";
    states.set(label, 1 + (states.get(label) ?? 0));
  }
  return <div className="subject-opening">
    <PageTitle kicker={`Capitolo ${roman(number).toUpperCase()}`} id="page-title">{s.title}</PageTitle>
    <div className="row">
      <button type="button" className="primary" onClick={() => openMission("new")}>Crea missione</button>
      <a href={href("sessione", { capitolo: s.id, da: ctx.route })}>Studia ora</a>
      <a href={href("materie", { capitolo: s.id })}>Gestisci</a>
    </div>
    <nav className="subject-jumps" aria-label="Quaderno della materia">
      <a href={href(chapterPath(s.id, "notes"))}>Appunti · {s.counts.pages}</a>
      {visibleModules(s.modules).includes("library") && <a href={href(chapterPath(s.id, "library"))}>Materiali · {s.counts.resources}</a>}
    </nav>
    {!!(review || recent) && <div className="next-action">
      <span>Prossima azione</span>
      {review ? <a href={href(`studio/ripasso/${s.id}`, { da: ctx.route })}>Ripassa {review} flashcard →</a>
        : recent && <a href={href(`pagina/${recent.id}`)}>Riprendi «{recent.title}» →</a>}
    </div>}
    <Section title="Argomenti">
      {!topics.data ? <Loading error={topics.error} /> : !topics.data.items.length ? <Empty>Nessun argomento nel programma.</Empty> :
        <ol className="reading-list">
          {topics.data.items.filter((t) => !t.parentId).map((t) => <li key={t.id}>
            <a href={href(`argomento/${t.id}`)}>{t.title}</a>
            {t.learningState && <Pill>{learningStateLabel[t.learningState]}</Pill>}
          </li>)}
        </ol>}
      <a className="button" href={href(chapterPath(s.id, "program"))}>Programma e argomenti →</a>
    </Section>
    <Disclosure summary="Informazioni e progressi dichiarati">
      <p>{[s.teacher, s.credits != null && `${s.credits} CFU`, s.objective, s.description].filter(Boolean).join(" · ")}</p>
      <p>{s.counts.topics} argomenti · {s.counts.pages} pagine</p>
      <p className="states">{Array.from(states, ([label, count]) => <Pill key={label}>{label} · {count}</Pill>)}</p>
    </Disclosure>
  </div>;
}

const tools: Record<string, string> = {
  library: "Biblioteca e PDF", exercises: "Esercizi e tentativi", review: "Flashcard e ripasso",
  exams: "Esami, tentativi e simulazioni",
};

function Notebook({ subject: s }: Pick<Props, "subject">) {
  const pages = useAcademy<{ items: AcademyPageSummary[] }>(`/pages?subjectId=${s.id}`);
  const latest = pages.data?.items.slice().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4);
  return <div className="notebook">
    <PageTitle kicker="Quaderno">Appunti</PageTitle>
    <div className="row">
      <Action className="primary" label="Nuovo appunto" run={async () => {
        const page = await academySend<{ id: string }>("/pages", "POST", {
          subjectId: s.id, title: "Nuova pagina", document: { format: "academy-blocks/1", blocks: [] },
        });
        window.location.hash = href(`pagina/${page.id}`);
      }} />
      <a href={href(chapterPath(s.id, "notes"))}>Tutti gli appunti</a>
    </div>
    {!latest ? <Loading error={pages.error} /> : latest.length ? <ul className="reading-list">
      {latest.map((p) => <li key={p.id}><a href={href(`pagina/${p.id}`)}>{p.title}</a><span>{formatDate(p.updatedAt)}</span></li>)}
    </ul> : <Empty>Ancora nessun appunto.</Empty>}
    <Section title="Materiali e studio">
      <nav className="subject-tools" aria-label="Materiali e studio">
        {visibleModules(s.modules).filter((m) => !["notes", "program"].includes(m)).map((m) =>
          <a key={m} href={href(chapterPath(s.id, m))}>{tools[m] ?? moduleLabel[m]}<span aria-hidden="true">→</span></a>)}
      </nav>
    </Section>
  </div>;
}
