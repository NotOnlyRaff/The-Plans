import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent } from "react";
import { placeSatelliteExpansion } from "./satelliteGeometry";
import { sectorHref, sectors } from "./sectors";
import { worldForArea, worldHref } from "../worlds/registry";
import type { Sector, SectorTaskStats } from "./sectors";
import type { TaskSummary } from "@the-plan/contracts";
import { useMissionData } from "../missions/missionClient";

type Mode = "mouse" | "keyboard" | "touch";
type Expansion = { id: string; mode: Mode; placement: ReturnType<typeof placeSatelliteExpansion> };

function measure(node: Element, scene: HTMLElement) {
  const box = scene.getBoundingClientRect();
  const reactor = scene.parentElement?.querySelector(".reactor-rings")?.getBoundingClientRect();
  if (!reactor || !box.width || !box.height) return;

  const center = (bounds: DOMRect) => ({
    x: bounds.left - box.left + bounds.width / 2,
    y: bounds.top - box.top + bounds.height / 2,
  });

  return placeSatelliteExpansion({
    anchor: center(node.getBoundingClientRect()),
    stage: box,
    reactor: { ...center(reactor), radius: reactor.width / 2 },
    neighbors: Array.from(scene.querySelectorAll(".satellite"))
      .filter((other) => other !== node)
      .map((other) => center(other.getBoundingClientRect())),
    desiredDiameter: Number(getComputedStyle(scene).getPropertyValue("--expanded-diameter")) || 172,
  });
}

export function OrbitalNavigation({ selectedId, onSelect, statistics, dataStatus }: {
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  statistics?: Readonly<Record<string, SectorTaskStats | undefined>>;
  dataStatus: "loading" | "error" | "ready";
}) {
  const [expansion, setExpansion] = useState<Expansion>();
  const nav = useRef<HTMLElement>(null);
  const dismissed = useRef<string | undefined>(undefined);
  const closing = useRef<number | undefined>(undefined);
  const activeId = expansion?.id;

  useEffect(() => () => window.clearTimeout(closing.current), []);

  useEffect(() => {
    const scene = nav.current;
    const node = scene?.querySelector(`[data-sector="${activeId}"]`);
    if (!activeId || !scene || !node) return;

    const resize = new ResizeObserver(() => {
      const placement = measure(node, scene);
      if (placement) setExpansion((current) => current?.id === activeId ? { ...current, placement } : current);
    });

    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        dismissed.current = activeId;
        window.clearTimeout(closing.current);
        setExpansion(undefined);
      }
    }

    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !node?.contains(event.target)) setExpansion(undefined);
    }

    resize.observe(scene);
    window.addEventListener("keydown", escape);
    window.addEventListener("pointerdown", outside);
    return () => {
      resize.disconnect();
      window.removeEventListener("keydown", escape);
      window.removeEventListener("pointerdown", outside);
    };
  }, [activeId]);

  function open(id: string, mode: Mode, link: HTMLAnchorElement) {
    window.clearTimeout(closing.current);
    const node = link.closest(".satellite");
    if (dismissed.current === id && mode !== "touch") return;
    if (!node || !nav.current) return;
    const placement = measure(node, nav.current);
    if (placement) {
      setExpansion((current) => current?.id === id && current.mode !== "mouse" && mode === "mouse"
        ? current : { id, mode, placement });
    }
  }

  function leave(id: string, mode: Mode) {
    if (dismissed.current === id) dismissed.current = undefined;
    function close() {
      setExpansion((current) => current?.id === id && current.mode === mode ? undefined : current);
    }
    if (mode === "mouse") {
      window.clearTimeout(closing.current);
      closing.current = window.setTimeout(close, 65);
    } else close();
  }

  return (
    <nav className="orbital-navigation" aria-label="Settori" ref={nav}>
      {sectors.map((sector, index) => (
        <Satellite
          key={sector.id}
          sector={sector}
          index={index}
          expanded={activeId === sector.id}
          placement={activeId === sector.id ? expansion?.placement : undefined}
          selected={selectedId === sector.id}
          stats={statistics?.[sector.id]}
          dataStatus={dataStatus}
          onOpen={(mode, link) => open(sector.id, mode, link)}
          onLeave={(mode) => leave(sector.id, mode)}
          onSelect={() => onSelect(sector.id)}
        />
      ))}
    </nav>
  );
}

