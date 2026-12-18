import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGuardedRoute } from "./missions/useGuardedRoute";
import { CommandCenter } from "./cosmic/CommandCenter";
import { GraphicsQuality, useGraphicsQuality } from "./cosmic/GraphicsQuality";
import { Icon } from "./cosmic/Icon";
import { SectorPage } from "./cosmic/SectorPage";
import { StarField } from "./cosmic/StarField";
import { sectorHref, sectors } from "./cosmic/sectors";
import { SystemStatusPage } from "./SystemStatusPage";
import { readSystemDiagnostics, type SystemDiagnostics } from "./status";
import { Calendar } from "./temporal/Calendar";
import { TaskMatrix } from "./missions/TaskMatrix";
import { MissionArchitectNew, TaskDetail } from "./missions/TaskDetail";
import { announceServiceRecovery, useMissionData } from "./missions/missionClient";
import { enterInitialRoute, enterRoute } from "./missions/navigationContext";
import type { AreaTaskStats, EnvironmentResponse, GlobalTaskStats } from "@the-plan/contracts";
import "./cosmic/cosmic.css";

const WorldHost = lazy(() => import("./worlds/WorldHost").then((module) => ({ default: module.WorldHost })));
const StrategicRoom = lazy(() => import("./strategic/StrategicRoom").then((module) => ({ default: module.StrategicRoom })));

