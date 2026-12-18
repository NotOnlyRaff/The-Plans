import { Component, createElement, lazy, Suspense, useMemo, type ComponentType, type ReactNode } from "react";
import { sectorHref, sectors } from "../cosmic/sectors";
import { parseWorldRoute, worlds, type WorldProps } from "./registry";
import { WorldMissionsView } from "./shell/WorldMissionsView";
import { WorldShell } from "./shell/WorldShell";

/** One lazy component per registered world, created once at module level (never during render). */
const views = new Map<string, ComponentType<WorldProps>>(worlds.map((world) => [world.id, lazy(world.load)]));

class WorldBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }) { return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null; }
  render() {
    return this.state.failed
      ? <div className="world-shell__state" role="alert"><p>Questa sezione non si è caricata.</p><button type="button" onClick={() => location.reload()}>Ricarica</button></div>
      : this.props.children;
  }
}

/** Sprint 07 / 07.11 · renders `#/mondo/<id>/…`: shared shell, unified Missioni view, lazy world module, error boundary. */
export function WorldHost({ route }: { route: string }) {
  const parsed = useMemo(() => parseWorldRoute(route), [route]);
  if (!parsed?.world) {
    return <main className="world-shell"><h1 id="page-title" tabIndex={-1}>Mondo non trovato</h1><p><a href="#/">Torna al Living Universe</a></p></main>;
  }
  const { world, path, query } = parsed;
  const sector = sectors.find((entry) => entry.id === world.areaId);
  const top = path.split("/")[0] ?? "";
  return (
    <WorldShell world={world} path={path} areaHref={sector ? sectorHref(sector) : undefined}>
      <WorldBoundary resetKey={route}>
        {top === "missioni" ? (
          <WorldMissionsView
            key={`${world.id}:${query.get("titolo") ?? ""}:${query.get("progetto") ?? ""}`}
            world={world}
            sector={sector}
            activeTask={query.get("task")}
            initialTitle={query.get("titolo") ?? ""}
            initialProjectId={query.get("progetto")}
            initialParentId={query.get("parent")}
          />
        ) : (
          <Suspense fallback={<div className="world-shell__state" role="status">Apertura di {world.title}…</div>}>
            {createElement(views.get(world.id)!, { path, query, route })}
          </Suspense>
        )}
      </WorldBoundary>
    </WorldShell>
  );
}
