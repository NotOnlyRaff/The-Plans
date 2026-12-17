import { useState } from "react";
import type { MindOverview } from "@the-plan/contracts/world-mind";
import { discreetText, formatShortDay, href, MIND_PALACE_ROOMS, ROOM_LABELS, type MindRoomMeta } from "../api";

/** Unique contemplative geometric sigil for each of the 8 rooms of the Mind Palace. */
function RoomSigil({ id, color }: { id: string; color: string }) {
  switch (id) {
    case "observatory":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <circle cx="0" cy="0" r="10" />
          <circle cx="0" cy="0" r="3.5" fill={color} fillOpacity="0.4" />
          <path d="M-14 0 L14 0 M0 -14 L0 14" strokeOpacity="0.55" />
        </g>
      );
    case "mirror":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <ellipse cx="0" cy="0" rx="8" ry="12" />
          <line x1="-4" y1="-6" x2="4" y2="6" strokeOpacity="0.6" />
        </g>
      );
    case "journal":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <rect x="-9" y="-11" width="18" height="22" rx="3" />
          <line x1="-5" y1="-4" x2="5" y2="-4" />
          <line x1="-5" y1="1" x2="5" y2="1" />
          <line x1="-5" y1="6" x2="2" y2="6" />
        </g>
      );
    case "universe":
      return (
        <g stroke={color} fill="none" strokeWidth="1.4">
          <line x1="-9" y1="5" x2="0" y2="-8" strokeOpacity="0.7" />
          <line x1="0" y1="-8" x2="10" y2="4" strokeOpacity="0.7" />
          <line x1="-9" y1="5" x2="10" y2="4" strokeOpacity="0.4" />
          <circle cx="0" cy="-8" r="2.8" fill={color} />
          <circle cx="-9" cy="5" r="2.3" fill={color} />
          <circle cx="10" cy="4" r="2.3" fill={color} />
        </g>
      );
    case "philosophy":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <polygon points="0,-11 11,8 -11,8" />
          <circle cx="0" cy="1" r="2.2" fill={color} />
        </g>
      );
    case "memory":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <path d="M-9 -9 L9 -9 L3 0 L9 9 L-9 9 L-3 0 Z" />
        </g>
      );
    case "quiet":
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <path d="M4 -10 A10 10 0 1 0 4 10 A7 7 0 1 1 4 -10 Z" fill={color} fillOpacity="0.22" />
        </g>
      );
    default: // connection
      return (
        <g stroke={color} fill="none" strokeWidth="1.5">
          <circle cx="-4.5" cy="0" r="7.5" />
          <circle cx="4.5" cy="0" r="7.5" />
        </g>
      );
  }
}

function roomCount(room: MindRoomMeta, overview: MindOverview | null): number {
  if (!overview) return 0;
  if (room.id === "observatory") return overview.checkinCount;
  if (room.id === "universe") return overview.universeStars;
  return room.dataRoom ? (overview.countsByRoom[room.dataRoom] ?? 0) : 0;
}

