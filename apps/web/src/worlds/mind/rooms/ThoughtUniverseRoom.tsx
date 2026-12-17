import { useMemo, useRef, useState } from "react";
import type {
  MindEntry,
  MindExternalTargets,
  MindGroupKind,
  MindLinkRelation,
  MindUniversePayload,
} from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  base,
  computeStarPosition,
  discreetPreview,
  discreetText,
  GROUP_KIND_LABELS,
  LINK_RELATION_LABELS,
  mutate,
  parseTagsInput,
  ROOM_LABELS,
  useData,
} from "../api";

/**
 * Sprint 07.F · The Thought Space — Thought Universe.
 * Visual semantics: Star (Thought), Constellation (Related group), Nebula (Exploring topic),
 * Orbit (User-defined recurring theme), Link (Manual relation).
 * Zero automatic psychological sizing/brightness; shares `mind_entries` without duplicating data.
 */
export function ThoughtUniverseRoom({
  discreet,
  hidePreviews,
  initialId,
  onMutated,
}: {
  discreet: boolean;
  hidePreviews: boolean;
  initialId?: string;
  onMutated: () => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<"map" | "list">("map");
  const [search, setSearch] = useState("");
  const [activeGroupId, setActiveGroupId] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? null);

  // Pan & zoom state for 2D/2.5D SVG universe
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragPanRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [draggingStarId, setDraggingStarId] = useState<string | null>(null);
  const [localCoords, setLocalCoords] = useState<Record<string, { x: number; y: number }>>({});

  // Quick creation & linking forms
  const [newTitle, setNewTitle] = useState("");
  const [newBody, setNewBody] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newGroupKind, setNewGroupKind] = useState<MindGroupKind>("constellation");
  const [newGroupName, setNewGroupName] = useState("");
  const [linkTargetKind, setLinkTargetKind] = useState<"entry" | "task" | "decision" | "goal">("entry");
  const [linkTargetId, setLinkTargetId] = useState("");
  const [linkRelation, setLinkRelation] = useState<MindLinkRelation>("relates");
  const [includeEntryId, setIncludeEntryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const universe = useData<MindUniversePayload>(`${base}/universe?archived=${showArchived ? "true" : "false"}&_r=${reloadKey}`);
  const allEntries = useData<WorldPage<MindEntry>>(`${base}/entries?limit=80&_r=${reloadKey}`);
  const external = useData<MindExternalTargets>(`${base}/external-targets`);

  const stars = useMemo(() => universe.data?.stars ?? [], [universe.data?.stars]);
  const groups = useMemo(() => universe.data?.groups ?? [], [universe.data?.groups]);
  const links = useMemo(() => universe.data?.links ?? [], [universe.data?.links]);

  const filteredStars = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeGroup = activeGroupId === "all" ? null : groups.find((g) => g.id === activeGroupId) ?? null;
    return stars.filter((star) => {
      if (activeGroup && !activeGroup.entryIds.includes(star.id)) return false;
      if (!q) return true;
      return (
        star.title.toLowerCase().includes(q) ||
        star.body.toLowerCase().includes(q) ||
        star.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [stars, groups, activeGroupId, search]);

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    filteredStars.forEach((star, idx) => {
      const override = localCoords[star.id];
      map.set(star.id, override ?? computeStarPosition(star, idx, filteredStars.length));
    });
    return map;
  }, [filteredStars, localCoords]);

  const selectedStar = stars.find((s) => s.id === selectedId) ?? filteredStars[0] ?? null;
  const selectedLinks = selectedStar
    ? links.filter((l) => l.sourceEntryId === selectedStar.id || l.targetEntryId === selectedStar.id)
    : [];

  const handleCreateStar = async () => {
    if (!newTitle.trim() && !newBody.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await mutate<MindEntry>(`${base}/entries`, {
        method: "POST",
        body: {
          room: "thought",
          kind: "star",
          title: newTitle.trim(),
          body: newBody.trim(),
          tags: parseTagsInput(newTags),
          inUniverse: true,
        },
      });
      setNewTitle("");
      setNewBody("");
      setNewTags("");
      setSelectedId(created.id);
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Creazione pensiero non riuscita.");
    } finally {
      setSaving(false);
    }
  };

  const handleIncludeExisting = async () => {
    const target = allEntries.data?.items.find((e) => e.id === includeEntryId);
    if (!target) return;
    setError(null);
    try {
      await mutate(`${base}/entries/${target.id}`, {
        method: "PATCH",
        body: { inUniverse: true, expectedVersion: target.version },
      });
      setIncludeEntryId("");
      setSelectedId(target.id);
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inclusione nel Thought Universe non riuscita.");
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    setError(null);
    try {
      const color = newGroupKind === "constellation" ? "#9bb8ff" : newGroupKind === "nebula" ? "#b794f6" : "#93e4d8";
      await mutate(`${base}/groups`, {
        method: "POST",
        body: { kind: newGroupKind, name: newGroupName.trim(), color },
      });
      setNewGroupName("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Creazione gruppo non riuscita.");
    }
  };

  const handleToggleMembership = async (groupId: string, starId: string, isMember: boolean) => {
    setError(null);
    try {
      if (isMember) {
        await mutate(`${base}/groups/${groupId}/items/${starId}`, { method: "DELETE" });
      } else {
        await mutate(`${base}/groups/${groupId}/items`, { method: "POST", body: { entryId: starId } });
      }
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aggiornamento gruppo non riuscito.");
    }
  };

  const handleAddLink = async () => {
    if (!selectedStar || !linkTargetId) return;
    setError(null);
    try {
      await mutate(`${base}/links`, {
        method: "POST",
        body: linkTargetKind === "entry"
          ? { sourceEntryId: selectedStar.id, targetKind: "entry", targetEntryId: linkTargetId, relation: linkRelation }
          : { sourceEntryId: selectedStar.id, targetKind: linkTargetKind, targetExternalId: linkTargetId, relation: linkRelation },
      });
      setLinkTargetId("");
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Collegamento non riuscito.");
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    try {
      await mutate(`${base}/links/${linkId}`, { method: "DELETE" });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rimozione collegamento non riuscita.");
    }
  };

  const handleArchiveStar = async (star: MindEntry) => {
    try {
      await mutate(`${base}/entries/${star.id}`, {
        method: "PATCH",
        body: { archived: !star.archivedAt, expectedVersion: star.version },
      });
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archiviazione non riuscita.");
    }
  };

  const persistStarPosition = async (star: MindEntry, coords: { x: number; y: number }) => {
    try {
      await mutate(`${base}/entries/${star.id}`, {
        method: "PATCH",
        body: { universeX: coords.x, universeY: coords.y, expectedVersion: star.version },
      });
      setReloadKey((k) => k + 1);
    } catch {
      // keep local position silently if offline; user can retry
    }
  };

  const nonUniverseEntries = (allEntries.data?.items ?? []).filter((e) => !e.inUniverse);

  return (
    <section className="mind-stack" aria-label="The Thought Space — Thought Universe">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">The Thought Space</div>
            <h1 className="mind-title">Thought Universe</h1>
            <p className="mind-subtitle">
              Stella = pensiero · Costellazione = gruppo correlato · Nebulosa = argomento in esplorazione · Orbita = tema ricorrente · Collegamento = relazione manuale. Nessuna dimensione o luminosità automatica.
            </p>
          </div>
          <div className="mind-row">
            <button
              type="button"
              className={`mind-btn ${viewMode === "map" ? "mind-btn--active" : ""}`}
              onClick={() => setViewMode("map")}
            >
              Mappa cosmica
            </button>
            <button
              type="button"
              className={`mind-btn ${viewMode === "list" ? "mind-btn--active" : ""}`}
              onClick={() => setViewMode("list")}
            >
              Vista elenco
            </button>
            <button
              type="button"
              className={`mind-btn ${showArchived ? "mind-btn--active" : ""}`}
              onClick={() => setShowArchived((v) => !v)}
            >
              Archivio
            </button>
          </div>
        </div>

        {error && <div className="mind-alert" role="alert" style={{ marginBottom: "0.8rem" }}>{error}</div>}

        {/* Filter & group bar */}
        <div className="mind-row" style={{ marginBottom: "0.85rem" }}>
          <input
            className="mind-input"
            style={{ maxWidth: 260 }}
            type="search"
            placeholder="Cerca stelle o tag…"
            aria-label="Cerca nel Thought Universe"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={`mind-chip ${activeGroupId === "all" ? "mind-chip--on" : ""}`}
            onClick={() => setActiveGroupId("all")}
          >
            Tutte ({stars.length})
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`mind-chip ${activeGroupId === g.id ? "mind-chip--on" : ""}`}
              onClick={() => setActiveGroupId(g.id)}
              title={GROUP_KIND_LABELS[g.kind].meaning}
            >
              {GROUP_KIND_LABELS[g.kind].label}: {discreetText(g.name, discreet, "Gruppo")} ({g.entryIds.length})
            </button>
          ))}
        </div>

        <div className="mind-split" style={{ gridTemplateColumns: "minmax(0, 1.55fr) minmax(270px, 1fr)" }}>
          {/* Left: Interactive 2D/2.5D Universe or Accessible List */}
          <div className="mind-stack">
            {viewMode === "map" ? (
              <div
                className="mind-universe-stage"
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest("[data-star]")) return;
                  dragPanRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
                }}
                onPointerMove={(e) => {
                  if (draggingStarId) {
                    const svg = e.currentTarget.querySelector("svg");
                    if (!svg) return;
                    const rect = svg.getBoundingClientRect();
                    const x = Math.round((((e.clientX - rect.left) / rect.width) * 900 - pan.x) / zoom);
                    const y = Math.round((((e.clientY - rect.top) / rect.height) * 540 - pan.y) / zoom);
                    setLocalCoords((prev) => ({ ...prev, [draggingStarId]: { x, y } }));
                    return;
                  }
                  if (!dragPanRef.current) return;
                  const dx = (e.clientX - dragPanRef.current.x) * 0.9;
                  const dy = (e.clientY - dragPanRef.current.y) * 0.9;
                  setPan({ x: dragPanRef.current.px + dx, y: dragPanRef.current.py + dy });
                }}
                onPointerUp={() => {
                  if (draggingStarId) {
                    const star = stars.find((s) => s.id === draggingStarId);
                    const coords = localCoords[draggingStarId];
                    setDraggingStarId(null);
                    if (star && coords) void persistStarPosition(star, coords);
                  }
                  dragPanRef.current = null;
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  setZoom((z) => Math.max(0.55, Math.min(2.2, Math.round((z - Math.sign(e.deltaY) * 0.12) * 100) / 100)));
                }}
              >
                <div className="mind-universe-controls">
                  <button type="button" className="mind-btn" aria-label="Zoom avanti" onClick={() => setZoom((z) => Math.min(2.2, z + 0.18))}>+</button>
                  <button type="button" className="mind-btn" aria-label="Zoom indietro" onClick={() => setZoom((z) => Math.max(0.55, z - 0.18))}>−</button>
                  <button type="button" className="mind-btn" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Centra</button>
                </div>

                <svg viewBox="0 60 900 420" width="100%" height="100%" role="group" aria-label="Grafo interattivo Thought Universe">
                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {/* Render Nebulae (soft clouds), Orbits (dashed circles), and Constellations (group envelopes) */}
                    {groups.map((g, gi) => {
                      const memberPts = g.entryIds
                        .map((eid) => positions.get(eid))
                        .filter((pt): pt is { x: number; y: number } => Boolean(pt));
                      if (memberPts.length === 0) return null;
                      const cx = memberPts.reduce((acc, p) => acc + p.x, 0) / memberPts.length;
                      const cy = memberPts.reduce((acc, p) => acc + p.y, 0) / memberPts.length;
                      const spread = Math.max(68, ...memberPts.map((p) => Math.hypot(p.x - cx, p.y - cy) + 36));

                      if (g.kind === "nebula") {
                        return (
                          <g key={g.id}>
                            <circle cx={cx} cy={cy} r={spread} fill={g.color} fillOpacity="0.11" stroke={g.color} strokeOpacity="0.22" />
                            <text x={cx} y={cy - spread + 16} textAnchor="middle" fill={g.color} fontSize="11" opacity="0.88">
                              Nebulosa · {discreetText(g.name, discreet, "Gruppo")}
                            </text>
                          </g>
                        );
                      }
                      if (g.kind === "orbit") {
                        return (
                          <g key={g.id}>
                            <ellipse cx={cx} cy={cy} rx={spread + 10} ry={spread * 0.72} fill="none" stroke={g.color} strokeOpacity="0.35" strokeDasharray="5 6" />
                            <text x={cx} y={cy - spread * 0.72 - 6} textAnchor="middle" fill={g.color} fontSize="10.5" opacity="0.88">
                              Orbita · {discreetText(g.name, discreet, "Tema")}
                            </text>
                          </g>
                        );
                      }
                      // Constellation: gentle thin lines joining consecutive stars in the group
                      const topY = Math.min(...memberPts.map((p) => p.y));
                      return (
                        <g key={g.id}>
                          {memberPts.slice(1).map((pt, idx) => (
                            <line
                              key={`${g.id}-${idx}-${gi}`}
                              x1={memberPts[idx]!.x}
                              y1={memberPts[idx]!.y}
                              x2={pt.x}
                              y2={pt.y}
                              stroke={g.color}
                              strokeOpacity="0.36"
                              strokeDasharray="2 4"
                            />
                          ))}
                          <text x={cx} y={topY - 24} textAnchor="middle" fill={g.color} fontSize="10.5" opacity="0.9">
                            Costellazione · {discreetText(g.name, discreet, "Gruppo")}
                          </text>
                        </g>
                      );
                    })}

                    {/* Manual Links between Stars */}
                    {links.filter((l) => l.targetKind === "entry" && l.targetEntryId).map((l) => {
                      const a = positions.get(l.sourceEntryId);
                      const b = positions.get(l.targetEntryId!);
                      if (!a || !b) return null;
                      const isActive = selectedStar && (l.sourceEntryId === selectedStar.id || l.targetEntryId === selectedStar.id);
                      return (
                        <line
                          key={l.id}
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={isActive ? "#c4b5fd" : "#9bb8ff"}
                          strokeOpacity={isActive ? 0.85 : 0.35}
                          strokeWidth={isActive ? 1.8 : 1.1}
                        />
                      );
                    })}

                    {/* Stars (uniform gentle geometry — never auto-scaled by psychological importance) */}
                    {filteredStars.map((star) => {
                      const pt = positions.get(star.id)!;
                      const isSel = selectedStar?.id === star.id;
                      return (
                        <g
                          key={star.id}
                          data-star={star.id}
                          transform={`translate(${pt.x}, ${pt.y})`}
                          style={{ cursor: "pointer" }}
                          role="button"
                          tabIndex={0}
                          aria-label={`Stella: ${discreetText(star.title || "Pensiero senza titolo", discreet, "Pensiero riservato")}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setSelectedId(star.id);
                            setDraggingStarId(star.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedId(star.id);
                            }
                          }}
                        >
                          <circle r={isSel ? 17 : 13} fill="#9bb8ff" fillOpacity={isSel ? 0.28 : 0.11} stroke={isSel ? "#edf3ff" : "#9bb8ff"} strokeOpacity={isSel ? 0.9 : 0.45} />
                          <circle r="4.5" fill="#edf3ff" />
                          <text y="24" textAnchor="middle" fill="#edf3ff" fontSize="11.5" fontFamily="Georgia, serif">
                            {discreetText((star.title || star.body.slice(0, 22) || "Pensiero").slice(0, 26), discreet, "Stella riservata")}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>

                {filteredStars.length === 0 && (
                  <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none", padding: "1rem", textAlign: "center" }}>
                    <p className="mind-subtitle">
                      Il tuo Thought Universe è ancora silenzioso. Crea una prima Stella a destra oppure porta qui una pagina già scritta nel Diario senza duplicarla.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mind-list">
                {filteredStars.length === 0 && (
                  <div className="mind-panel--subtle">
                    <p className="mind-subtitle" style={{ margin: 0 }}>Nessun pensiero presente con questi filtri.</p>
                  </div>
                )}
                {filteredStars.map((star) => (
                  <button
                    key={star.id}
                    type="button"
                    className={`mind-item ${selectedStar?.id === star.id ? "mind-item--selected" : ""}`}
                    onClick={() => setSelectedId(star.id)}
                  >
                    <div className="mind-item__meta" style={{ justifyContent: "space-between" }}>
                      <span>✦ {ROOM_LABELS[star.room]}</span>
                      <span>{star.tags.map((t) => `#${t}`).join(" ")}</span>
                    </div>
                    <div className="mind-item__title">{discreetText(star.title || "(Senza titolo)", discreet, "Stella riservata")}</div>
                    <div className="mind-item__preview">{discreetPreview(star.body, discreet, hidePreviews)}</div>
                  </button>
                ))}
              </div>
            )}

            {/* Quick creation & group creation bar */}
            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Nuova Stella (pensiero)</strong>
              <div className="mind-row">
                <input
                  className="mind-input"
                  style={{ flex: 1, minWidth: 160 }}
                  placeholder="Titolo del pensiero…"
                  aria-label="Titolo nuovo pensiero"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <input
                  className="mind-input"
                  style={{ maxWidth: 180 }}
                  placeholder="Tag (virgola)"
                  aria-label="Tag nuovo pensiero"
                  value={newTags}
                  onChange={(e) => setNewTags(e.target.value)}
                />
              </div>
              <textarea
                className="mind-textarea"
                style={{ minHeight: "3.8rem" }}
                placeholder="Nota libera o frammento di pensiero…"
                aria-label="Testo nuovo pensiero"
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
              />
              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleCreateStar()}>
                  + Crea Stella
                </button>
                {nonUniverseEntries.length > 0 && (
                  <div className="mind-row">
                    <select
                      className="mind-select"
                      style={{ maxWidth: 230 }}
                      aria-label="Includi voce esistente nel Thought Universe"
                      value={includeEntryId}
                      onChange={(e) => setIncludeEntryId(e.target.value)}
                    >
                      <option value="">Includi voce esistente senza duplicare…</option>
                      {nonUniverseEntries.map((e) => (
                        <option key={e.id} value={e.id}>{discreetText(e.title || "(Senza titolo)", discreet, "Voce riservata")} ({e.room})</option>
                      ))}
                    </select>
                    <button type="button" className="mind-btn" disabled={!includeEntryId} onClick={() => void handleIncludeExisting()}>
                      Porta qui
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Selected Star inspector + Groups manager */}
          <aside className="mind-stack" aria-label="Dettaglio stella e gruppi">
            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)" }}>Dettaglio Stella</strong>
              {!selectedStar ? (
                <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.84rem" }}>
                  Seleziona una Stella sulla mappa o nell&apos;elenco per leggere, collegare o raggruppare.
                </p>
              ) : (
                <>
                  <div className="mind-row" style={{ justifyContent: "space-between" }}>
                    <span className="mind-badge">{ROOM_LABELS[selectedStar.room]}</span>
                    <button type="button" className="mind-btn mind-btn--ghost" onClick={() => void handleArchiveStar(selectedStar)}>
                      {selectedStar.archivedAt ? "Ripristina" : "Archivia"}
                    </button>
                  </div>
                  <h3 className="mind-title" style={{ fontSize: "1.12rem" }}>
                    {discreetText(selectedStar.title || "(Senza titolo)", discreet, "Stella riservata")}
                  </h3>
                  <p className="mind-subtitle" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                    {discreetText(selectedStar.body || "(Nessun testo aggiuntivo)", discreet, "Contenuto oscurato in modalità discreta.")}
                  </p>

                  {/* Groups assignment */}
                  {groups.length > 0 && (
                    <div className="mind-stack" style={{ gap: "0.4rem" }}>
                      <span style={{ fontSize: "0.78rem", color: "var(--mind-silver)" }}>Costellazioni, Nebulose, Orbite</span>
                      <div className="mind-chips">
                        {groups.map((g) => {
                          const isMember = g.entryIds.includes(selectedStar.id);
                          return (
                            <button
                              key={g.id}
                              type="button"
                              className={`mind-chip ${isMember ? "mind-chip--on" : ""}`}
                              onClick={() => void handleToggleMembership(g.id, selectedStar.id, isMember)}
                            >
                              {isMember ? "✓ " : "+ "}{discreetText(g.name, discreet, "Gruppo")}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Manual link creator (Star, Mission, Decision, Goal) */}
                  <div className="mind-stack" style={{ gap: "0.45rem", paddingTop: "0.5rem", borderTop: "1px solid var(--world-line)" }}>
                    <span style={{ fontSize: "0.78rem", color: "var(--mind-silver)" }}>Collega manualmente</span>
                    <div className="mind-row">
                      <select className="mind-select" style={{ flex: 1 }} value={linkTargetKind} onChange={(e) => { setLinkTargetKind(e.target.value as "entry" | "task" | "decision" | "goal"); setLinkTargetId(""); }}>
                        <option value="entry">Altra Stella / Voce</option>
                        <option value="task">Missione canonica (opzionale)</option>
                        <option value="decision">Decisione strategica</option>
                        <option value="goal">Obiettivo strategico</option>
                      </select>
                      <select className="mind-select" style={{ flex: 1 }} value={linkRelation} onChange={(e) => setLinkRelation(e.target.value as MindLinkRelation)}>
                        {Object.entries(LINK_RELATION_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
                      </select>
                    </div>
                    <div className="mind-row">
                      <select className="mind-select" style={{ flex: 1 }} value={linkTargetId} onChange={(e) => setLinkTargetId(e.target.value)}>
                        <option value="">Scegli destinazione…</option>
                        {linkTargetKind === "entry" && stars.filter((s) => s.id !== selectedStar.id).map((s) => (
                          <option key={s.id} value={s.id}>{discreetText(s.title || "(Senza titolo)", discreet, "Stella riservata")}</option>
                        ))}
                        {linkTargetKind === "task" && external.data?.tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                        {linkTargetKind === "decision" && external.data?.decisions.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                        {linkTargetKind === "goal" && external.data?.goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
                      </select>
                      <button type="button" className="mind-btn" disabled={!linkTargetId} onClick={() => void handleAddLink()}>Collega</button>
                    </div>

                    {selectedLinks.length > 0 && (
                      <div className="mind-list">
                        {selectedLinks.map((l) => (
                          <div key={l.id} className="mind-row" style={{ justifyContent: "space-between", fontSize: "0.82rem" }}>
                            <span>{LINK_RELATION_LABELS[l.relation]} · {discreetText(l.targetLabel || l.targetKind, discreet, "Collegamento riservato")}</span>
                            <button type="button" className="mind-btn mind-btn--ghost" onClick={() => void handleDeleteLink(l.id)}>✕</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Create Constellation / Nebula / Orbit */}
            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Nuova Costellazione, Nebulosa o Orbita</strong>
              <select className="mind-select" aria-label="Tipo gruppo Thought Universe" value={newGroupKind} onChange={(e) => setNewGroupKind(e.target.value as MindGroupKind)}>
                <option value="constellation">Costellazione · Gruppo di pensieri correlati</option>
                <option value="nebula">Nebulosa · Argomento ancora in esplorazione</option>
                <option value="orbit">Orbita · Tema ricorrente definito da te</option>
              </select>
              <div className="mind-row">
                <input
                  className="mind-input"
                  style={{ flex: 1 }}
                  placeholder="Nome del gruppo…"
                  aria-label="Nome nuovo gruppo"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                />
                <button type="button" className="mind-btn" disabled={!newGroupName.trim()} onClick={() => void handleCreateGroup()}>
                  Crea
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
