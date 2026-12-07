import type { KeyboardEvent } from "react";

export const kneeSchematicIds = ["acl", "pcl", "mcl", "lcl", "medial-meniscus", "lateral-meniscus", "knee-articular-cartilage", "patella", "patellar-tendon", "quadriceps-tendon"] as const;

interface Part { id: (typeof kneeSchematicIds)[number]; label: string; d: string; kind: "ligament" | "meniscus" | "cartilage" | "bone" | "tendon" }

/**
 * Sprint 07 · original illustrative schematic of the right knee (drawn for THE PLAN, not to scale).
 * The 3D model has no knee ligaments or menisci, so these structures are shown here and the page says so.
 * Left panel: joint interior seen from the front with the patella removed. Right panel: extensor mechanism.
 */
const parts: Part[] = [
  { id: "knee-articular-cartilage", kind: "cartilage", label: "Cartilagine articolare", d: "M70 168 C70 140 112 128 150 140 C188 128 230 140 230 168 C214 158 188 154 150 162 C112 154 86 158 70 168 Z M72 214 L228 214 L228 222 L72 222 Z" },
  { id: "lateral-meniscus", kind: "meniscus", label: "Menisco laterale", d: "M76 208 C76 196 96 190 122 194 L134 200 C120 202 104 204 98 210 Z" },
  { id: "medial-meniscus", kind: "meniscus", label: "Menisco mediale", d: "M224 208 C224 194 202 188 172 193 L164 200 C182 202 200 204 204 210 Z" },
  { id: "acl", kind: "ligament", label: "Legamento crociato anteriore (LCA)", d: "M118 150 L134 148 L170 204 L156 208 Z" },
  { id: "pcl", kind: "ligament", label: "Legamento crociato posteriore (LCP)", d: "M168 146 L182 152 L146 210 L134 204 Z" },
  { id: "mcl", kind: "ligament", label: "Legamento collaterale mediale (LCM)", d: "M228 132 L242 134 L240 262 L226 262 Z" },
  { id: "lcl", kind: "ligament", label: "Legamento collaterale laterale (LCL)", d: "M60 134 L72 136 L58 250 L46 246 Z" },
  { id: "quadriceps-tendon", kind: "tendon", label: "Tendine quadricipitale", d: "M400 40 L440 40 L436 118 L404 118 Z" },
  { id: "patella", kind: "bone", label: "Rotula", d: "M420 116 C446 116 456 140 452 166 C448 190 432 204 420 204 C408 204 392 190 388 166 C384 140 394 116 420 116 Z" },
  { id: "patellar-tendon", kind: "tendon", label: "Tendine rotuleo", d: "M406 204 L434 204 L432 300 L408 300 Z" },
];

export function KneeSchematic({ selected, injured, onPick }: { selected: string | null; injured: Set<string>; onPick: (id: string) => void }) {
  const key = (id: string) => (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onPick(id); } };
  return (
    <figure className="knee-schematic">
      <svg viewBox="0 0 580 380" role="group" aria-label="Schema illustrativo del ginocchio destro">
        <g className="knee-schematic__bones" aria-hidden="true">
          <path d="M112 20 L188 20 L192 120 C226 122 236 146 232 170 C210 158 186 156 150 164 C114 156 90 158 68 170 C64 146 76 122 108 120 Z" />
          <path d="M72 224 L228 224 C232 244 214 256 204 262 L198 370 L118 370 L110 262 C92 254 70 244 72 224 Z" />
          <path d="M60 252 C54 262 56 276 64 282 L74 370 L90 370 L84 282 C92 274 90 258 80 250 Z" />
          <path d="M392 300 L450 300 L458 370 L384 370 Z" />
          <path d="M384 20 L456 20 L452 40 L388 40 Z" />
        </g>
        {parts.map((p) => (
          <path key={p.id} d={p.d} tabIndex={0} role="button" aria-label={p.label} aria-pressed={selected === p.id}
            className={`knee-schematic__part knee-schematic__part--${p.kind}${selected === p.id ? " is-selected" : ""}${injured.has(p.id) ? " is-injury" : ""}`}
            onClick={() => onPick(p.id)} onKeyDown={key(p.id)}>
            <title>{p.label}</title>
          </path>
        ))}
        <g className="knee-schematic__labels" aria-hidden="true">
          <text x="150" y="12" className="is-title">Articolazione · rotula rimossa</text>
          <text x="150" y="70">Femore</text><text x="158" y="330">Tibia</text><text x="26" y="318">Fibula</text>
          <text x="22" y="196">Laterale</text><text x="276" y="196">Mediale</text>
          <text x="420" y="12" className="is-title">Apparato estensore</text>
          <text x="464" y="80" className="is-side">Quadricipite</text><text x="464" y="164" className="is-side">Rotula</text>
          <text x="440" y="254" className="is-side">Tendine rotuleo</text><text x="462" y="340" className="is-side">Tuberosità tibiale</text>
        </g>
      </svg>
      <figcaption>Schema illustrativo originale, non in scala: legamenti, menischi e cartilagine non sono presenti nel modello 3D.</figcaption>
    </figure>
  );
}
