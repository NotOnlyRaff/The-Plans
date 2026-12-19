import { Boxes, CalendarClock, Hexagon, LayoutGrid, Link2, Orbit, RotateCcw, Sparkles, Target, type LucideIcon } from "lucide-react";
import { projectionTitles } from "./Projections";
import { missionProjectionId, projectionStatus, type ProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";

const overlayPillars: { id: SystemProjectionId; label: string; Icon: LucideIcon }[] = [
  { id: "priorities", label: "Missioni", Icon: Target },
  { id: "timeline", label: "Timeline", Icon: CalendarClock },
  { id: "modules", label: "Moduli 3D", Icon: Boxes },
  { id: "jarvis", label: "Connessioni", Icon: Link2 },
];

/**
 * Direction B · Single unified floating glass dock at the bottom of the Open Reactor.
 * Houses Universo return, permanent JARVIS focus, overlay modules (Missioni, Timeline, Moduli 3D, Connessioni),
 * open mission Dossier pills, Ordina auto-arrange, and Reset.
 */
export function CommandDock({
  layout,
  compact,
  chatInFront,
  onClose,
  onActivateChat,
  onOpen,
  onArrange,
  onReset,
}: {
  layout: WorkspaceLayout;
  compact: boolean;
  chatInFront: boolean;
  onClose: () => void;
  onActivateChat: () => void;
  onOpen: (id: ProjectionId) => void;
  onArrange: () => void;
  onReset: () => void;
}) {
  const missions = Object.entries(layout.missions);
  const openCount = layout.order.filter((id) => projectionStatus(layout, id) === "open").length;

  return (
    <nav className="cc-dock" aria-label="Plancia operativa del Reattore">
      <div className="cc-dock__bar">
        <button
          className="cc-dock__item cc-dock__item--universe"
          type="button"
          onClick={onClose}
          aria-label="Torna all'Universo"
          title="Torna all'Universo (ESC)"
        >
          <span className="cc-dock__icon" aria-hidden="true">
            <Orbit size={17} strokeWidth={1.6} />
          </span>
          <span className="cc-dock__label">Universo</span>
        </button>

        <span className="cc-dock__sep" aria-hidden="true" />

        <div className="cc-dock__group" role="group" aria-label="Moduli del Reattore">
          <button
            className="cc-dock__item cc-dock__item--jarvis"
            type="button"
            data-dock-module="chat"
            data-status="open"
            onClick={onActivateChat}
            aria-label={chatInFront ? "Conversazione JARVIS in primo piano" : "Torna alla conversazione con JARVIS"}
            aria-current={chatInFront ? "true" : undefined}
            title="JARVIS · Conversazione permanente"
          >
            <span className="cc-dock__icon" aria-hidden="true">
              <Sparkles size={17} strokeWidth={1.6} />
            </span>
            <span className="cc-dock__label">JARVIS</span>
            <span className="cc-dock__dot" aria-hidden="true" />
          </button>

          {overlayPillars.map(({ id, label, Icon }) => {
            const { status } = layout.windows[id];
            const title = projectionTitles[id];
            const isCurrent = !chatInFront && layout.active === id;
            const action = status === "open" ? "Porta in primo piano" : status === "minimized" ? "Ripristina" : "Apri";
            const stateDesc = status === "open" ? "Aperta" : status === "minimized" ? "Minimizzata" : "Chiusa";
            return (
              <button
                key={id}
                className="cc-dock__item"
                type="button"
                data-dock-module={id}
                data-status={status}
                onClick={() => onOpen(id)}
                aria-label={`${action} ${label}${title !== label ? ` · ${title}` : ""}`}
                aria-current={isCurrent ? "true" : undefined}
                title={`${title} · ${stateDesc}`}
              >
                <span className="cc-dock__icon" aria-hidden="true">
                  <Icon size={17} strokeWidth={1.6} />
                </span>
                <span className="cc-dock__label">{label}</span>
                <span className="cc-dock__dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>

        {missions.length > 0 && (
          <>
            <span className="cc-dock__sep cc-dock__sep--missions" aria-hidden="true" />
            <div className="cc-dock__missions" role="group" aria-label="Missioni proiettate">
              {missions.map(([taskId, win]) => {
                const id = missionProjectionId(taskId);
                const title = win.title || "Missione";
                const minimized = win.status === "minimized";
                return (
                  <button
                    key={taskId}
                    type="button"
                    className="cc-dock__mission-pill"
                    data-dock-module={id}
                    data-status={win.status}
                    aria-current={!chatInFront && layout.active === id ? "true" : undefined}
                    aria-label={`${minimized ? "Ripristina" : "Porta in primo piano"} ${title}`}
                    title={`${title} · ${minimized ? "Minimizzata" : "Aperta"}`}
                    onClick={() => onOpen(id)}
                  >
                    <Hexagon size={12} strokeWidth={1.7} aria-hidden="true" />
                    <span>{title}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <span className="cc-dock__sep cc-dock__sep--tools" aria-hidden="true" />

        <div className="cc-dock__tools" role="group" aria-label="Disposizione plancia">
          {!compact && (
            <button
              className="cc-dock__item cc-dock__item--tool"
              type="button"
              disabled={openCount === 0}
              onClick={onArrange}
              aria-label="Ordina automaticamente le tab aperte"
              title="Ordina tab aperte"
            >
              <span className="cc-dock__icon" aria-hidden="true">
                <LayoutGrid size={16} strokeWidth={1.6} />
              </span>
              <span className="cc-dock__label">Ordina</span>
            </button>
          )}
          <button
            className="cc-dock__item cc-dock__item--tool"
            type="button"
            onClick={onReset}
            aria-label="Reset Workspace"
            title="Ripristina plancia iniziale"
          >
            <span className="cc-dock__icon" aria-hidden="true">
              <RotateCcw size={16} strokeWidth={1.6} />
            </span>
            <span className="cc-dock__label">Reset</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
