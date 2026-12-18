/**
 * Sprint 08.2 · Minimal 3D perspective orbital plane behind the Spatial HUD.
 * Pure GPU-composited parallax SVG arcs + delicate perspective grid, zero canvas overhead.
 */
export function OrbitalField() {
  return (
    <div className="cc-orbital-field" aria-hidden="true">
      <div className="cc-orbital-field__glow" />
      <svg viewBox="0 0 1400 540" preserveAspectRatio="none">
        <defs>
          <radialGradient id="cc-grid-fade" cx="50%" cy="50%" r="52%">
            <stop offset="0%" stopColor="#94e7f5" stopOpacity="0.45" />
            <stop offset="62%" stopColor="#65c4db" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#65c4db" stopOpacity="0" />
          </radialGradient>
        </defs>
        {/* Subtle perspective grid */}
        <g className="cc-orbital-field__grid" stroke="url(#cc-grid-fade)">
          <line x1="700" y1="20" x2="700" y2="520" />
          <line x1="700" y1="270" x2="120" y2="520" />
          <line x1="700" y1="270" x2="1280" y2="520" />
          <line x1="700" y1="270" x2="260" y2="20" />
          <line x1="700" y1="270" x2="1140" y2="20" />
          <line x1="40" y1="270" x2="1360" y2="270" />
        </g>
        {/* Minimalist Stark orbital rings */}
        <ellipse className="cc-orbital-field__ring" cx="700" cy="270" rx="620" ry="178" />
        <ellipse className="cc-orbital-field__broken" cx="700" cy="270" rx="480" ry="136" />
        <ellipse className="cc-orbital-field__inner" cx="700" cy="270" rx="310" ry="88" />
        <g className="cc-orbital-field__marks">
          <circle cx="700" cy="92" r="2.2" />
          <circle cx="700" cy="448" r="2.2" />
          <circle cx="80" cy="270" r="2.2" />
          <circle cx="1320" cy="270" r="2.2" />
        </g>
      </svg>
    </div>
  );
}
