import { leaveEditor } from "../missions/draftGuard";
import { useState } from "react";
import { projectionRouteTask } from "../missions/navigationContext";
import { HolographicCenter } from "./command/HolographicCenter";
import { OrbitalNavigation } from "./OrbitalNavigation";
import { Reactor } from "./Reactor";
import type { FocusOverview } from "@the-plan/contracts";

export type FocusLoad = { data?: FocusOverview; error?: string; loading: boolean };

export function CommandCenter({ active, route, selectedId, onSelect, today, focus }: {
  active: boolean;
  /** Sprint 03.4.4 · a `#/?proiezione=<id>` route opens the holographic workspace with that mission. */
  route: string;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  today: string;
  focus: FocusLoad;
}) {
  const [expanded, setExpanded] = useState(() => projectionRouteTask(route) !== null);
  function setOpen(open: boolean) {
    if (open || !expanded) setExpanded(open);
    else void leaveEditor(() => setExpanded(false), document.getElementById("holographic-workspace") ?? document);
  }
  return (
    <main className="command-center" data-command-open={expanded} hidden={!active}>
      <h1 className="sr-only" id={active ? "page-title" : undefined} tabIndex={-1}>Cosmic Command Center</h1>
      <Reactor active={active} expanded={expanded} onToggle={setOpen} today={today} focus={focus} />
      {active && !expanded && <OrbitalNavigation selectedId={selectedId} onSelect={onSelect} focus={focus} />}
      {active && <HolographicCenter open={expanded} route={route} counts={focus.data?.counts} onOpen={() => setExpanded(true)} onClose={() => setOpen(false)} />}
    </main>
  );
}