function Satellite({ sector, index, expanded, placement, selected, stats, dataStatus, onOpen, onLeave, onSelect }: {
  sector: Sector;
  index: number;
  expanded: boolean;
  placement: Expansion["placement"] | undefined;
  selected: boolean;
  stats: SectorTaskStats | undefined;
  dataStatus: "loading" | "error" | "ready";
  onOpen: (mode: Mode, link: HTMLAnchorElement) => void;
  onLeave: (mode: Mode) => void;
  onSelect: () => void;
}) {
  const pointer = useRef({ type: "", confirms: false });
  const preview = useMissionData<TaskSummary[]>(expanded ? `/areas/${sector.id}/preview` : null);
  const [x, y] = sector.orbit.wide;
  const [compactX, compactY] = sector.orbit.compact;
  const style = {
    "--sector-accent": sector.accent,
    "--orbit-x": `${x}%`,
    "--orbit-y": `${y}%`,
    "--compact-orbit-x": `${compactX}%`,
    "--compact-orbit-y": `${compactY}%`,
    "--node-delay": `${-4.1 * index}s`,
    "--node-period": `${12.4 + (index * 2.7) % 8}s`,
    "--sphere-diameter": placement ? `${placement.diameter}px` : undefined,
    "--sphere-x": placement ? `${placement.offsetX}px` : undefined,
    "--sphere-y": placement ? `${placement.offsetY}px` : undefined,
  } as CSSProperties;
  const statsId = `satellite-stats-${sector.id}`;

  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

    const { type, confirms } = pointer.current;
    const touch = event.detail > 0 && (type === "touch" || type === "pen");
    pointer.current = { type: "", confirms: false };
    if (touch && (!expanded || !confirms)) {
      event.preventDefault();
      onOpen("touch", event.currentTarget);
      return;
    }
    onSelect();
  }

  return (
    <div className="satellite" data-sector={sector.id} data-selected={selected} data-expanded={expanded} style={style}>
      <a
        className="satellite__link"
        // Sprint 07 · a sphere with a specialised world opens it; the area page stays one link away inside the world.
        href={worldForArea(sector.id) ? worldHref(worldForArea(sector.id)!.id) : sectorHref(sector)}
        aria-label={`Apri ${worldForArea(sector.id)?.title ?? sector.title}`}
        aria-expanded={expanded}
        aria-describedby={expanded ? statsId : undefined}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") onOpen("mouse", event.currentTarget);
        }}
        onPointerLeave={() => onLeave("mouse")}
        onPointerDown={(event) => {
          const action = event.currentTarget.querySelector(".satellite__action");
          const bounds = action?.getBoundingClientRect();
          // Touch clicks may be retargeted to the enclosing link.
          const confirms = !!bounds && expanded
            && event.clientX >= bounds.left - 10 && event.clientX <= bounds.right + 10
            && event.clientY >= bounds.top - 14 && event.clientY <= bounds.bottom + 8;
          pointer.current = { type: event.pointerType, confirms };
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) onOpen("keyboard", event.currentTarget);
        }}
        onBlur={() => onLeave("keyboard")}
        onClick={activate}
      >
        <span className="satellite__core">
          <span className="satellite__surface" aria-hidden="true" />
          <span className="satellite__content" aria-hidden={!expanded}>
            <span className="satellite__title">{sector.title}</span>
            <span className="satellite__stats" id={statsId}>
              {dataStatus === "error" ? "Dati non disponibili" : dataStatus === "loading" ? "Caricamento…" : stats
                ? <><span><b>{stats.pendingTasks}</b> Da fare</span>
                    <span><b>{stats.completedTasks}</b> Completati</span>
                    {stats.highPriorityTasks !== undefined && <span><b>{stats.highPriorityTasks}</b> Priorità alta</span>}</>
                : "Dati non disponibili"}
            </span>
            <span className="satellite__preview">
              {preview.loading ? "Caricamento attività…" : preview.error ? "Anteprima non disponibile" :
                preview.data?.length ? preview.data.map((task) => <span key={task.id}>{task.title}</span>) : "Nessuna attività"}
            </span>
            <span className="satellite__action">Apri area <span aria-hidden="true">↗</span></span>
          </span>
        </span>
      </a>
    </div>
  );
}
