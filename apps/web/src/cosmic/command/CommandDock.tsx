import { projectionTitles } from "./Projections";
import { missionProjectionId, strategicProjectionIds, type ProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";

const modules: { id: SystemProjectionId; label: string; symbol: string }[] = [
  { id: "priorities", label: "Priorità", symbol: "◇" },
  { id: "modules", label: "Moduli", symbol: "▦" },
  { id: "jarvis", label: "Jarvis", symbol: "›_" },
  { id: "timeline", label: "Timeline", symbol: "◷" },
];

export function CommandDock({ layout, onClose, onOpen, onReset, onCommand }: {
  layout: WorkspaceLayout;
  onClose: () => void;
  onOpen: (id: ProjectionId) => void;
  onReset: () => void;
  onCommand: () => void;
}) {
  const missions = Object.entries(layout.missions);
  return (<>
    <nav className="cc-dock" aria-label="Comandi del centro operativo">
      <div className="cc-dock__arc" aria-hidden="true" />
      <button className="cc-dock__item" type="button" onClick={onClose}>
        <span className="cc-dock__symbol" aria-hidden="true">⌂</span>
        <span className="cc-dock__label">Home</span>
      </button>
      {modules.map(({ id, label, symbol }) => {
        const { status } = layout.windows[id];
        const title = projectionTitles[id];
        const action = status === "open" ? "Porta in primo piano" : status === "minimized" ? "Ripristina" : "Apri";
        const description = status === "open" ? "Aperta" : status === "minimized" ? "Minimizzata" : "Chiusa";
        return (
          <button
            key={id}
            className="cc-dock__item"
            type="button"
            data-dock-module={id}
            data-status={status}
            onClick={() => onOpen(id)}
            aria-label={`${action} ${title}`}
            aria-current={layout.active === id ? "true" : undefined}
            title={`${title} · ${description}`}
          >
            <span className="cc-dock__symbol" aria-hidden="true">{symbol}</span>
            <span className="cc-dock__label">{label}</span>
          </button>
        );
      })}
      <button className="cc-dock__item" type="button" onClick={onReset} aria-label="Reset Workspace" title="Reset Workspace">
        <span className="cc-dock__symbol" aria-hidden="true">↺</span>
        <span className="cc-dock__label">Reset</span>
      </button>
      <button className="cc-dock__command" type="button" onClick={onCommand}>Comando locale ↗</button>
    </nav>
    {/* Sprint 06.4 · the strategic surfaces are reachable from the dock, each one a projection. */}
    <nav className="cc-strategy-dock" aria-label="Strategia">
      <p className="cc-strategy-dock__title" aria-hidden="true">STRATEGIA</p>
      {strategicProjectionIds.map((id) => {
        const { status } = layout.windows[id];
        return <button key={id} type="button" data-dock-module={id} data-status={status} aria-current={layout.active === id ? "true" : undefined}
          aria-label={`${status === "open" ? "Porta in primo piano" : status === "minimized" ? "Ripristina" : "Apri"} ${projectionTitles[id]}`} onClick={() => onOpen(id)}>{projectionTitles[id]}</button>;
      })}
    </nav>
    {/* Sprint 03.4.4 · missions open as projections: bring to the front, or restore when minimized. */}
    {missions.length > 0 && <nav className="cc-mission-dock" aria-label="Missioni proiettate">
      <p className="cc-mission-dock__title" aria-hidden="true">MISSIONI · {missions.length}</p>
      <ul>{missions.map(([taskId, window]) => {
        const id = missionProjectionId(taskId);
        const title = window.title || "Missione";
        const minimized = window.status === "minimized";
        return <li key={taskId}><button type="button" className="cc-mission-dock__item" data-dock-module={id} data-status={window.status}
          aria-current={layout.active === id ? "true" : undefined} aria-label={`${minimized ? "Ripristina" : "Porta in primo piano"} ${title}`}
          title={`${title} · ${minimized ? "Minimizzata" : "Aperta"}`} onClick={() => onOpen(id)}>
          <span className="cc-mission-dock__symbol" aria-hidden="true">◈</span><span className="cc-mission-dock__label">{title}</span>
        </button></li>;
      })}</ul>
    </nav>}
  </>);
}
