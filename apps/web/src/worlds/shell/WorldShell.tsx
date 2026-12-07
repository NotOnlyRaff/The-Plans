import type { CSSProperties, ReactNode } from "react";
import { worldHref, type WorldManifest } from "../registry";
import "./world-shell.css";

/**
 * Sprint 07 · shared world shell: keeps the Living Universe background (the StarField stays mounted behind),
 * adds the world identity, section navigation and the way back. Worlds style their own content inside it.
 */
export function WorldShell({ world, path, areaHref, children }: { world: WorldManifest; path: string; areaHref?: string; children: ReactNode }) {
  const top = path.split("/")[0] ?? "";
  return (
    <div className="world-shell" data-world={world.id} style={{ "--world-accent": world.accent } as CSSProperties}>
      <nav className="world-shell__bar" aria-label={`Sezioni di ${world.title}`}>
        <a className="world-shell__brand" href={worldHref(world.id)} aria-current={top === "" ? "page" : undefined}>
          <span className="world-shell__sigil" aria-hidden="true" />{world.codename}
        </a>
        <ul>
          {world.sections.filter((section) => section.path).map((section) => (
            <li key={section.path}><a href={worldHref(world.id, section.path)} aria-current={top === section.path ? "page" : undefined}>{section.label}</a></li>
          ))}
        </ul>
        {areaHref && <a className="world-shell__area" href={areaHref} title="Missioni, obiettivi, progetti e note dell’area">Area ↗</a>}
      </nav>
      {children}
    </div>
  );
}
