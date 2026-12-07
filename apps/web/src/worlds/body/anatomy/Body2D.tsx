import { memo, useEffect, useState } from "react";
import type { MeshState } from "./Body3D";

interface AtlasRegion { id: string; side: "l" | "r" | "m"; kind: string; area: number; cx: number; cy: number; d: string }
interface Atlas { width: number; height: number; views: { front: AtlasRegion[]; back: AtlasRegion[] } }

let cache: Promise<Atlas> | null = null;
const loadAtlas = () => (cache ??= fetch("/anatomy/atlas-2d.json").then((r) => { if (!r.ok) throw new Error(); return r.json() as Promise<Atlas>; }).catch((e) => { cache = null; throw e; }));

/**
 * Sprint 07 · 2D fallback: front/back outlines traced from the same 3D model (same ids, same licence),
 * so selection, hierarchy and highlighting work identically without WebGL.
 */
function Body2DView({ view, states, onPick, onHover, label }: { view: "front" | "back"; states: Map<string, MeshState>; onPick: (meshId: string, side: "l" | "r" | "m") => void; onHover: (id: string | null) => void; label: string }) {
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { let on = true; loadAtlas().then((a) => on && setAtlas(a), () => on && setFailed(true)); return () => { on = false; }; }, []);
  if (failed) return <p className="body-note">Atlante 2D non disponibile. Usa l’elenco delle strutture.</p>;
  if (!atlas) return <div className="body2d body2d--loading" aria-busy="true" />;
  return (
    <svg className="body2d" viewBox={`20 10 ${atlas.width - 40} ${atlas.height - 20}`} role="img" aria-label={label}
      onPointerLeave={() => onHover(null)}>
      {atlas.views[view].map((r) => {
        const state = states.get(r.id) ?? "base";
        return (
          <path key={`${r.id}-${r.side}`} d={r.d} className={`body2d__part body2d__part--${r.kind} is-${state}`}
            onClick={() => onPick(r.id, r.side)} onPointerEnter={() => onHover(r.id)} />
        );
      })}
    </svg>
  );
}

export const Body2D = memo(Body2DView);
