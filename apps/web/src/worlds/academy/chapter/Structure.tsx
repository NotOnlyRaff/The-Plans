import { useState } from "react";
import type { AcademyCurriculum, AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { academySend, learningStateLabel, useAcademy } from "../api";
import { chapterPath } from "../book/locations";
import { openMission } from "../book/MissionLayer";
import { Action, Disclosure, Empty, Field, Form, href, Loading, PageTitle, Select, val } from "../ui";
import type { Ctx, Spread } from "../pages/types";

/** Sprint 07 · chapter opening and program: personal topics (canonical `topics`) next to the official program, kept separate. */
export const programSpread = (ctx: Ctx, s: AcademySubject, focus?: string | null): Spread => ({ left: <TopicTree key={focus ?? ctx.query.get("argomento") ?? s.id} subject={s} focus={focus ?? ctx.query.get("argomento")} />, right: <OfficialProgram subject={s} />, heads: [`${s.title} · Programma personale`, "Programma ufficiale"] });

interface Node extends AcademyTopic { children: Node[] }
function tree(items: AcademyTopic[]): Node[] {
  const map = new Map<string, Node>(items.map((t) => [t.id, { ...t, children: [] }]));
  const roots: Node[] = [];
  for (const n of map.values()) (n.parentId && map.get(n.parentId) ? map.get(n.parentId)!.children : roots).push(n);
  const sort = (list: Node[]) => { list.sort((a, b) => a.position - b.position); list.forEach((n) => sort(n.children)); };
  sort(roots);
  return roots;
}

function TopicTree({ subject, focus }: { subject: AcademySubject; focus: string | null }) {
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  const [open, setOpen] = useState<string | null>(focus);
  if (!topics.data) return <Loading error={topics.error} />;
  const focused = focus && topics.data.items.find((t) => t.id === focus);
  if (focused) return <div>
    <PageTitle kicker={subject.title} id="page-title">{focused.title}</PageTitle>
    <TopicTools topic={focused} all={topics.data.items} subject={subject} />
    <a className="button" href={href(chapterPath(subject.id, "program"))}>Tutti gli argomenti</a>
  </div>;
  const roots = tree(topics.data.items);
  const render = (list: Node[], depth: number) => (
    <ul className={depth ? "topics topics--nested" : "topics"}>
      {list.map((t) => (
        <li key={t.id} className="topic">
          <div className="topic__row">
            <button type="button" className="topic__title" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>{t.title}</button>
            <select className="topic__state" aria-label={`Stato di ${t.title}`} value={t.learningState ?? ""} onChange={(e) => void academySend(`/topics/${t.id}`, "PUT", { expectedVersion: t.version, learningState: e.target.value || null })}>
              <option value="">—</option>{Object.entries(learningStateLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {(t.counts.pages + t.counts.exercises + t.counts.flashcards + t.counts.resources + t.counts.missions) > 0 && (
            <p className="topic__counts small muted">{[t.counts.pages && `${t.counts.pages} pagine`, t.counts.resources && `${t.counts.resources} risorse`, t.counts.exercises && `${t.counts.exercises} esercizi`, t.counts.flashcards && `${t.counts.flashcards} flashcard`, t.counts.missions && `${t.counts.missions} missioni`].filter(Boolean).join(" · ")}</p>
          )}
          {open === t.id && <TopicTools topic={t} all={topics.data!.items} subject={subject} />}
          {t.children.length > 0 && render(t.children, depth + 1)}
        </li>
      ))}
    </ul>
  );
  return (
    <div>
      <PageTitle kicker="Programma personale" id="page-title">Argomenti</PageTitle>
      {roots.length === 0 ? <Empty>Nessun argomento. Aggiungili qui o generali dal programma ufficiale.</Empty> : render(roots, 0)}
      <Form className="form--inline" submit="Aggiungi" onSubmit={(d) => academySend("/topics", "POST", { subjectId: subject.id, title: val(d, "title"), parentId: val(d, "parentId") })}>
        <Field label="Nuovo argomento"><input name="title" required maxLength={200} /></Field>
        <Select label="Dentro" name="parentId" options={[["", "— primo livello —"], ...topics.data.items.map((t) => [t.id, t.title] as [string, string])]} />
      </Form>
      <p className="note">Gli argomenti sono quelli dell’area Università: missioni, risorse e collegamenti li condividono senza copie.</p>
    </div>
  );
}

function TopicTools({ topic, all, subject }: { topic: AcademyTopic; all: AcademyTopic[]; subject: AcademySubject }) {
  const detail = useAcademy<{ missions: { id: string; title: string; status: string }[] }>(`/topics/${topic.id}`);
  const descendants = new Set<string>([topic.id]);
  let grew = true;
  while (grew) { grew = false; for (const t of all) if (t.parentId && descendants.has(t.parentId) && !descendants.has(t.id)) { descendants.add(t.id); grew = true; } }
  return (
    <div className="topic__tools">
      <div className="row">
        <button type="button" className="primary" onClick={() => openMission("new", topic.id)}>Crea missione</button>
        <a href={href(chapterPath(subject.id, "notes"), { argomento: topic.id })}>Appunti collegati</a>
      </div>
      {!detail.data ? <Loading error={detail.error} /> : detail.data.missions.map((m) =>
        <button key={m.id} type="button" className="link" onClick={() => openMission(m.id)}>
          {m.status === "COMPLETED" ? "✓ " : ""}{m.title}
        </button>)}
      {topic.description && <p className="pre">{topic.description}</p>}
      <Disclosure summary="Modifica e organizza">
        <Form className="form--inline" submit="Salva" reset={false} onSubmit={(d) => academySend(`/topics/${topic.id}`, "PUT", { expectedVersion: topic.version, title: val(d, "title"), description: val(d, "description") ?? "" })}>
          <Field label="Titolo"><input name="title" defaultValue={topic.title} required maxLength={200} /></Field>
          <Field label="Descrizione"><input name="description" defaultValue={topic.description} maxLength={4000} /></Field>
        </Form>
        <Form className="form--inline" submit="Sposta" reset={false} onSubmit={(d) => academySend(`/topics/${topic.id}/move`, "POST", { parentId: val(d, "parentId") ?? null, expectedVersion: topic.version })}>
          <Select label="Sposta dentro" name="parentId" defaultValue={topic.parentId ?? ""} options={[["", "— primo livello —"], ...all.filter((t) => !descendants.has(t.id)).map((t) => [t.id, t.title] as [string, string])]} />
        </Form>
        <p className="row small">
          <Action className="link" label="Nuova pagina su questo argomento" run={async () => { const p = await academySend<{ id: string }>("/pages", "POST", { subjectId: subject.id, title: topic.title, topicIds: [topic.id], document: { format: "academy-blocks/1", blocks: [] } }); window.location.hash = href(`pagina/${p.id}`); }} />
          <a href={href("sessione", { capitolo: subject.id, argomento: topic.id })}>Studia ora</a>
          <Action className="link" label="Duplica" run={() => academySend(`/topics/${topic.id}/duplicate`, "POST", {})} />
          <Action className="link danger" label="Archivia (con i sotto-argomenti)" run={() => academySend(`/topics/${topic.id}/archive`, "POST", { archived: true })} />
        </p>
      </Disclosure>
    </div>
  );
}

function OfficialProgram({ subject }: { subject: AcademySubject }) {
  const curricula = useAcademy<{ items: AcademyCurriculum[] }>(`/subjects/${subject.id}/curricula`);
  const topics = useAcademy<{ items: AcademyTopic[] }>(`/subjects/${subject.id}/topics`);
  if (!curricula.data) return <Loading error={curricula.error} />;
  const current = curricula.data.items.find((c) => c.status === "current");
  const old = curricula.data.items.filter((c) => c.status === "superseded");
  return (
    <div>
      <PageTitle kicker="Programma ufficiale">{current ? current.title : "Non ancora trascritto"}</PageTitle>
      {current ? (
        <>
          <p className="small muted">{[current.academicYear, current.sourceLabel, current.versionLabel].filter(Boolean).join(" · ") || "Fonte non indicata"}{current.sourceUrl && <> · <a href={current.sourceUrl} target="_blank" rel="noopener noreferrer">fonte</a></>}</p>
          <ul className="official">
            {current.items.filter((i) => !i.parentId).map((item) => (
              <li key={item.id}>
                <OfficialItem item={item} topics={topics.data?.items ?? []} />
                <ul>{current.items.filter((c) => c.parentId === item.id).map((c) => <li key={c.id}><OfficialItem item={c} topics={topics.data?.items ?? []} /></li>)}</ul>
              </li>
            ))}
          </ul>
          <p className="coverage"><strong>{current.coverage.mapped}</strong> voci su {current.coverage.items} collegate a un argomento personale, {current.coverage.withState} con uno stato indicato.</p>
          <p className="note">{current.coverage.definition}</p>
          {current.coverage.mapped < current.coverage.items && <Action className="link" label="Crea gli argomenti mancanti dal programma" run={() => academySend(`/curricula/${current.id}/topics`, "POST", {})} />}
        </>
      ) : <Empty>Trascrivi il programma pubblicato dal docente: resta separato dal tuo programma personale e non viene mai modificato dalle tue note.</Empty>}
      <Disclosure summary={current ? "Nuova versione del programma ufficiale" : "Trascrivi il programma ufficiale"} open={!current}>
        <Form submit="Salva il programma" onSubmit={(d) => academySend("/curricula", "POST", { subjectId: subject.id, title: val(d, "title") ?? "Programma ufficiale", academicYear: val(d, "year") ?? "", sourceLabel: val(d, "source") ?? "", sourceUrl: val(d, "url"), items: val(d, "items") ?? "", ...(current ? { supersedes: current.id } : {}) })}>
          <div className="row">
            <Field label="Titolo"><input name="title" defaultValue="Programma ufficiale" maxLength={200} /></Field>
            <Field label="Anno accademico"><input name="year" maxLength={20} placeholder="2026/2027" /></Field>
          </div>
          <div className="row">
            <Field label="Fonte"><input name="source" maxLength={300} placeholder="es. Scheda dell’insegnamento" /></Field>
            <Field label="Indirizzo della fonte"><input name="url" type="url" maxLength={2000} /></Field>
          </div>
          <Field label="Voci (una per riga; rientro di due spazi per le sotto-voci)"><textarea name="items" rows={6} required placeholder={"1. Numeri reali\n2. Limiti\n  2.1 Limiti di funzioni"} /></Field>
        </Form>
      </Disclosure>
      {old.length > 0 && <p className="note">Versioni precedenti conservate: {old.map((c) => `${c.title}${c.academicYear ? ` (${c.academicYear})` : ""}`).join(", ")}.</p>}
    </div>
  );
}

function OfficialItem({ item, topics }: { item: AcademyCurriculum["items"][number]; topics: AcademyTopic[] }) {
  return (
    <span className="official__item">
      <span>{item.title}</span>
      <select aria-label={`Argomento personale per «${item.title}»`} value={item.topicId ?? ""} onChange={(e) => void academySend(`/curriculum-items/${item.id}`, "PUT", { topicId: e.target.value || null })}>
        <option value="">non collegata</option>{topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
      </select>
    </span>
  );
}
