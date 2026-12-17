import { useState, type CSSProperties } from "react";
import type { MindOverview } from "@the-plan/contracts/world-mind";
import sanctuaryArtwork from "./assets/sanctuary.jpg";
import { href, SANCTUARY_ZONES, type SanctuaryZone } from "../api";

export function MindPalace({
  overview,
  discreet,
  onNavigate,
}: {
  overview: MindOverview | null;
  discreet: boolean;
  onNavigate: (path: string) => void;
}) {
  const [focusedId, setFocusedId] = useState<SanctuaryZone["id"] | null>(null);
  const activeZone = focusedId ? SANCTUARY_ZONES.find((z) => z.id === focusedId) ?? null : null;

  return (
    <section className="mind-sanctuary" aria-label="The Mind Sanctuary">
      <h1 id="page-title" tabIndex={-1} className="sr-only">THE MIND — Sanctuary</h1>

      <div className="mind-sanctuary__stage">
        <div className="mind-sanctuary__aura" aria-hidden="true" />

        <div className="mind-sanctuary__figure">
          <img
            src={sanctuaryArtwork}
            width={1152}
            height={864}
            fetchPriority="high"
            alt="Bacino d'acqua scura con astrolabio in vetro traslucido e sfera lunare luminosa al centro"
            className="mind-sanctuary__artwork"
            draggable={false}
          />

          {/* Three calm, keyboard- and pointer-accessible focal zones anchored to the sculpture */}
          {SANCTUARY_ZONES.map((zone) => {
            const isActive = focusedId === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                className={`mind-focal mind-focal--${zone.id} ${isActive ? "is-active" : ""}`}
                style={{
                  left: `${zone.xPct}%`,
                  top: `${zone.yPct}%`,
                  "--focal-accent": zone.accent,
                } as CSSProperties}
                aria-label={`${zone.label} (${zone.sculpturePart}): ${zone.whisper}`}
                onMouseEnter={() => setFocusedId(zone.id)}
                onMouseLeave={() => setFocusedId(null)}
                onFocus={() => setFocusedId(zone.id)}
                onBlur={() => setFocusedId(null)}
                onClick={() => onNavigate(zone.path)}
              >
                <span className="mind-focal__ring" aria-hidden="true" />
                <span className="mind-focal__core" aria-hidden="true" />
                <span className="mind-focal__caption">{zone.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet, minimal Sanctuary Card reflecting the hovered/focused zone + 3 direct entries */}
      <aside className="mind-sanctuary__card" aria-live="polite">
        <div className="mind-sanctuary__copy">
          <p className="mind-eyebrow">
            {activeZone ? `${activeZone.sculpturePart} · ${activeZone.label}` : "THE MIND · SANCTUARY"}
          </p>
          <h2 className="mind-sanctuary__heading">
            {activeZone ? activeZone.label : "Uno spazio silenzioso per ascoltarti."}
          </h2>
          <p className="mind-sanctuary__whisper">
            {activeZone
              ? activeZone.whisper
              : "Nessun giudizio, nessun punteggio, nessuna fretta. Scegli un punto sulla scultura o entra direttamente."}
          </p>
        </div>

        <nav className="mind-sanctuary__actions" aria-label="Accessi diretti di THE MIND">
          {SANCTUARY_ZONES.map((zone) => {
            const isPrimary = zone.id === "quiet";
            const isHighlighted = focusedId === zone.id;
            const countHint =
              !discreet && zone.id === "observatory" && overview && overview.checkinCount > 0
                ? overview.checkinCount
                : null;
            return (
              <a
                key={zone.id}
                href={href(zone.path)}
                className={`mind-sanctuary__link ${isPrimary ? "mind-sanctuary__link--primary" : ""} ${isHighlighted ? "is-highlighted" : ""}`}
                onMouseEnter={() => setFocusedId(zone.id)}
                onMouseLeave={() => setFocusedId(null)}
                onFocus={() => setFocusedId(zone.id)}
                onBlur={() => setFocusedId(null)}
              >
                <span className="mind-sanctuary__dot" style={{ background: zone.accent }} aria-hidden="true" />
                <span>{zone.cta}</span>
                {countHint !== null && <span className="mind-sanctuary__count">{countHint}</span>}
              </a>
            );
          })}
        </nav>
      </aside>
    </section>
  );
}
