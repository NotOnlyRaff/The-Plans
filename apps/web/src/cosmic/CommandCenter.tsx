import { leaveEditor } from "../missions/draftGuard";
import { useState } from "react";
import { projectionRouteTask } from "../missions/navigationContext";
import { HolographicCenter } from "./command/HolographicCenter";
import { OrbitalNavigation } from "./OrbitalNavigation";
import { Reactor } from "./Reactor";
import type { AreaTaskStats, GlobalTaskStats } from "@the-plan/contracts";

export function CommandCenter({ active, route, selectedId, onSelect, areaStats, globalStats, dataStatus }: {
  active: boolean;
  /** Sprint 03.4.4 · a `#/?proiezione=<id>` route opens the holographic workspace with that mission. */
  route: string;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  areaStats?: Record<string, AreaTaskStats>;
  globalStats?: GlobalTaskStats;
  dataStatus: "loading" | "error" | "ready";
}) {
  const [expanded, setExpanded] = useState(() => projectionRouteTask(route) !== null);
  function setOpen(open: boolean) {
    if (open || !expanded) setExpanded(open);
    else void leaveEditor(() => setExpanded(false), document.getElementById("holographic-workspace") ?? document);
  }
  return (
    <main className="command-center" data-command-open={expanded} hidden={!active}>
      <h1 className="sr-only" id={active ? "page-title" : undefined} tabIndex={-1}>Cosmic Command Center</h1>
      <Reactor active={active} expanded={expanded} onToggle={setOpen} stats={globalStats} dataStatus={dataStatus} />
      {active && !expanded && <OrbitalNavigation selectedId={selectedId} onSelect={onSelect} statistics={areaStats} dataStatus={dataStatus} />}
      {active && <HolographicCenter open={expanded} route={route} globalStats={globalStats} areaStats={areaStats} onOpen={() => setExpanded(true)} onClose={() => setOpen(false)} />}
    </main>
  );
}
