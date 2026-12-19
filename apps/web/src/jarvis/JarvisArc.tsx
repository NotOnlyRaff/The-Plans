import { memo, useId } from "react";

/**
 * Segno luminoso originale di JARVIS ("Arco JARVIS"):
 * un solo accento ciano-ghiaccio (#7eedec), presenza calma a vuoto,
 * arretramento discreto quando compaiono i paragrafi e pulsazione calibrata in generazione.
 */
export const JarvisArc = memo(function JarvisArc({
  variant,
  generating,
}: {
  variant: "hero" | "receded";
  generating: boolean;
}) {
  const uid = useId();
  const arcGrad = `jv-arc-grad-${uid}`;
  const glowGrad = `jv-arc-glow-${uid}`;

  return (
    <div
      className={`jv-arc jv-arc--${variant}`}
      data-generating={generating}
      aria-hidden="true"
    >
      <svg viewBox="0 0 180 90" fill="none">
        <defs>
          <linearGradient id={arcGrad} x1="15" y1="74" x2="165" y2="74" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7eedec" stopOpacity="0" />
            <stop offset="28%" stopColor="#7eedec" stopOpacity="0.58" />
            <stop offset="50%" stopColor="#d8ffff" stopOpacity="1" />
            <stop offset="72%" stopColor="#7eedec" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#7eedec" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={glowGrad} cx="50%" cy="68%" r="48%">
            <stop offset="0%" stopColor="#7eedec" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#7eedec" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse className="jv-arc__glow" cx="90" cy="64" rx="76" ry="26" fill={`url(#${glowGrad})`} />
        <g className="jv-arc__rings">
          <path d="M 18 68 A 82 54 0 0 1 162 68" stroke={`url(#${arcGrad})`} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 42 74 A 56 34 0 0 1 138 74" stroke={`url(#${arcGrad})`} strokeWidth="1" strokeOpacity="0.55" strokeLinecap="round" />
          <circle className="jv-arc__zenith" cx="90" cy="14" r="2.6" fill="#d8ffff" />
          <line x1="90" y1="4" x2="90" y2="10" stroke="#7eedec" strokeWidth="1.2" strokeOpacity="0.72" />
        </g>
      </svg>
    </div>
  );
});
