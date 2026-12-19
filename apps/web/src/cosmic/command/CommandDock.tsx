import { useCallback, useRef, useState } from "react";
import { CalendarClock, Hexagon, LayoutGrid, Link2, MoreHorizontal, Orbit, Sparkles, Target, type LucideIcon } from "lucide-react";
import type { JarvisTool } from "../../jarvis/jarvisTools";
import { DockMenu, type DockMenuItem } from "./DockTools";
import "./dock.css";
import { projectionTitles } from "./Projections";
import { missionProjectionId, projectionStatus, type ProjectionId, type StrategicProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";

const leftPillars: { id: SystemProjectionId; label: string; Icon: LucideIcon }[] = [
  { id: "priorities", label: "Missioni", Icon: Target },
  { id: "timeline", label: "Timeline", Icon: CalendarClock },
];

export type JarvisDockState = "ready" | "busy" | "attention";

type MenuId = "tools" | "dossiers" | "more";

/**
 * Sprint 09.4 · Dock del Reattore con JARVIS al centro geometrico della barra: tre colonne (`1fr auto 1fr`) così la colonna
 * centrale non si sposta quando si aprono Dossier. A sinistra Universo, Missioni e Timeline; a destra Strumenti, Connessioni
 * e i Dossier aperti. Sul telefono cinque posti: Universo · Missioni · JARVIS · Timeline · Altro.
 * Moduli 3D è ritirato: Strategia, Task Matrix e Calendario sono nel menu Strumenti.
 */
export function CommandDock({
  layout,
  compact,
  chatInFront,
  jarvisState = "ready",
  onClose,
  onActivateChat,
  onOpen,
  onTool,
  onArrange,
  onReset,
}: {
  layout: WorkspaceLayout;
  compact: boolean;
  chatInFront: boolean;
  jarvisState?: JarvisDockState;
  onClose: () => void;
  onActivateChat: () => void;
  onOpen: (id: ProjectionId) => void;
  onTool: (tool: JarvisTool) => void;
  onArrange: () => void;
  onReset: () => void;
}) {
  const [menu, setMenu] = useState<MenuId | null>(null);
  const buttons = useRef<Partial<Record<MenuId, HTMLButtonElement | null>>>({});
  const missions = Object.entries(layout.missions);
  const openCount = layout.order.filter((id) => projectionStatus(layout, id) === "open").length;

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setMenu((current) => {
      if (restoreFocus && current) buttons.current[current]?.focus();
      return null;
    });
  }, []);
  const toggle = (id: MenuId) => setMenu((current) => current === id ? null : id);
  const navigate = (href: string) => { location.hash = href; };

  function pillar(id: SystemProjectionId, label: string, Icon: LucideIcon) {
    const { status } = layout.windows[id];
    const title = projectionTitles[id];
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
        aria-current={!chatInFront && layout.active === id ? "true" : undefined}
        title={`${title} · ${stateDesc}`}
      >
        <span className="cc-dock__icon" aria-hidden="true"><Icon size={17} strokeWidth={1.6} /></span>
        <span className="cc-dock__label">{label}</span>
        <span className="cc-dock__dot" aria-hidden="true" />
      </button>
    );
  }

  const menuButton = (id: MenuId, label: string, Icon: LucideIcon, extra?: string) => (
    <button
      ref={(element) => { buttons.current[id] = element; }}
      className="cc-dock__item"
      type="button"
      data-dock-module={id === "tools" ? "tools" : id === "more" ? "more" : "dossiers"}
      aria-expanded={menu === id}
      aria-controls={`cc-dock-menu-${id}`}
      onClick={() => toggle(id)}
    >
      <span className="cc-dock__icon" aria-hidden="true"><Icon size={17} strokeWidth={1.6} /></span>
      <span className="cc-dock__label">{label}{extra}</span>
    </button>
  );

  const jarvisLabel = jarvisState === "attention" ? "JARVIS · azione richiesta" : jarvisState === "busy" ? "JARVIS · risposta in corso" : "JARVIS";
  const jarvis = (
    <button
      className="cc-dock__item cc-dock__item--jarvis"
      type="button"
      data-dock-module="chat"
      data-status="open"
      data-jarvis={jarvisState}
      onClick={onActivateChat}
      aria-label={chatInFront ? `${jarvisLabel}: scrivi nella conversazione` : `${jarvisLabel}: torna alla conversazione`}
      aria-current={chatInFront ? "true" : undefined}
      aria-keyshortcuts="/"
      title={chatInFront ? "Scrivi a JARVIS ( / )" : "Torna alla conversazione con JARVIS ( / )"}
    >
      <span className="cc-dock__ring" aria-hidden="true"><Sparkles size={19} strokeWidth={1.6} /></span>
      <span className="cc-dock__label">JARVIS</span>
    </button>
  );

  const missionItems: DockMenuItem[] = missions.map(([taskId, win]) => ({
    key: taskId,
    label: win.title || "Missione",
    detail: win.status === "minimized" ? "Minimizzata" : undefined,
    current: !chatInFront && layout.active === missionProjectionId(taskId),
    onSelect: () => onOpen(missionProjectionId(taskId)),
  }));
  const strategy = (id: StrategicProjectionId) => onOpen(id);
  const plancia: DockMenuItem[] = [
    ...(!compact ? [{ key: "arrange", label: "Ordina le finestre aperte", disabled: openCount === 0, onSelect: onArrange }] : []),
    { key: "reset", label: "Ripristina la plancia", onSelect: onReset },
  ];

  if (compact) {
    return (
      <nav className="cc-dock" aria-label="Plancia operativa del Reattore" data-layout="compact">
        <div className="cc-dock__bar">
          <button className="cc-dock__item cc-dock__item--universe" type="button" onClick={onClose} aria-label="Torna all'Universo">
            <span className="cc-dock__icon" aria-hidden="true"><Orbit size={17} strokeWidth={1.6} /></span>
            <span className="cc-dock__label">Universo</span>
          </button>
          {pillar("priorities", "Missioni", Target)}
          {jarvis}
          {pillar("timeline", "Timeline", CalendarClock)}
          {menuButton("more", "Altro", MoreHorizontal)}
        </div>
        {menu === "more" && <DockMenu
          id="cc-dock-menu-more"
          label="Altro: Connessioni, Strumenti e plancia"
          leading={[{ title: "JARVIS", items: [{ key: "connections", label: "Connessioni", detail: "Account e modelli", current: !chatInFront && layout.active === "jarvis", onSelect: () => onOpen("jarvis") }] }]}
          onStrategy={strategy} onTool={onTool} onNavigate={navigate} plancia={plancia} onClose={closeMenu}
        />}
      </nav>
    );
  }

  return (
    <nav className="cc-dock" aria-label="Plancia operativa del Reattore" data-layout="wide">
      <div className="cc-dock__bar">
        <div className="cc-dock__side cc-dock__side--start">
          <button className="cc-dock__item cc-dock__item--universe" type="button" onClick={onClose} aria-label="Torna all'Universo" title="Torna all'Universo (ESC)">
            <span className="cc-dock__icon" aria-hidden="true"><Orbit size={17} strokeWidth={1.6} /></span>
            <span className="cc-dock__label">Universo</span>
          </button>
          <span className="cc-dock__sep" aria-hidden="true" />
          {leftPillars.map(({ id, label, Icon }) => pillar(id, label, Icon))}
        </div>
        <div className="cc-dock__center">{jarvis}</div>
        <div className="cc-dock__side cc-dock__side--end">
          {menuButton("tools", "Strumenti", LayoutGrid)}
          {pillar("jarvis", "Connessioni", Link2)}
          {missions.length === 1 && missions.map(([taskId, win]) => {
            const id = missionProjectionId(taskId);
            const title = win.title || "Missione";
            const minimized = win.status === "minimized";
            return (
              <button key={taskId} type="button" className="cc-dock__mission-pill" data-dock-module={id} data-status={win.status}
                aria-current={!chatInFront && layout.active === id ? "true" : undefined}
                aria-label={`${minimized ? "Ripristina" : "Porta in primo piano"} ${title}`}
                title={`${title} · ${minimized ? "Minimizzata" : "Aperta"}`} onClick={() => onOpen(id)}>
                <Hexagon size={12} strokeWidth={1.7} aria-hidden="true" />
                <span>{title}</span>
              </button>
            );
          })}
          {missions.length > 1 && menuButton("dossiers", "Dossier", Hexagon, ` · ${missions.length}`)}
        </div>
      </div>
      {menu === "tools" && <DockMenu id="cc-dock-menu-tools" label="Strumenti del Reattore" onStrategy={strategy} onTool={onTool} onNavigate={navigate} plancia={plancia} onClose={closeMenu} />}
      {menu === "dossiers" && <DockMenu
        id="cc-dock-menu-dossiers"
        label="Dossier aperti"
        leading={[{ title: "Dossier aperti", items: missionItems }]}
        only
        onStrategy={strategy} onTool={onTool} onNavigate={navigate} plancia={[]} onClose={closeMenu}
      />}
    </nav>
  );
}
