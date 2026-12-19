import { MissionsPanel, type PanelReturn } from "./MissionsPanel";

import { lazy, Suspense, type KeyboardEventHandler, type PointerEventHandler, type ReactNode, type RefCallback } from "react";
import {
  Boxes,
  CalendarClock,
  Compass,
  GripHorizontal,
  Hexagon,
  Maximize2,
  MessageSquare,
  Minimize2,
  Minus,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { missionTaskId, type StrategicProjectionId, type ProjectionId, type SystemProjectionId, type WorkspaceLayout } from "./workspaceLayout";
import { originLabel } from "../../missions/navigationContext";
const Modules = lazy(() => import("./Modules"));
const Timeline = lazy(() => import("./Timeline"));
const MissionProjection = lazy(() => import("./MissionProjection").then(m => ({ default: m.MissionProjection })));
import "./projection-content.css";

const StrategicProjection = lazy(() => import("./StrategicProjection").then((module) => ({ default: module.StrategicProjection })));


export const projectionTitles = {
  priorities: "Missioni",
  timeline: "Timeline",
  modules: "Moduli 3D",
  chat: "JARVIS",
  jarvis: "Connessioni",
  horizon: "Life Horizon e Obiettivi",
  indicators: "Indicatori",
  seasons: "Stagioni strategiche",
  reviews: "Revisioni strategiche",
  scenarios: "Scenario Lab",
  "decision-lab": "Decision Lab",
  economic: "Economic Center",
} satisfies Record<SystemProjectionId, string>;

const projectionLabels = {
  priorities: { index: "MISSIONI", section: "Mission Control", status: "Sincronizzato con i 6 Mondi" },
  timeline: { index: "TIMELINE", section: "Orizzonte temporale", status: "Europe/Rome" },
  modules: { index: "MODULI 3D", section: "Mondi", status: "Navigazione" },
  chat: { index: "JARVIS", section: "Conversazione", status: "Superficie permanente" },
  jarvis: { index: "CONNESSIONI", section: "Account JARVIS", status: "Gestione account e modelli" },
  horizon: { index: "HORIZON", section: "Visione e obiettivi" },
  indicators: { index: "INDICATORS", section: "Indicatori" },
  seasons: { index: "SEASONS", section: "Stagioni strategiche" },
  reviews: { index: "REVIEWS", section: "Revisioni" },
  scenarios: { index: "SCENARIOS", section: "Simulazioni isolate" },
  "decision-lab": { index: "DECISION LAB", section: "Dossier decisionali" },
  economic: { index: "ECONOMY", section: "Quadro economico" },
} satisfies Record<SystemProjectionId, { index: string; section: string; status?: string }>;

function ProjectionBadgeIcon({ id }: { id: ProjectionId }) {
  if (missionTaskId(id) !== null) return <Hexagon size={15} strokeWidth={1.6} />;
  switch (id) {
    case "priorities": return <Target size={15} strokeWidth={1.6} />;
    case "timeline": return <CalendarClock size={15} strokeWidth={1.6} />;
    case "jarvis": return <Sparkles size={15} strokeWidth={1.6} />;
    case "chat": return <MessageSquare size={15} strokeWidth={1.6} />;
    case "modules": return <Boxes size={15} strokeWidth={1.6} />;
    default: return <Compass size={15} strokeWidth={1.6} />;
  }
}

export type ProjectionMeta = { title: string; index: string; section: string; status?: string; closeLabel?: string };

/** Titles and labels of a projection; a mission takes them from its window (Sprint 03.4.4). */
export function projectionMeta(layout: WorkspaceLayout, id: ProjectionId): ProjectionMeta {
  const taskId = missionTaskId(id);
  if (taskId === null) return { title: projectionTitles[id as SystemProjectionId], ...projectionLabels[id as SystemProjectionId] };
  const window = layout.missions[taskId];
  const title = window?.title || "Missione";
  const origin = window?.origin;
  const from = !origin ? undefined : origin.kind === "route" ? originLabel(origin.route)
    : missionTaskId(origin.id) !== null ? layout.missions[missionTaskId(origin.id)!]?.title || "Missione" : projectionTitles[origin.id as SystemProjectionId];
  return {
    title,
    index: "ARCHITECT",
    section: "Proiezione missione",
    status: from ? `Aperta da ${from}` : "Proiezione indipendente",
    closeLabel: from ? `Chiudi ${title} e torna a ${from}` : undefined,
  };
}

type FrameProps = {
  id: ProjectionId;
  meta: ProjectionMeta;
  active: boolean;
  maximized: boolean;
  movable: boolean;
  onMoveStart: PointerEventHandler<HTMLButtonElement>;
  onResizeStart: PointerEventHandler<HTMLButtonElement>;
  onMoveKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  onResizeKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  onMinimize: () => void;
  onClose: () => void;
  onToggleMaximize: () => void;
  children: ReactNode;
};

const arrowKeys = "ArrowLeft ArrowRight ArrowUp ArrowDown";

export function ProjectionFrame({
  id,
  meta,
  active,
  maximized,
  movable,
  onMoveStart,
  onResizeStart,
  onMoveKeyDown,
  onResizeKeyDown,
  onMinimize,
  onClose,
  onToggleMaximize,
  children,
}: FrameProps) {
  const { title } = meta;

  return (
    <>
      <div className="cc-projection__edge" aria-hidden="true">
        <div className="cc-projection__specular" />
        <span className="cc-corner cc-corner--tl" />
        <span className="cc-corner cc-corner--tr" />
        <span className="cc-corner cc-corner--bl" />
        <span className="cc-corner cc-corner--br" />
      </div>
      <div className="cc-projection__inner">
        <header className="cc-projection__header">
          {movable ? (
            <button
              type="button"
              className="cc-projection__grip"
              aria-label={`Sposta ${title}`}
              aria-keyshortcuts={arrowKeys}
              title="Trascina o usa i tasti freccia per spostare"
              data-window-control="move"
              onPointerDown={onMoveStart}
              onKeyDown={onMoveKeyDown}
            >
              <GripHorizontal size={14} strokeWidth={1.6} className="cc-projection__grip-dots" aria-hidden="true" />
              <span className="cc-projection__badge-icon" aria-hidden="true">
                <ProjectionBadgeIcon id={id} />
              </span>
              <h2 id={`cc-${id}-title`} tabIndex={-1} className="cc-projection__title">{title}</h2>
              {meta.section && meta.section !== title && (
                <span className="cc-projection__subtitle">{meta.section}</span>
              )}
            </button>
          ) : (
            <div className="cc-projection__grip cc-projection__grip--static">
              <span className="cc-projection__badge-icon" aria-hidden="true">
                <ProjectionBadgeIcon id={id} />
              </span>
              <h2 id={`cc-${id}-title`} tabIndex={-1} className="cc-projection__title">{title}</h2>
              {meta.section && meta.section !== title && (
                <span className="cc-projection__subtitle">{meta.section}</span>
              )}
            </div>
          )}

          <div className="cc-projection__controls" role="group" aria-label={`Controlli ${title}`}>
            <button type="button" aria-label={`Minimizza ${title}`} title="Minimizza" onClick={onMinimize}>
              <Minus size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cc-projection__focus"
              aria-label={maximized ? "Torna alla panoramica" : `Espandi ${title}`}
              title={maximized ? "Esci da Focus" : "Espandi / Focus"}
              onClick={onToggleMaximize}
            >
              {maximized
                ? <Minimize2 size={13} strokeWidth={1.7} aria-hidden="true" />
                : <Maximize2 size={13} strokeWidth={1.7} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="cc-projection__close"
              aria-label={meta.closeLabel ?? `Chiudi ${title}`}
              title={meta.closeLabel ?? "Chiudi"}
              onClick={onClose}
            >
              <X size={14} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="cc-projection__rule" data-active={active} aria-hidden="true" />

        <div className="cc-projection__body">
          {children}
        </div>
      </div>

      {movable && (
        <button
          type="button"
          className="cc-projection__resize"
          aria-label={`Ridimensiona ${title}`}
          aria-keyshortcuts={arrowKeys}
          title="Trascina o usa i tasti freccia per ridimensionare"
          data-window-control="resize"
          onPointerDown={onResizeStart}
          onKeyDown={onResizeKeyDown}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
            <path d="M10.5 4.5 4.5 10.5M10.5 8.5 8.5 10.5" />
          </svg>
        </button>
      )}
    </>
  );
}

/** Dove la sessione JARVIS (una sola) mostra la chat e la gestione delle connessioni. */
export type JarvisSlots = { chat: RefCallback<HTMLDivElement>; connections: RefCallback<HTMLDivElement> };

function JarvisSlot({ slot, slots }: { slot: keyof JarvisSlots; slots: JarvisSlots }) {
  const register = slots[slot];
  return <div className="jv-slot" data-slot={slot} ref={register} />;
}

export type OccurrenceRequest = { key: string; tick: number };

type ProjectionContentProps = {
  jarvisSlots: JarvisSlots;
  id: ProjectionId;
  onOpen: (id: SystemProjectionId) => void;
  /** Opens a mission as a projection; the projection showing the link is its origin. */
  onOpenMission: (taskId: string, occurrenceKey?: string) => void;
  /** Seduta chiesta da chi ha aperto il Dossier, invece di quella predefinita. */
  occurrence?: OccurrenceRequest;
  panelReturn?: PanelReturn | null;
  onDismiss: () => void;
  onMissionTitle: (taskId: string, title: string) => void;
};

export function ProjectionContent({ id, onOpen, jarvisSlots, onOpenMission, occurrence, panelReturn, onMissionTitle, onDismiss }: ProjectionContentProps) {
  const taskId = missionTaskId(id);
  if (taskId !== null) return <Suspense fallback={<p>Apertura dossier…</p>}><MissionProjection taskId={taskId} occurrence={occurrence} onOpenMission={onOpenMission} onTitle={onMissionTitle} onDismiss={onDismiss} /></Suspense>;
  switch (id as SystemProjectionId) {
    case "priorities": return <MissionsPanel onOpenMission={onOpenMission} returnTo={panelReturn} />;
    case "timeline": return <Suspense fallback={<p role="status">Apertura calendario…</p>}><Timeline onOpenMission={onOpenMission} /></Suspense>;
    case "modules": return <Suspense fallback={<p role="status">Apertura mondi…</p>}><Modules /></Suspense>;
    case "jarvis": return <JarvisSlot slot="connections" slots={jarvisSlots} />;
    case "chat": return null;
    default: return <Suspense fallback={<p role="status">Apertura…</p>}><StrategicProjection id={id as StrategicProjectionId} onOpen={onOpen} /></Suspense>;
  }
}
