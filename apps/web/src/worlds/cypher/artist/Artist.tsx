import { useState } from "react";
import type { CypherRecord, CypherTake, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldProject } from "@the-plan/contracts";
import { base, formatDate, formatDuration, href, mutate, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, Tags, useAction } from "../ui";
import { RecordForm, type Field } from "../RecordForm";

const identityFields: Field[] = [
  { key: "artistName", label: "Nome d'arte", type: "text" }, { key: "themes", label: "Temi", type: "list" }, { key: "influences", label: "Influenze", type: "list" }, { key: "styles", label: "Stili", type: "list" },
  { key: "vision", label: "Visione", type: "long" }, { key: "values", label: "Valori", type: "long" }, { key: "imagery", label: "Immaginario", type: "long" }, { key: "language", label: "Linguaggio", type: "long" },
  { key: "goals", label: "Obiettivi artistici", type: "long" }, { key: "direction", label: "Direzione", type: "long" }, { key: "experiments", label: "Sperimentazioni", type: "long" }, { key: "evolution", label: "Evoluzione", type: "long" },
];
const profileFields: Field[] = [
  { key: "type", label: "Formato", type: "text", options: ["singolo", "EP", "album", "mixtape", "raccolta", "concept project", "progetto sperimentale", "performance"] },
  { key: "beats", label: "Strumentali (riferimenti)", type: "list" }, { key: "direction", label: "Direzione artistica", type: "long" },
];
const tabs = [["", "Identità"], ["projects", "Progetti"], ["portfolio", "Portfolio"]] as const;
const statusLabel: Record<string, string> = { PLANNED: "Pianificato", ACTIVE: "Attivo", PAUSED: "In pausa", COMPLETED: "Completato" };

/** 07.E.10 · THE ARTIST: identità artistica, progetti canonici dell'area rap, portfolio. */
export default function Artist({ rest }: { rest: string[] }) {
  const [tab = "", id] = rest;
  return <>
    <nav className="cy-tabs" aria-label="The Artist">{tabs.map(([t, label]) => <a key={t} href={href(t ? `artist/${t}` : "artist")} aria-current={tab === t ? "page" : undefined}>{label}</a>)}</nav>
    {tab === "projects" ? (id ? <Project id={id} /> : <Projects />) : tab === "portfolio" ? <Portfolio /> : <Identity />}
  </>;
}

/** Una sola scheda d'identità, versionata: la cronologia racconta l'evoluzione. */
function Identity() {
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useRecords("identity", `limit=1&r=${reload}`);
  const history = useData<{ version: number; savedAt: string }[]>(data?.items[0] ? `${base}/record/${data.items[0].id}/history?r=${reload}` : null);
  const record = data?.items[0] ?? null;
  return <>
    <Heading title="Identità artistica" intro="Chi sei come artista, oggi. Ogni salvataggio conserva la versione precedente: l'evoluzione resta leggibile." />
    <State loading={loading} error={error}>
      <div className="cy-grid">
        <Panel title={record ? "La tua identità" : "Inizia a definirla"}>
          <RecordForm kind="identity" record={record} fields={identityFields} titleLabel="Titolo della scheda" bodyLabel="Manifesto" onSaved={() => setReload((n) => n + 1)} />
        </Panel>
        {history.data && history.data.length > 0 && <Panel title="Evoluzione"><ul className="cy-rows">{history.data.map((h) => <li key={h.version}><span>Versione {h.version}</span><span>{formatDate(h.savedAt)}</span></li>)}</ul></Panel>}
      </div>
    </State>
  </>;
}

function Projects() {
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useData<WorldProject[]>(`/worlds/rap/projects?r=${reload}`);
  const [title, setTitle] = useState("");
  const action = useAction();
  const items = (data ?? []).filter((p) => !p.archivedAt);
  return <>
    <Heading title="Progetti" intro="Singoli, EP, album, raccolte, performance. Sono i progetti dell'area Rap di THE PLAN: missioni, calendario ed economia restano collegati." />
    <Panel title="Nuovo progetto">
      <form className="cy-actions" onSubmit={(e) => { e.preventDefault(); if (title.trim()) void action.run(async () => { await mutate("/worlds/rap/projects", "POST", { title: title.trim(), status: "PLANNED" }); setTitle(""); setReload((n) => n + 1); }, "Progetto creato nell'area Rap."); }}>
        <label className="sr-only" htmlFor="cy-proj">Titolo</label><input id="cy-proj" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titolo del progetto" maxLength={200} />
        <button type="submit" disabled={action.busy}>Crea</button>
      </form>
      <Feedback error={action.error} done={action.done} />
    </Panel>
    <State loading={loading} error={error} empty={items.length === 0 ? "Nessun progetto nell'area Rap." : false}>
      <ul className="cy-cards cy-cards--compact">{items.map((p) => <li key={p.id}><a href={href(`artist/projects/${p.id}`)}><strong>{p.title}</strong><span>{statusLabel[p.status] ?? p.status}{p.targetDate ? ` · entro ${formatDate(p.targetDate)}` : ""}</span></a></li>)}</ul>
    </State>
  </>;
}

type Overview = { profile: CypherRecord | null; texts: CypherTextSummary[]; takes: { id: string; title: string; durationMs: number; createdAt: string }[]; ideas: CypherRecord[]; economy: { kind: string; state: string; cents: number; n: number }[] };
const euro = (cents: number) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);

