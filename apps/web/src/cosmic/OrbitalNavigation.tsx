import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent } from "react";
import type { FocusOverview } from "@the-plan/contracts";
import { placeSatelliteExpansion } from "./satelliteGeometry";
import { sectorHref, sectors } from "./sectors";
import { worldForArea, worldHref } from "../worlds/registry";
import type { Sector } from "./sectors";
import type { FocusLoad } from "./CommandCenter";
import { useCompactHome } from "./useCompactHome";
import { focusSentence, focusStep, mainMissions, reasonLabel, savingsLabel } from "../missions/focusLabels";

const entryHref = (sector: Sector) => {
  const world = worldForArea(sector.id);
  return world ? worldHref(world.id) : sectorHref(sector);
};
const entryTitle = (sector: Sector) => worldForArea(sector.id)?.title ?? sector.title;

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

export function OrbitalNavigation({ selectedId, onSelect, focus }: {
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  focus: FocusLoad;
}) {
  const compact = useCompactHome();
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
      if (!(event.target instanceof Element) || node?.contains(event.target) || event.target.closest(".focus-card--world")) return;
      setExpansion(undefined);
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

  const activeSector = sectors.find((sector) => sector.id === activeId);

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
          compact={compact}
          focus={focus}
          onOpen={(mode, link) => open(sector.id, mode, link)}
          onLeave={(mode) => leave(sector.id, mode)}
          onSelect={() => onSelect(sector.id)}
        />
      ))}
      {compact && activeSector && <WorldCard sector={activeSector} focus={focus} onSelect={() => onSelect(activeSector.id)} />}
    </nav>
  );
}

type WorldFocus = FocusOverview["worlds"][string];

/** Una riga sola quando manca il dato: attesa, errore e vuoto reale non si confondono. */
function worldNote(focus: FocusLoad, world: WorldFocus | undefined) {
  if (!world) return focus.error ? "Dati non disponibili" : "Caricamento…";
  return world.counts.main ? mainMissions(world.counts.main) : "Nessuna missione attiva";
}

/** Telefono: la sfera resta un pianeta e l'anteprima si legge nella scheda in basso. */
function WorldCard({ sector, focus, onSelect }: { sector: Sector; focus: FocusLoad; onSelect: () => void }) {
  const world = focus.data?.worlds[sector.id];
  return (
    <aside className="focus-card focus-card--world" aria-label={entryTitle(sector)} style={{ "--sector-accent": sector.accent } as CSSProperties}>
      <span className="focus-card__head"><span className="focus-card__world">{entryTitle(sector)}</span>
        <span className="focus-card__note" role="status">{worldNote(focus, world)}</span></span>
      {world?.top && <><b className="focus-card__title">{world.top.title}</b><span>{focusSentence(world.top, focus.data?.today)}</span></>}
      <a className="focus-card__go" href={entryHref(sector)} onClick={onSelect}>Entra nel mondo</a>
    </aside>
  );
}

function Satellite({ sector, index, expanded, placement, selected, compact, focus, onOpen, onLeave, onSelect }: {
  sector: Sector;
  index: number;
  expanded: boolean;
  placement: Expansion["placement"] | undefined;
  selected: boolean;
  compact: boolean;
  focus: FocusLoad;
  onOpen: (mode: Mode, link: HTMLAnchorElement) => void;
  onLeave: (mode: Mode) => void;
  onSelect: () => void;
}) {
  const pointer = useRef({ type: "", confirms: false });
  const world = focus.data?.worlds[sector.id];
  const top = world?.top;
  const step = top && focusStep(top);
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
    "--sphere-diameter": placement && !compact ? `${placement.diameter}px` : undefined,
    "--sphere-x": placement && !compact ? `${placement.offsetX}px` : undefined,
    "--sphere-y": placement && !compact ? `${placement.offsetY}px` : undefined,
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
    <div className="satellite" data-sector={sector.id} data-selected={selected} data-expanded={expanded && !compact} data-chosen={expanded && compact} data-tight={Boolean(placement && placement.diameter < 200)} style={style}>
      <a
        className="satellite__link"
        // Sprint 07 · a sphere with a specialised world opens it; the area page stays one link away inside the world.
        href={entryHref(sector)}
        aria-label={`Apri ${entryTitle(sector)}`}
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
            <span className="satellite__title">{entryTitle(sector)}</span>
            <span className="satellite__preview" id={statsId}>
              <span className="satellite__count">{worldNote(focus, world)}</span>
              {top && <>
                <span className="satellite__mission">{top.title}</span>
                <span className="satellite__why">{savingsLabel(top) && `${savingsLabel(top)} · `}{reasonLabel(top.lead.reason, focus.data?.today)}{step && <span className="satellite__step">{top.lead.isStep ? ": " : " · "}{step.title}</span>}</span>
              </>}
            </span>
            <span className="satellite__action">Entra nel mondo</span>
          </span>
        </span>
      </a>
    </div>
  );
}
