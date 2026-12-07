/**
 * Sprint 07 · THE ACADEMY original ornaments (drawn for this project, no third-party assets): gold tooling of the cover,
 * small fleurons and rules of the pages. Decorative only (aria-hidden).
 */
const corner = "M0 0 C 18 2 30 10 34 26 M0 0 C 2 18 10 30 26 34 M10 10 C 16 12 22 16 24 24 C 16 22 12 16 10 10 Z M30 6 a3 3 0 1 0 0.1 0 M6 30 a3 3 0 1 0 0.1 0";

export function CoverOrnament() {
  return (
    <svg className="cover__tooling" viewBox="0 0 400 560" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="academy-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9c38f" />
          <stop offset="0.45" stopColor="#b39a6a" />
          <stop offset="0.7" stopColor="#8a7142" />
          <stop offset="1" stopColor="#c9b07a" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#academy-gold)" strokeLinecap="round">
        <rect x="18" y="18" width="364" height="524" strokeWidth="2.2" />
        <rect x="26" y="26" width="348" height="508" strokeWidth="0.9" />
        <rect x="40" y="40" width="320" height="480" strokeWidth="0.7" strokeDasharray="1 5" />
        {[[40, 40, 0], [360, 40, 90], [360, 520, 180], [40, 520, 270]].map(([x, y, r]) => (
          <path key={`${x}-${y}`} d={corner} transform={`translate(${x} ${y}) rotate(${r})`} strokeWidth="1.3" />
        ))}
        <path d="M200 120 l26 26 l-26 26 l-26 -26 Z M200 132 l14 14 l-14 14 l-14 -14 Z" strokeWidth="1.1" />
        <path d="M120 146 H170 M230 146 H280" strokeWidth="0.9" />
        <path d="M200 398 c-20 -14 -44 -10 -58 6 c 18 -4 34 0 46 12 M200 398 c20 -14 44 -10 58 6 c-18 -4 -34 0 -46 12 M200 392 v34" strokeWidth="1.1" />
      </g>
    </svg>
  );
}

export function Fleuron({ className = "fleuron" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 16" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
        <path d="M4 8 H44 M76 8 H116" />
        <path d="M60 2 c-6 3 -10 6 -14 6 c4 0 8 3 14 6 c6 -3 10 -6 14 -6 c-4 0 -8 -3 -14 -6 Z" />
        <circle cx="60" cy="8" r="1.6" fill="currentColor" />
      </g>
    </svg>
  );
}

/** Large chapter initial with a thin gold frame (drop cap of the chapter opening). */
export function ChapterNumber({ value }: { value: string }) {
  return (
    <span className="chapter-number" aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false"><rect x="3" y="3" width="58" height="58" fill="none" stroke="currentColor" strokeWidth="1" /><rect x="7" y="7" width="50" height="50" fill="none" stroke="currentColor" strokeWidth="0.5" /></svg>
      <span>{value}</span>
    </span>
  );
}
