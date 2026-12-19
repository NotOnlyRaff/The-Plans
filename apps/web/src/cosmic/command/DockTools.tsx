import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { jarvisToolLabels, jarvisToolOrder, type JarvisTool } from "../../jarvis/jarvisTools";
import { strategicProjectionIds, type StrategicProjectionId } from "./workspaceLayout";

/** Nomi brevi delle sette viste di Strategia nel menu; il titolo della finestra resta quello di `projectionTitles`. */
const strategyLabels: Record<StrategicProjectionId, string> = {
  horizon: "Orizzonte e obiettivi",
  indicators: "Indicatori",
  seasons: "Stagioni",
  reviews: "Revisioni",
  scenarios: "Scenario Lab",
  "decision-lab": "Decision Lab",
  economic: "Economia",
};

export type DockMenuItem = { key: string; label: string; detail?: string; onSelect: () => void; current?: boolean; disabled?: boolean };

/**
 * Sprint 09.4 · menu Strumenti del Dock: Strategia, viste complete, strumenti di JARVIS e disposizione della plancia.
 * Sostituisce il footer di Moduli 3D come accesso a Strategia dal Reattore. Pannello leggero, non una finestra:
 * Esc lo chiude e riporta il fuoco al pulsante che lo ha aperto, le frecce scorrono le voci.
 */
export function DockMenu({
  id,
  label,
  leading,
  onStrategy,
  onTool,
  onNavigate,
  plancia,
  only = false,
  onClose,
}: {
  id: string;
  label: string;
  /** Voci in testa (sul telefono: Connessioni e i Dossier aperti). */
  leading?: { title: string; items: DockMenuItem[] }[];
  onStrategy: (id: StrategicProjectionId) => void;
  onTool: (tool: JarvisTool) => void;
  onNavigate: (href: string) => void;
  plancia: DockMenuItem[];
  /** Solo le voci in testa (menu dei Dossier aperti). */
  only?: boolean;
  onClose: (restoreFocus: boolean) => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    function outside(event: PointerEvent) {
      const target = event.target as Node | null;
      if (!target || panelRef.current?.contains(target)) return;
      if ((target as Element).closest?.(`[aria-controls="${id}"]`)) return;
      onClose(false);
    }
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [id, onClose]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const items = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }

  const pick = (action: () => void) => () => { onClose(false); action(); };
  const group = (title: string, children: ReactNode) => (
    <section className="cc-dock-menu__group" aria-label={title}>
      <h3>{title}</h3>
      <div className="cc-dock-menu__items">{children}</div>
    </section>
  );
  const item = (entry: DockMenuItem) => (
    <button key={entry.key} type="button" className="cc-dock-menu__item" data-menu-item={entry.key} aria-current={entry.current ? "true" : undefined} disabled={entry.disabled} onClick={pick(entry.onSelect)}>
      <span>{entry.label}</span>
      {entry.detail && <small>{entry.detail}</small>}
    </button>
  );

  return (
    <div ref={panelRef} id={id} className="cc-dock-menu" role="group" aria-label={label} data-jv-popover="open" onKeyDown={onKeyDown}>
      {leading?.map((section) => <div key={section.title}>{group(section.title, section.items.map(item))}</div>)}
      {!only && group("Strategia", <>
        {strategicProjectionIds.map((projection) => item({ key: projection, label: strategyLabels[projection], onSelect: () => onStrategy(projection) }))}
        {item({ key: "strategy-page", label: "Apri la pagina Strategia ↗", onSelect: () => onNavigate("#/strategy") })}
      </>)}
      {!only && group("Viste complete", <>
        {item({ key: "matrix", label: "Task Matrix ↗", onSelect: () => onNavigate("#/tasks") })}
        {item({ key: "calendar", label: "Calendario ↗", onSelect: () => onNavigate("#/calendar") })}
      </>)}
      {!only && group("JARVIS", jarvisToolOrder.map((tool) => item({ key: tool, label: jarvisToolLabels[tool], onSelect: () => onTool(tool) })))}
      {!only && plancia.length > 0 && group("Plancia", plancia.map(item))}
    </div>
  );
}
