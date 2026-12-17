import { useState } from "react";
import type { TaskSummary } from "@the-plan/contracts";
import type { BriefcaseKind, BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import type { WorldProps } from "../registry";
import { requestJarvis } from "../../jarvis/jarvisBridge";
import { useMissionData } from "../../missions/missionClient";
import { FinanceView } from "./rooms/FinanceView";
import { BriefcasePortal, type BriefcasePortalLink } from "./portal/BriefcasePortal";
import { base, href, missionHref, modules } from "./config";
import { ConsolidatedProjectsFinance, openScenario, ProjectDossier, ProjectWorkshop } from "./rooms/Projects";
import { RecordDetail, RecordEditor, RecordList, useRecords } from "./rooms/Records";
import "./briefcase.css";

const destinations = ["career", "projects", "skills", "knowledge", "toolkit", "opportunities", "portfolio", "enterprise"] as const;
const links: BriefcasePortalLink[] = destinations.map((id) => ({ id, href: href(id) }));
const archiveSections = { skills: "skill", knowledge: "knowledge", toolkit: "tool", opportunities: "opportunity", portfolio: "portfolio", enterprise: "idea" } as const;

export default function BriefcaseWorld({ path }: WorldProps) {
  const [section = "", item = "", tab = "", id = ""] = path.split("/");
  let view;
  if (!section) view = <BriefcasePortal links={links} />;
  else if (section === "career") {
    const kinds = { experience: "experience", role: "role", progress: "progress" } as const;
    const kind = kinds[item as keyof typeof kinds];
    if (item === "finance") view = <CareerFinance />;
    else if (kind) view = <Archive kind={kind} path={`career/${item}`} id={tab} />;
    else if (item === "settings") view = <CareerSettings />;
    else view = <CareerCenter />;
  } else if (section === "projects") {
    if (item === "finance") view = <ConsolidatedProjectsFinance />;
    else if (!item) view = <ProjectWorkshop />;
    else if (tab === "phase" && id) view = <RecordDetail key={id} id={id} kind="phase" path={`projects/${item}/roadmap`} />;
    else if (tab === "document" && id) view = <RecordDetail key={id} id={id} kind="knowledge" path={`projects/${item}/docs`} />;
    else view = <ProjectDossier key={item} id={item} tab={tab} />;
  } else {
    const kind = archiveSections[section as keyof typeof archiveSections];
    if (!kind) view = <section><h1 id="page-title" tabIndex={-1}>Sezione non disponibile</h1><a href={href()}>Torna alla valigetta</a></section>;
    else if (section === "skills" && item === "evidence") view = <Archive kind="evidence" path="skills/evidence" id={tab} />;
    else view = <Archive key={section} kind={kind} path={section} id={item} />;
  }
  return <main className="briefcase-world" data-section={section || "portal"}>{view}</main>;
}

function Archive({ kind, path, id }: { kind: BriefcaseKind; path: string; id: string }) {
  if (id) return <RecordDetail key={id} id={id} kind={kind} path={path} />;
  const config = modules[kind];
  return <><header className="bc-heading"><div><h1 id="page-title" tabIndex={-1}>{config.title}</h1><p>{config.intro}</p></div>
    {path.startsWith("career/") && <a href={href("career")}>Career Center</a>}</header>
    {kind === "skill" && <SkillHierarchy />}
    <RecordList key={kind} kind={kind} path={path} intro={false} />
  </>;
}

function SkillHierarchy() {
  const { data, error, loading } = useRecords("skill", "limit=100");
  const items = data?.items ?? [];
  const known = new Set(items.map(({ id }) => id));
  const roots = items.filter(({ parentId }) => !parentId || !known.has(parentId));
  function nodes(rows: BriefcaseRecord[], depth = 1) {
    return <ul>{rows.map((entry) => {
      const children = depth < 8 ? items.filter((row) => row.parentId === entry.id) : [];
      return <li key={entry.id}><a href={href(`skills/${entry.id}`)}>{entry.title}</a>
        <span> {[entry.details.domain, entry.details.area, entry.state].filter(Boolean).join(" · ")}</span>{children.length > 0 && nodes(children, depth + 1)}
      </li>;
    })}</ul>;
  }
  return <details className="bc-panel bc-tree"><summary>Albero delle competenze</summary>
    {loading && <p role="status">Caricamento…</p>}{error && <p role="alert">{error}</p>}
    {roots.length ? nodes(roots) : <p>Aggiungi una competenza per iniziare.</p>}
    {data && data.total > 100 && <p>Anteprima delle 100 schede aggiornate più di recente. Usa la ricerca per esplorare il resto.</p>}
  </details>;
}

function CareerCenter() {
  const settings = useRecords("career-settings", "limit=1").data?.items[0];
  const hidden = new Set((settings?.details.hidden ?? "").split(",").map((label) => label.trim().toLowerCase()));
  return <>
    <header className="bc-heading"><div><h1 id="page-title" tabIndex={-1}>Career Center</h1>
      <p>Rivedi i ruoli che ricopri, documenta quello che hai imparato e pianifica il prossimo passo.</p></div>
      <div className="bc-actions"><a href={href("career/settings")}>Personalizza</a>
        <button type="button" onClick={() => requestJarvis({ conversationId: null, strategic: null, draft: "Riepiloga i progressi professionali di THE BRIEFCASE che sei autorizzato a consultare." })}>Apri JARVIS</button></div></header>
    <div className="bc-dashboard">
      {!hidden.has("esperienze") && <CareerPreview kind="experience" path="career/experience" title="Esperienze" />}
      {!hidden.has("progressi") && <CareerPreview kind="progress" path="career/progress" title="Progressi recenti" />}
      {!hidden.has("missioni") && <CareerMissions />}
      {!hidden.has("economia") && <section className="bc-panel"><h2>Career Finance</h2><p>Retribuzione, rimborsi e spese del lavoro.</p><a href={href("career/finance")}>Apri Career Finance</a></section>}
    </div>
    <section className="bc-panel"><h2>Timeline professionale</h2><CareerTimeline />
      <div className="bc-actions"><a href={href("career/experience")}>Esperienze</a><a href={href("career/role")}>Ruoli</a><a href={href("career/progress")}>Progressi</a>
        <a href="#/strategy">Obiettivi</a><a href="#/calendar">Temporal Command</a></div>
    </section>
  </>;
}

function CareerTimeline() {
  const { data, error, loading } = useMissionData<BriefcaseRecord[]>(`${base}/career/timeline`);
  if (error) return <p role="alert">{error}</p>;
  if (loading) return <p role="status">Caricamento…</p>;
  if (!data?.length) return <p>Le esperienze, i ruoli e i progressi che registri appariranno qui.</p>;
  return <ol className="bc-rows">{data.map((entry) => <li key={entry.id}>
    <a href={href(`career/${entry.kind}/${entry.id}`)}>{entry.title}</a>
    <span>{entry.date ? <time dateTime={entry.date}>{entry.date}</time> : "Data non specificata"}</span>
  </li>)}</ol>;
}

function CareerPreview({ kind, path, title }: { kind: "experience" | "progress"; path: string; title: string }) {
  const { data, loading, error } = useRecords(kind, "limit=4");
  return <section className="bc-panel"><h2>{title}</h2>
    {loading && <p role="status">Caricamento…</p>}{error && <p role="alert">{error}</p>}
    {data?.items.length === 0 && <p>Nessuna scheda attiva.</p>}
    <ul className="bc-rows">{data?.items.map((entry) => <li key={entry.id}><a href={href(`${path}/${entry.id}`)}>{entry.title}</a>
      <span>{[entry.details.company, entry.state, entry.date].filter(Boolean).join(" · ")}</span></li>)}</ul>
    <a href={href(path)}>{kind === "experience" ? "Gestisci esperienze" : "Gestisci progressi"}</a>
  </section>;
}

function CareerMissions() {
  const { data, error } = useMissionData<TaskSummary[]>("/tasks?areaId=lavoro&view=planned&limit=5");
  return <section className="bc-panel"><h2>Prossime missioni</h2>
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>Nessuna missione pianificata.</p>}
    <ul className="bc-rows">{data?.map((row) => <li key={row.id}><a href={`#/task/${row.id}`}>{row.title}</a></li>)}</ul>
    <div className="bc-actions"><a href={missionHref()}>Nuova missione</a><a href="#/tasks?area=lavoro">Task Matrix</a></div>
  </section>;
}

