import type { CSSProperties, ReactNode } from "react";
import { worldHref, type WorldManifest } from "../registry";
import "./world-shell.css";

/**
 * Sprint 07 / 07.11 · shared world shell: keeps the Living Universe background,
 * adds world identity, clean section navigation and direct access to Missioni across all 6 worlds.
 */
export function WorldShell({ world, path, children }: { world: WorldManifest; path: string; areaHref?: string; children: ReactNode }) {
  const top = path.split("/")[0] ?? "";
  const isBreak = world.id === "break";
  const missionsHref = worldHref(world.id, "missioni");

  if (isBreak) {
    return (
      <div className="world-shell world-shell--break" data-world={world.id} style={{ "--world-accent": world.accent } as CSSProperties}>
        <nav className="world-shell__bar world-shell__bar--break" aria-label={`Navigazione di ${world.title}`}>
          <a className="world-shell__brand world-shell__brand--break" href={worldHref("break")}>
            <span className="world-shell__vinyl-dot" aria-hidden="true" />
            <span>THE BREAK</span>
          </a>
          <ul className="world-shell__nav--break">
            {world.sections.map((section) => {
              const active = section.path === "" ? top === "" : top === section.path;
              return (
                <li key={section.path || "portal"}>
                  <a href={worldHref("break", section.path)} aria-current={active ? "page" : undefined}>
                    {section.label}
                  </a>
                </li>
              );
            })}
          </ul>
          <a
            className="world-shell__utility"
            href={worldHref("break", "impostazioni")}
            aria-label="Archivio e importazione"
            title="Archivio & Import"
            aria-current={top === "impostazioni" || top === "settings" ? "page" : undefined}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </a>
        </nav>
        {children}
      </div>
    );
  }

  // Sprint 07.12 · a world that lists Missioni among its own sections (THE CYPHER) owns the whole bar: no second link.
  const ownsBar = world.sections.some((section) => section.path === "missioni");
  return (
    <div className="world-shell" data-world={world.id} style={{ "--world-accent": world.accent } as CSSProperties}>
      <nav className="world-shell__bar" aria-label={`Sezioni di ${world.title}`}>
        <a className="world-shell__brand" href={worldHref(world.id)} aria-current={!ownsBar && top === "" ? "page" : undefined}>
          <span className="world-shell__sigil" aria-hidden="true" />{world.codename}
        </a>
        <ul>
          {world.sections.filter((section) => ownsBar || section.path).map((section) => (
            <li key={section.path || "portal"}>
              <a href={worldHref(world.id, section.path)} aria-current={top === section.path || section.aliases?.includes(top) ? "page" : undefined}>{section.label}</a>
            </li>
          ))}
        </ul>
        {!ownsBar && <a
          className="world-shell__missions"
          href={missionsHref}
          aria-current={top === "missioni" ? "page" : undefined}
          title={`Missioni di ${world.title}`}
        >
          <span className="world-shell__missions-dot" aria-hidden="true" />
          Missioni
        </a>}
      </nav>
      {children}
    </div>
  );
}