function Project({ id }: { id: string }) {
  const [reload, setReload] = useState(0);
  const project = useData<WorldProject>(`/worlds/rap/projects/${id}`);
  const overview = useData<Overview>(`${base}/projects/${id}/overview?r=${reload}`);
  const action = useAction();
  const o = overview.data;
  const sum = (kind: string, state: string) => o?.economy.filter((e) => e.kind === kind && e.state === state).reduce((s, e) => s + e.cents, 0) ?? 0;
  return <State loading={project.loading || overview.loading} error={project.error ?? overview.error}>
    {project.data && o && <>
      <Heading title={project.data.title} intro={`${statusLabel[project.data.status] ?? project.data.status}${project.data.description ? ` · ${project.data.description}` : ""}`}>
        <a href={href("artist/projects")}>← Progetti</a>
        <a href="#/settori/rap">Area Rap ↗</a>
      </Heading>
      <div className="cy-grid">
        <Panel title="Profilo artistico">
          <RecordForm kind="project-profile" record={o.profile} fields={profileFields} extra={o.profile ? {} : { projectId: id }} titleLabel="Titolo" bodyLabel="Concept" bodyRows={4} onSaved={() => setReload((n) => n + 1)} />
          {o.profile && <label style={{ display: "flex", gap: ".4rem", alignItems: "center", marginTop: ".6rem" }}><input type="checkbox" checked={o.profile.portfolio}
            onChange={() => void action.run(async () => { await mutate(`${base}/record/${o.profile!.id}`, "PATCH", { expectedVersion: o.profile!.version, portfolio: !o.profile!.portfolio }); setReload((n) => n + 1); })} />Mostra nel portfolio</label>}
          <Feedback error={action.error} done={action.done} />
        </Panel>
        <Panel title={`Testi (${o.texts.length})`} actions={<a href={href("pen/new")}>Nuovo</a>}>
          {o.texts.length ? <ul className="cy-rows">{o.texts.map((t) => <li key={t.id}><a href={href(`pen/${t.id}`)}>{t.title}</a><span>{t.lines} righe</span></li>)}</ul> : <p className="cy-state">Collega un testo dal pannello Dettagli del Workshop.</p>}
        </Panel>
        <Panel title={`Registrazioni (${o.takes.length})`}>
          {o.takes.length ? <ul className="cy-rows">{o.takes.map((t) => <li key={t.id}><a href={href(`mic/${t.id}`)}>{t.title}</a><span>{formatDuration(t.durationMs)}</span></li>)}</ul> : <p className="cy-state">Nessuna take sui testi del progetto.</p>}
        </Panel>
        <Panel title="Economia" actions={<span className="cy-meta">sola lettura</span>}>
          {o.economy.length ? <dl className="cy-stats">
            <div><dt>Entrate effettive</dt><dd>{euro(sum("income", "actual"))}</dd></div>
            <div><dt>Uscite effettive</dt><dd>{euro(sum("expense", "actual"))}</dd></div>
            <div><dt>Entrate previste</dt><dd>{euro(sum("income", "planned"))}</dd></div>
            <div><dt>Uscite previste</dt><dd>{euro(sum("expense", "planned"))}</dd></div>
          </dl> : <p className="cy-state">Nessun movimento collegato al progetto.</p>}
          <p className="cy-note">I movimenti si registrano nell'Economic Intelligence: qui solo il riepilogo per progetto.</p>
        </Panel>
        {o.ideas.length > 0 && <Panel title="Idee collegate"><ul className="cy-rows">{o.ideas.map((i) => <li key={i.id}><span>{i.title}</span><span>{String(i.details.type ?? "")}</span></li>)}</ul></Panel>}
      </div>
    </>}
  </State>;
}

function Portfolio() {
  const profiles = useRecords("project-profile", "portfolio=true&limit=50");
  const takes = useData<{ items: CypherTake[] }>(`${base}/takes?favorite=true`);
  return <>
    <Heading title="Portfolio" intro="Una selezione privata di progetti e registrazioni da mostrare. Nulla viene pubblicato: è una vista per te." />
    <div className="cy-grid">
      <Panel title="Progetti">
        <State loading={profiles.loading} error={profiles.error} empty={profiles.data?.items.length === 0 ? "Nessun progetto nel portfolio: attivalo dal profilo di un progetto." : false}>
          <ul className="cy-rows">{profiles.data?.items.map((p) => <li key={p.id}><span><a href={href(`artist/projects/${p.projectId}`)}>{p.title}</a><br />{p.body.slice(0, 160)}<Tags items={p.tags} /></span><span>{String(p.details.type ?? "")}</span></li>)}</ul>
        </State>
      </Panel>
      <Panel title="Registrazioni preferite">
        <State loading={takes.loading} error={takes.error} empty={takes.data?.items.length === 0 ? "Nessuna take preferita." : false}>
          <ul className="cy-rows">{takes.data?.items.map((t) => <li key={t.id}><a href={href(`mic/${t.id}`)}>{t.title}</a><span>{formatDuration(t.durationMs)}</span></li>)}</ul>
        </State>
      </Panel>
    </div>
  </>;
}