export function MindPalace({
  overview,
  discreet,
  onNavigate,
}: {
  overview: MindOverview | null;
  discreet: boolean;
  onNavigate: (path: string) => void;
}) {
  const [viewMode, setViewMode] = useState<"palace" | "list">(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "list" : "palace"));
  const [hovered, setHovered] = useState<MindRoomMeta | null>(null);

  return (
    <section className="mind-stack" aria-label="The Mind Palace">
      <div className="mind-palace">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Inner Operating System · Clarity. Balance. Awareness.</div>
            <h1 className="mind-title">The Mind Palace</h1>
            <p className="mind-subtitle">
              Uno spazio sospeso, riservato e silenzioso per comprenderti senza l&apos;obbligo di misurarti o ottimizzarti.
            </p>
          </div>
          <div className="mind-row">
            <a className="mind-btn mind-btn--primary" href={href("journal", { new: "1" })}>Scrivi ora</a>
            <a className="mind-btn" href={href("universe")}>Thought Universe</a>
            <a className="mind-btn" href={href("quiet")}>Quiet Room</a>
            <button
              type="button"
              className={`mind-btn ${viewMode === "list" ? "mind-btn--active" : ""}`}
              onClick={() => setViewMode((m) => (m === "palace" ? "list" : "palace"))}
              aria-pressed={viewMode === "list"}
            >
              {viewMode === "palace" ? "Vista elenco" : "Vista palazzo"}
            </button>
          </div>
        </div>

        {viewMode === "palace" ? (
          <div className="mind-palace__canvas">
            <svg
              className="mind-palace__svg"
              viewBox="0 24 800 442"
              role="group"
              aria-label="Mappa spaziale delle otto stanze del Mind Palace"
            >
              <defs>
                <radialGradient id="mindDomeGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#a79dff" stopOpacity="0.28" />
                  <stop offset="55%" stopColor="#5b78c7" stopOpacity="0.10" />
                  <stop offset="100%" stopColor="#090d1f" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle architectural orbital rings & radial pathways */}
              <circle cx="400" cy="240" r="190" fill="url(#mindDomeGlow)" className="mind-palace__pulse" />
              <ellipse cx="400" cy="240" rx="288" ry="172" className="mind-palace__ring" />
              <ellipse cx="400" cy="240" rx="205" ry="122" className="mind-palace__ring mind-palace__ring--dashed" />
              <circle cx="400" cy="240" r="64" className="mind-palace__ring" />

              {/* Subtle architectural spokes from center dome to each room */}
              {MIND_PALACE_ROOMS.map((room) => (
                <line
                  key={`spoke-${room.id}`}
                  x1="400"
                  y1="240"
                  x2={room.x}
                  y2={room.y}
                  stroke={room.accent}
                  strokeOpacity={hovered?.id === room.id ? 0.45 : 0.14}
                  strokeWidth={hovered?.id === room.id ? 1.5 : 1}
                />
              ))}

              {/* Central Sanctuary Emblem */}
              <g transform="translate(400, 240)">
                <circle r="48" fill="rgb(10 14 32 / 86%)" stroke="#9bb8ff" strokeOpacity="0.45" strokeWidth="1.2" />
                <polygon points="0,-24 21,0 0,24 -21,0" fill="none" stroke="#c4b5fd" strokeOpacity="0.55" strokeWidth="1.1" />
                <text y="-2" textAnchor="middle" fill="#edf3ff" fontSize="11" letterSpacing="3" fontFamily="Georgia, serif">THE MIND</text>
                <text y="14" textAnchor="middle" fill="#a6b6d4" fontSize="8.5" letterSpacing="1.6">PALACE</text>
              </g>

              {/* Eight Room Portals (keyboard accessible links) */}
              {MIND_PALACE_ROOMS.map((room) => {
                const count = roomCount(room, overview);
                return (
                  <g
                    key={room.id}
                    className="mind-portal"
                    transform={`translate(${room.x}, ${room.y})`}
                    role="link"
                    tabIndex={0}
                    aria-label={`${room.title}: ${room.subtitle}`}
                    onClick={() => onNavigate(room.path)}
                    onMouseEnter={() => setHovered(room)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(room)}
                    onBlur={() => setHovered(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onNavigate(room.path);
                      }
                    }}
                  >
                    <circle className="mind-portal__halo" r="28" fill={room.accent} fillOpacity="0.11" stroke={room.accent} strokeOpacity="0.55" strokeWidth="1.2" />
                    <circle r="21" fill="rgb(9 13 28 / 92%)" stroke={room.accent} strokeOpacity="0.32" strokeWidth="1" />
                    <RoomSigil id={room.id} color={room.accent} />
                    <text y="42" textAnchor="middle" fill="#edf3ff" fontSize="12.5" fontFamily="Georgia, serif">{room.title}</text>
                    <text y="56" textAnchor="middle" fill="#a6b6d4" fontSize="9.8">
                      {discreet ? room.subtitle : `${room.subtitle}${count > 0 ? ` · ${count}` : ""}`}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        ) : (
          <div className="mind-palace__grid">
            {MIND_PALACE_ROOMS.map((room) => {
              const count = roomCount(room, overview);
              return (
                <a key={room.id} className="mind-room-card" href={href(room.path)}>
                  <div className="mind-row" style={{ justifyContent: "space-between" }}>
                    <span className="mind-room-card__title">{room.title}</span>
                    {!discreet && count > 0 && <span className="mind-badge">{count}</span>}
                  </div>
                  <span style={{ fontSize: "0.78rem", color: room.accent }}>{room.subtitle}</span>
                  <span className="mind-room-card__desc">{room.essence}</span>
                </a>
              );
            })}
          </div>
        )}

        {viewMode === "palace" && (
          <div className="mind-info" style={{ marginTop: "0.85rem", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
            <span>
              {hovered
                ? `${hovered.title} — ${hovered.essence}`
                : "Seleziona una stanza sul palazzo oppure passa alla vista elenco per navigare senza grafica spaziale."}
            </span>
            <span style={{ color: "var(--mind-silver)", fontSize: "0.8rem" }}>
              Silenzio attivo di default · Contenuti privati per impostazione predefinita
            </span>
          </div>
        )}
      </div>

      {/* Lightweight recent traces (strictly respects discreet mode) */}
      <div className="mind-panel">
        <div className="mind-header" style={{ marginBottom: "0.7rem" }}>
          <div>
            <h2 className="mind-title" style={{ fontSize: "1.15rem" }}>Tracce recenti</h2>
            <p className="mind-subtitle" style={{ fontSize: "0.84rem" }}>
              Un solo motore personale condiviso tra tutte le stanze. Nessun conteggio di produttività o streak.
            </p>
          </div>
          {overview && (
            <span className="mind-badge mind-badge--private">
              Condivise con JARVIS: {overview.vault.sharedEntryCount}
            </span>
          )}
        </div>

        {!overview || overview.recentEntries.length === 0 ? (
          <p className="mind-subtitle">
            Nessuna pagina ancora registrata. Puoi iniziare scrivendo liberamente nel Diario, aggiungendo una Stella nel Thought Universe oppure sostando nella Quiet Room senza salvare nulla.
          </p>
        ) : (
          <div className="mind-palace__grid">
            {overview.recentEntries.map((entry) => (
              <a
                key={entry.id}
                className="mind-room-card"
                href={href(entry.room === "thought" ? "universe" : entry.room, { id: entry.id })}
              >
                <div className="mind-item__meta" style={{ justifyContent: "space-between" }}>
                  <span>{ROOM_LABELS[entry.room]}</span>
                  <span>{formatShortDay(entry.occurredAt ?? entry.updatedAt)}</span>
                </div>
                <span className="mind-room-card__title">
                  {discreetText(entry.title || "(Senza titolo)", discreet, "Voce riservata")}
                </span>
                <div className="mind-item__meta">
                  <span className={`mind-badge ${entry.shareWithJarvis ? "mind-badge--shared" : "mind-badge--private"}`}>
                    {entry.shareWithJarvis ? "Condivisa JARVIS" : "Privata"}
                  </span>
                  {entry.favorite && <span className="mind-badge">★ Preferita</span>}
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