function CareerSettings() {
  const data = useRecords("career-settings", "limit=1");
  const [saved, setSaved] = useState(false);
  return <section className="bc-panel"><h1 id="page-title" tabIndex={-1}>Impostazioni Career Center</h1>
    <p>Indica i riquadri da nascondere separati da virgola.</p>
    {data.loading && <p role="status">Caricamento…</p>}{data.error && <p role="alert">{data.error}</p>}
    {data.data && <RecordEditor key={data.data.items[0]?.version ?? "new"} kind="career-settings" initial={data.data.items[0]}
      fixedTitle="Preferenze Career Center" onSave={() => setSaved(true)} onCancel={() => { window.location.hash = href("career"); }} />}
    {saved && <p role="status">Preferenze salvate.</p>}
  </section>;
}

function CareerFinance() {
  const { data, error } = useRecords("experience", "limit=100");
  const archived = useRecords("experience", "limit=100&archived=true");
  const targets = [...(data?.items ?? []), ...(archived.data?.items ?? [])].map((row) => ({ id: row.id, title: row.title, company: row.details.company }));
  return <><header className="bc-heading"><div><h1 id="page-title" tabIndex={-1}>Career Finance</h1>
    <p>Consulta entrate incassate e costi attribuiti alle tue esperienze.</p></div><a href={href("career")}>Career Center</a></header>
    {(error || archived.error) && <p role="alert">{error || archived.error}</p>}
    <FinanceView scope="career" targets={targets} onOpenScenario={openScenario} />
  </>;
}
