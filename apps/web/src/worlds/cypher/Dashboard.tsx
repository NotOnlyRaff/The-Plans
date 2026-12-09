import { useState } from "react";
import type { CypherDashboard, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import { base, formatDate, href, lastLocation, useData } from "./api";
import { Heading, Panel, State } from "./ui";

const panels = { texts: "Testi recenti", projects: "Progetti attivi", sessions: "Sessioni", planned: "In calendario", journal: "Diario", access: "Accessi rapidi" } as const;
type PanelId = keyof typeof panels;
const prefKey = "the-plan.cypher.dashboard.hidden";
const sessionNames: Record<string, string> = { freestyle: "Freestyle", scrittura: "Scrittura", voce: "Voce", esercizio: "Esercizio" };

function readHidden(): PanelId[] {
  try { return JSON.parse(window.localStorage.getItem(prefKey) ?? "[]") as PanelId[]; } catch { return []; }
}

/** 07.E.2 · Panoramica essenziale: solo conteggi e elenchi documentati, nessuna metrica di qualità. */
export default function Dashboard({ query }: { query: URLSearchParams }) {
  const { data, loading, error } = useData<CypherDashboard>(`${base}/dashboard`);
  const [hidden, setHidden] = useState<PanelId[]>(readHidden);
  const [editing, setEditing] = useState(false);
  const q = query.get("q");
  const resume = lastLocation();
  function toggle(id: PanelId) {
    const next = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setHidden(next);
    try { window.localStorage.setItem(prefKey, JSON.stringify(next)); } catch { /* preference only */ }
  }
  const show = (id: PanelId) => !hidden.includes(id);
  return <>
    <Heading title="Panoramica" intro="Il punto da cui riprendere: testi, idee, progetti e sessioni. Nessun punteggio, nessuna classifica.">
      {resume && resume !== "studio" && <a href={href(resume)}>Riprendi da dove eri</a>}
      <a className="cy-button" href={href("pen/new")}>Nuovo testo</a>
      <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing}>Personalizza</button>
    </Heading>
    {editing && <Panel title="Sezioni visibili"><div className="cy-actions">{(Object.keys(panels) as PanelId[]).map((id) =>
      <label key={id} style={{ display: "flex", gap: ".35rem", alignItems: "center" }}><input type="checkbox" checked={show(id)} onChange={() => toggle(id)} />{panels[id]}</label>)}</div></Panel>}
    {q && <SearchResults q={q} />}
    <State loading={loading} error={error}>
      {data && <div className="cy-grid">
        {show("texts") && <Panel title="Testi recenti" actions={<a href={href("pen")}>Tutti</a>}>
          {data.recentTexts.length ? <ul className="cy-rows">{data.recentTexts.map((t) => <li key={t.id}><a href={href(`pen/${t.id}`)}>{t.title}</a><span>{t.lines} righe · {formatDate(t.updatedAt)}</span></li>)}</ul>
            : <p className="cy-state">Nessun testo. Per iniziare basta aprire una pagina.</p>}
          <p className="cy-meta">{data.ideas} idee nell'Idea Bank · {data.lexemes} voci nel Lessico · {data.takes} registrazioni</p>
        </Panel>}
        {show("projects") && <Panel title="Progetti attivi" actions={<a href={href("artist/projects")}>Progetti</a>}>
          {data.activeProjects.length ? <ul className="cy-rows">{data.activeProjects.map((p) => <li key={p.id}><a href={href(`artist/projects/${p.id}`)}>{p.title}</a><span>{p.status === "ACTIVE" ? "Attivo" : "Pianificato"}</span></li>)}</ul>
            : <p className="cy-state">Nessun progetto artistico attivo.</p>}
        </Panel>}
        {show("sessions") && <Panel title="Sessioni recenti" actions={<a href={href("freestyle")}>Freestyle</a>}>
          {data.recentSessions.length ? <ul className="cy-rows">{data.recentSessions.map((s) => <li key={s.id}><span>{sessionNames[s.kind] ?? s.kind}{s.mode ? ` · ${s.mode}` : ""}</span><span>{formatDate(s.startedAt)}{s.status === "active" ? " · in corso" : ""}</span></li>)}</ul>
            : <p className="cy-state">Nessuna sessione registrata.</p>}
        </Panel>}
        {show("planned") && <Panel title="In calendario" actions={<a href="#/calendar">Temporal Command</a>}>
          {data.plannedSessions.length ? <ul className="cy-rows">{data.plannedSessions.map((s) => <li key={s.id}><span>{s.title}</span><span>{formatDate(s.startsAt ?? s.date)}</span></li>)}</ul>
            : <p className="cy-state">Nessuna sessione pianificata. Pianificale dal Freestyle o dal Mic.</p>}
        </Panel>}
        {show("journal") && <Panel title="Diario" actions={<a href={href("journal")}>Apri</a>}>
          {data.journal.length ? <ul className="cy-rows">{data.journal.map((j) => <li key={j.id}><a href={href(`journal/${j.id}`)}>{j.title}</a><span>{formatDate(j.updatedAt)}</span></li>)}</ul>
            : <p className="cy-state">Il diario è vuoto.</p>}
        </Panel>}
        {show("access") && <Panel title="Accessi rapidi"><div className="cy-actions">
          <a href={href("pen", { mode: "ideas" })}>Idea Bank</a><a href={href("lexicon/rime")}>Rhyme Explorer</a><a href={href("freestyle")}>Allenamento</a>
          <a href={href("mic")}>Registra</a><a href={href("rhetoric/percorso")}>Percorso</a><a href={href("artist")}>Identità</a></div></Panel>}
      </div>}
    </State>
  </>;
}

function SearchResults({ q }: { q: string }) {
  const { data, loading, error } = useData<{ texts: CypherTextSummary[]; records: { id: string; kind: string; title: string }[]; techniques: { slug: string; name: string }[] }>(`${base}/search?q=${encodeURIComponent(q)}`);
  const where: Record<string, string> = { idea: "pen?mode=ideas", lexeme: "lexicon", journal: "journal", artist: "archives", work: "archives", analysis: "archives" };
  return <Panel title={`Risultati per «${q}»`}>
    <State loading={loading} error={error} empty={data && !data.texts.length && !data.records.length && !data.techniques.length ? "Nessun risultato." : false}>
      <ul className="cy-rows">
        {data?.texts.map((t) => <li key={t.id}><a href={href(`pen/${t.id}`)}>{t.title}</a><span>Testo</span></li>)}
        {data?.records.map((r) => <li key={r.id}><a href={`#/mondo/cypher/${where[r.kind] ?? "studio"}`}>{r.title}</a><span>{r.kind}</span></li>)}
        {data?.techniques.map((t) => <li key={t.slug}><a href={href(`rhetoric/${t.slug}`)}>{t.name}</a><span>Tecnica</span></li>)}
      </ul>
    </State>
  </Panel>;
}