export function App() {
  const route = useGuardedRoute();
  const previousRoute = useRef(route);
  const sector = sectors.find((entry) => sectorHref(entry) === route.split("?")[0]);
  const isStatus = route === "#/stato";
  const isStrategic = route.split("?")[0] === "#/strategy";
  const isCalendar = route.startsWith("#/calendar");
  const isMatrix = route.startsWith("#/tasks");
  const isNewMission = route.startsWith("#/mission/new");
  const taskId = /^#\/task\/([0-9a-f-]{36})$/i.exec(route)?.[1];
  // Sprint 07 · Personal Worlds: `#/mondo/<id>/…`, resolved by the world registry (src/worlds).
  const isWorld = route.startsWith("#/mondo/");
  const isHome = !sector && !isStatus && !isStrategic && !isMatrix && !isCalendar && !isNewMission && !taskId && !isWorld;
  const areaStats = useMissionData<Record<string, AreaTaskStats>>(isHome ? "/areas/stats" : null);
  const globalStats = useMissionData<GlobalTaskStats>(isHome ? "/tasks/stats" : null);
  const [selectedId, setSelectedId] = useState<string>();
  const { quality, applyQuality } = useGraphicsQuality();
  // Sprint 05.8 · the API is the only source of the environment (personal, demo, test, isolated live test).
  const environment = useMissionData<EnvironmentResponse>("/environment");
  const mode = environment.data?.mode;
  const isDemo = mode === "demo";
  const marked = mode && mode !== "personal" ? mode : undefined;
  useLayoutEffect(() => { document.title = marked ? `THE PLAN · ${{ demo: "DEMO", test: "TEST", live: "COLLAUDO LIVE" }[marked]}` : "THE PLAN"; }, [marked]);

  useLayoutEffect(() => { enterInitialRoute(previousRoute.current); }, []);
  useLayoutEffect(() => {
    if (previousRoute.current !== route) {
      enterRoute(previousRoute.current, route);
      previousRoute.current = route;
      document.getElementById("page-title")?.focus({ preventScroll: true });
    }
  }, [route]);

  const isDegraded = Boolean(environment.error || areaStats.error || globalStats.error || environment.data?.databaseState && environment.data.databaseState !== "ready");
  const [serviceDiag, setServiceDiag] = useState<SystemDiagnostics | null>(null);

  useEffect(() => {
    if (!isDegraded || isStatus) {
      return;
    }
    const controller = new AbortController();
    let timer: number | undefined;

    async function pollRecovery() {
      const diag = await readSystemDiagnostics(controller.signal);
      if (controller.signal.aborted) return;
      if (diag.api === "available" && diag.database === "available") {
        setServiceDiag(null);
        announceServiceRecovery();
        return;
      }
      setServiceDiag(diag);
      if (diag.api === "unavailable" || diag.databaseState === "unreachable" || diag.databaseState === "initializing") {
        timer = window.setTimeout(() => void pollRecovery(), 5_000);
      }
    }

    void pollRecovery();
    return () => {
      controller.abort();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [isDegraded, isStatus]);

  return (
    <div className="site-shell" data-home={isHome} data-demo={isDemo || undefined} data-env={marked}>
      <StarField quality={quality} />
      <header className="site-header">
        <a className="site-brand" href="#/" aria-label="THE PLAN, Home">
          <span className="brand-orbit" aria-hidden="true"><i /></span>
          THE PLAN
        </a>
        {marked && environment.data && (
          <span className="demo-badge" data-env={marked} role="note"
            title={`${environment.data.label}. Database ${environment.data.database ?? "non disponibile"}; ${environment.data.ai.realProviders ? "provider AI reali disponibili solo con il tuo consenso" : "solo simulatore, nessuna AI reale"}.`}>
            {{ demo: "Ambiente demo · dati fittizi", test: "Ambiente di test · simulatore", live: "Collaudo live · dati di prova" }[marked]}
          </span>
        )}
        {!isStatus && isDegraded && serviceDiag && (serviceDiag.api !== "available" || serviceDiag.database !== "available") && (
          <a
            href="#/stato"
            role="status"
            className="demo-badge"
            title={serviceDiag.message ?? "Servizi dati non disponibili"}
          >
            {serviceDiag.api === "unavailable" ? "API non raggiungibile · Dettagli" : "Database non pronto · Dettagli"}
          </a>
        )}
        <div className="site-tools">
          {/* Strategia resta negli strumenti del Reattore (Moduli) e nelle sue pagine: nessun collegamento dalla Home. */}
          {!isHome && <a className="site-status" href="#/strategy" aria-current={isStrategic ? "page" : undefined}>Strategia</a>}
          {isHome && <GraphicsQuality quality={quality} onChange={applyQuality} />}
          <a className="site-status" href="#/stato" aria-label="Stato dei servizi" aria-current={isStatus ? "page" : undefined}>
            <Icon name="activity" size={17} /><span>Stato dei servizi</span>
          </a>
        </div>
      </header>
      <CommandCenter active={isHome} route={route} selectedId={selectedId} onSelect={setSelectedId}
        areaStats={areaStats.data} globalStats={globalStats.data}
        dataStatus={areaStats.error || globalStats.error ? "error" : areaStats.loading || globalStats.loading ? "loading" : "ready"} />
      {isWorld && <Suspense fallback={<p role="status">Apertura del mondo…</p>}><WorldHost route={route} /></Suspense>}
      {isStrategic && <Suspense fallback={<p role="status">Apertura stanza strategica…</p>}><StrategicRoom key={route} route={route} /></Suspense>}
      {isCalendar ? <main className="mission-page temporal-page"><h1 id="page-title" tabIndex={-1}>Temporal Command</h1><Calendar key={new URLSearchParams(route.split("?")[1]).get("task")??"all"} taskId={new URLSearchParams(route.split("?")[1]).get("task")??undefined} /></main> : sector ? <SectorPage sector={sector} route={route} /> : isStatus ? <SystemStatusPage /> : isMatrix ? <TaskMatrix key={route} route={route} /> : isNewMission ? <MissionArchitectNew key={route}
        areaId={new URLSearchParams(route.split("?")[1] ?? "").get("area")}
        projectId={new URLSearchParams(route.split("?")[1] ?? "").get("project")}
        goalId={new URLSearchParams(route.split("?")[1] ?? "").get("goal")}
        topicId={new URLSearchParams(route.split("?")[1] ?? "").get("topic")}
        parentId={new URLSearchParams(route.split("?")[1] ?? "").get("parent")}
      /> : taskId && <TaskDetail id={taskId} />}
    </div>
  );
}
