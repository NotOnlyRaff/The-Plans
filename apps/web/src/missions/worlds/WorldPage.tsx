import { useState, type CSSProperties } from "react";
import type { AreaTaskStats, WorldDetail } from "@the-plan/contracts";
import { Icon } from "../../cosmic/Icon";
import { principles } from "../../cosmic/principles";
import { useMissionData, usePagedMissions } from "../missionClient";
import { MissionTree } from "../MissionTree";
import type { Sector } from "../../cosmic/sectors";
import { WorldEditor, type WorldCollection } from "./WorldEditor";
import { TaskQuickForm, WorldHistoryList, WorldItems, type SelectedEditor, type WorldTask } from "./WorldLists";
import { notifyWorldDataChanged, useWorldRequest } from "./worldData";
import { worldProfile } from "./worldProfiles";
import "./worlds.css";
import { worldForArea, worldHref } from "../../worlds/registry";

type Panel = "overview" | "tasks" | "records" | "notes" | "history" | "principles" | Exclude<WorldCollection, "records">;

const panelLabels: Record<Panel, string> = {
  overview: "Panoramica",
  tasks: "Missioni e task",
  records: "Percorsi e contenuti",
  projects: "Progetti",
  goals: "Obiettivi",
  topics: "Argomenti",
  resources: "Biblioteca",
  milestones: "Traguardi",
  notes: "Note",
  history: "Attività recenti",
  principles: "Principi",
};

const tabs: readonly Panel[] = ["overview", "tasks", "records", "projects", "goals", "topics", "resources", "notes", "history"];
const collections: readonly WorldCollection[] = ["goals", "projects", "topics", "resources", "records", "milestones"];

function PrinciplesPanel() {
  return (
    <div className="world-principles">
      {principles.map((principle) => (
        <article key={principle.id}>
          <h3>{principle.number}. {principle.title}</h3>
          {principle.text.split("\n\n").map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          <details>
            <summary>Frasi nel Reattore</summary>
            <ul>{principle.excerpts.map((excerpt) => <li key={excerpt.id}>{excerpt.text}</li>)}</ul>
          </details>
        </article>
      ))}
      <a className="world-link" href="#/">Torna al Reattore ↗</a>
    </div>
  );
}

interface WorldOverviewProps {
  sector: Sector;
  world: WorldDetail;
  active: number | undefined;
  onNavigate: (panel: Panel, kind?: string) => void;
}

function WorldOverview({ sector, world, active, onNavigate }: WorldOverviewProps) {
  const profile = worldProfile(sector.id);
  const projects = world.projects.filter((project) => !project.archivedAt && project.status === "ACTIVE").length;
  const goals = world.goals.filter((goal) => !goal.archivedAt && goal.status === "ACTIVE").length;
  const records = world.recordKinds.filter((kind) => kind.id !== "note");
  const portals: { panel: Panel; label: string; kind?: string; count?: number }[] = profile.rhythm === "reflect"
    ? [
      { panel: "tasks", label: "Missioni", count: active },
      { panel: "records", label: "Diario", kind: records.find((kind) => kind.id === "journal")?.id },
      { panel: "principles", label: "Principi" },
      { panel: "goals", label: "Obiettivi", count: goals },
      { panel: "notes", label: "Note" },
      { panel: "resources", label: profile.library },
    ]
    : [
      { panel: "tasks", label: "Missioni", count: active },
      { panel: "projects", label: "Progetti", count: projects },
      { panel: "goals", label: "Obiettivi", count: goals },
      { panel: "resources", label: profile.library },
      ...records.slice(0, 2).map((kind) => ({ panel: "records" as const, label: kind.label, kind: kind.id })),
    ];
  if (portals.length < 6) portals.push(...[{ panel: "topics" as const, label: "Argomenti" }, { panel: "milestones" as const, label: "Traguardi" }].slice(0, 6 - portals.length));

  return <div className="world-overview" aria-label={`${profile.codename}: panoramica`}>
    <div className="world-overview__core" aria-hidden="true"><div className="world-overview__core-surface"><span>{profile.codename}</span></div></div>
    <div className="world-overview__portals">
      {portals.map(({ panel, label, kind, count }, index) => <button key={`${panel}-${kind ?? index}`} className="world-overview__portal" data-index={index} type="button" onClick={() => onNavigate(panel, kind)}>
        <span className="world-overview__portal-mark" aria-hidden="true" /><span>{label}</span>{count !== undefined && <small>{count}</small>}
      </button>)}
    </div>
    <div className="world-overview__status" aria-label="Stato dell’area">
      <span>{active ?? "…"} {active === 1 ? "missione aperta" : "missioni aperte"}</span><span>{projects} {projects === 1 ? "progetto attivo" : "progetti attivi"}</span><span>{goals} {goals === 1 ? "obiettivo attivo" : "obiettivi attivi"}</span>
    </div>
  </div>;
}

export function WorldPage({ sector, hash }: { sector: Sector; hash: string }) {
  const profile = worldProfile(sector.id);
  const specialised = worldForArea(sector.id);
  const params = new URLSearchParams(hash.split("?")[1]);
  const entity = params.get("entity");
  const selectedId = params.get("id") ?? undefined;
  const collection = collections.find((entry) => entry === entity);
  // Sprint 03.4.1: the open section lives in the address (?panel=…&kind=…), so it survives a reload
  // and the return from a mission. Changing it goes through the guarded route (unsaved drafts).
  const requested = params.get("panel");
  const urlPanel = requested && Object.hasOwn(panelLabels, requested) ? requested as Panel : undefined;
  const urlKind = params.get("kind") ?? undefined;
  const [editor, setEditor] = useState<SelectedEditor>();
  const [message, setMessage] = useState("");
  const [shownHash, setShownHash] = useState(hash);
  if (shownHash !== hash) { setShownHash(hash); setEditor(undefined); setMessage(""); }
  const worldResponse = useWorldRequest<WorldDetail>(`/api/worlds/${sector.id}`);
  const stats = useMissionData<Record<string, AreaTaskStats>>("/areas/stats");
  const world = worldResponse.data;
  const selectedRecord = world?.records.find((record) => record.id === selectedId);
  const panel = urlPanel
    ?? (collection === "records" && selectedRecord?.kind === "note" ? "notes"
    : collection ?? "overview");
  const taskResponse = usePagedMissions<WorldTask>(panel === "overview" ? null : `/tasks?areaId=${encodeURIComponent(sector.id)}`);
  const tasks = taskResponse.data ?? [];
  const kinds = world?.recordKinds.filter((kind) => kind.id !== "note") ?? [];
  const activeKind = kinds.find((kind) => kind.id === (urlKind ?? selectedRecord?.kind)) ?? kinds[0];
  const noteKind = world?.recordKinds.find((kind) => kind.id === "note");
  const title = panel === "resources" ? profile.library : panelLabels[panel];
  const panelIds = profile.rhythm === "reflect" ? [...tabs.slice(0, 3), "principles" as const, ...tabs.slice(3)] : tabs;
  const relevantWorldId = urlPanel ? undefined : selectedId;

  function navigate(next: Panel, kind?: string) {
    if (next === panel && (!kind || kind === activeKind?.id)) return;
    const query = new URLSearchParams();
    if (next !== "overview") query.set("panel", next);
    if (kind) query.set("kind", kind);
    window.location.assign(`#/settori/${sector.id}${query.size ? "?" + query : ""}`);
  }

  function showContent() {
    if (!world) return null;
    if (panel === "overview") return <WorldOverview sector={sector} world={world} active={stats.data?.[sector.id]?.pendingTasks} onNavigate={navigate} />;
    if (panel === "principles") return <PrinciplesPanel />;
    if (panel === "history") return <WorldHistoryList history={world.history} areaId={sector.id} />;
    if (panel === "tasks") return (
      <>
        <TaskQuickForm areaId={sector.id} onCreated={() => setMessage("Task creato.")} />
        <a className="world-link" href={`#/tasks?area=${sector.id}`}>Apri la Task Matrix ↗</a>
        {taskResponse.loading ? <p role="status">Caricamento missioni…</p> : tasks.length ? <MissionTree tasks={tasks} areaId={sector.id} /> : <p className="world-empty">Nessun task in quest’area.</p>}
      </>
    );
    if (panel === "records" || panel === "notes") {
      const current = panel === "notes" ? noteKind : activeKind;
      if (!current) return <p className="world-empty">Nessuna sezione disponibile.</p>;
      return (
        <>
          {panel === "records" && (
            <div className="world-kind-selector" aria-label="Sezioni dell’area">
              {kinds.map((kind) => <button key={kind.id} type="button" aria-pressed={kind.id === current.id} onClick={() => navigate("records", kind.id)}>{kind.label}</button>)}
            </div>
          )}
          <div className="world-section__tools">
            <h3>{current.label}</h3>
            <button type="button" className="world-action" onClick={() => setEditor({ collection: "records", kind: current.id })}>
              {panel === "notes" ? "Nuova nota" : "Nuovo contenuto"}
            </button>
          </div>
          <WorldItems
            key={current.id}
            areaId={sector.id}
            collection="records"
            items={world.records.filter((record) => record.kind === current.id)}
            tasks={tasks}
            world={world}
            selectedId={relevantWorldId}
            onEdit={setEditor}
          />
        </>
      );
    }

    return (
      <>
        <div className="world-section__tools">
          <button type="button" className="world-action" onClick={() => setEditor({ collection: panel })}>
            {panel === "projects" ? "Nuovo progetto" : panel === "goals" ? "Nuovo obiettivo" : panel === "topics" ? "Nuovo argomento" : panel === "resources" ? "Nuova risorsa" : "Nuovo traguardo"}
          </button>
        </div>
        <WorldItems
          key={panel}
          areaId={sector.id}
          collection={panel}
          items={world[panel]}
          tasks={tasks}
          world={world}
          selectedId={relevantWorldId}
          onEdit={setEditor}
        />
      </>
    );
  }

  return (
    <main className="world-page" data-world={sector.id} data-rhythm={profile.rhythm} data-panel={panel} style={{ "--world-accent": sector.accent } as CSSProperties}>
      <a className="hud-button sector-page__back world-return" href="#/"><Icon name="left" size={18} /> Torna al Command Center</a>
      <header className="world-hero">
        <div className="world-hero__identity">
          <span className="world-hero__mark"><Icon name={sector.icon} size={36} /></span>
          <div>
            <p className="world-eyebrow">{profile.codename} · {profile.heading}</p>
            <h1 id="page-title" tabIndex={-1}>{world?.area.title ?? sector.title}</h1>
          </div>
        </div>
        <p className="world-hero__description">{profile.description}</p>
        <a className="world-link world-hero__schedule" href={`#/calendar?area=${sector.id}`}>Pianificazione temporale ↗</a>
        {specialised && <a className="world-link world-hero__schedule" href={worldHref(specialised.id)}>Entra in {specialised.title} ↗</a>}
      </header>
      {world && (
        <nav className="world-nav" aria-label="Sezioni dell’area">
          {panelIds.map((id) => (
            <button key={id} type="button" aria-current={panel === id ? "page" : undefined} onClick={() => navigate(id)}>
              {id === "resources" ? profile.library : panelLabels[id]}
            </button>
          ))}
        </nav>
      )}
      <section className="world-section" aria-labelledby="world-section-title">
        {panel !== "overview" && <p className="world-section__breadcrumb">{profile.codename} / {title}</p>}
        <h2 id="world-section-title">{title}</h2>
        {worldResponse.error && (
          <div className="world-failure" role="alert">
            <p>{worldResponse.error}</p>
            <button type="button" className="hud-button" onClick={notifyWorldDataChanged}>Riprova</button>
          </div>
        )}
        {!world && !worldResponse.error && <p role="status">Caricamento dell’area…</p>}
        {taskResponse.error && world && <p role="alert">Task: {taskResponse.error}</p>}
        {message && <p role="status" className="world-success">{message}</p>}
        {showContent()}
      </section>
      {world && editor && (
        <WorldEditor
          key={editor.item?.id ?? editor.kind ?? editor.collection}
          areaId={sector.id}
          collection={editor.collection}
          item={editor.item}
          recordKind={world.recordKinds.find((kind) => kind.id === editor.kind)}
          defaultGoalId={editor.defaultGoalId}
          defaultProjectId={editor.defaultProjectId}
          goals={world.goals}
          projects={world.projects}
          topics={world.topics}
          records={world.records}
          tasks={tasks}
          onClose={() => setEditor(undefined)}
          onSaved={() => setMessage("Modifiche salvate.")}
        />
      )}
    </main>
  );
}
