import { useId } from "react";

/**
 * THE CYPHER · microfono da studio a diaframma largo, disegnato in SVG originale (nessun logo, nessuna immagine esterna).
 * Vettoriale: nitido a ogni densità, pochi KB, nessun motore 3D. La resa dei materiali usa gradienti metallici, una
 * griglia a maglia incrociata con ombreggiatura sferica, sospensione elastica e asta cromata. Il microfono grafico non
 * accede mai al microfono del dispositivo.
 */
export function Microphone({ active = false, className = "" }: { active?: boolean; className?: string }) {
  const id = useId().replace(/:/gu, "");
  const u = (name: string) => `${name}-${id}`;
  return (
    <svg className={`cy-mic ${active ? "is-active" : ""} ${className}`} viewBox="0 0 420 700" role="img" aria-labelledby={u("t")}>
      <title id={u("t")}>Microfono da studio su asta con sospensione elastica</title>
      <defs>
        <linearGradient id={u("chrome")} x1="0" x2="1">
          <stop offset="0" stopColor="#3b3940" /><stop offset=".12" stopColor="#8d8a93" /><stop offset=".3" stopColor="#e9e6ee" />
          <stop offset=".42" stopColor="#a8a5ad" /><stop offset=".62" stopColor="#5d5a63" /><stop offset=".8" stopColor="#c9c6ce" /><stop offset="1" stopColor="#2c2a30" />
        </linearGradient>
        <linearGradient id={u("body")} x1="0" x2="1">
          <stop offset="0" stopColor="#0f0e12" /><stop offset=".18" stopColor="#2a2830" /><stop offset=".34" stopColor="#4a4752" />
          <stop offset=".44" stopColor="#2d2b33" /><stop offset=".78" stopColor="#1b1a20" /><stop offset=".92" stopColor="#3a3740" /><stop offset="1" stopColor="#111014" />
        </linearGradient>
        <linearGradient id={u("ring")} x1="0" x2="1">
          <stop offset="0" stopColor="#2a0f1c" /><stop offset=".3" stopColor="#87375d" /><stop offset=".45" stopColor="#c46a92" /><stop offset=".7" stopColor="#61263d" /><stop offset="1" stopColor="#1e0a14" />
        </linearGradient>
        <radialGradient id={u("dome")} cx=".38" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff" stopOpacity=".42" /><stop offset=".35" stopColor="#fff" stopOpacity=".08" /><stop offset=".75" stopColor="#000" stopOpacity=".25" /><stop offset="1" stopColor="#000" stopOpacity=".7" />
        </radialGradient>
        <radialGradient id={u("capsule")} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#6d5a66" /><stop offset=".55" stopColor="#2d2630" /><stop offset="1" stopColor="#141117" />
        </radialGradient>
        <pattern id={u("mesh")} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="#1a181d" />
          <path d="M0 0H7M0 0V7" stroke="#cfccd4" strokeWidth="1.15" />
        </pattern>
        <pattern id={u("mesh2")} width="3.5" height="3.5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <path d="M0 0H3.5" stroke="#8f8b96" strokeWidth=".5" opacity=".55" />
        </pattern>
        <clipPath id={u("grille")}><rect x="130" y="70" width="160" height="214" rx="80" /></clipPath>
        <radialGradient id={u("halo")} cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#b0507a" stopOpacity=".55" /><stop offset=".55" stopColor="#87375d" stopOpacity=".16" /><stop offset="1" stopColor="#87375d" stopOpacity="0" />
        </radialGradient>
        <filter id={u("soft")} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
        <linearGradient id={u("cable")} x1="0" x2="1"><stop offset="0" stopColor="#0c0b0e" /><stop offset=".45" stopColor="#3a3740" /><stop offset="1" stopColor="#0c0b0e" /></linearGradient>
      </defs>

      <ellipse className="cy-mic__halo" cx="210" cy="230" rx="200" ry="230" fill={`url(#${u("halo")})`} />
      {/* ombra a terra */}
      <ellipse cx="210" cy="676" rx="120" ry="14" fill="#000" opacity=".55" filter={`url(#${u("soft")})`} />

      {/* asta e base */}
      <rect x="203" y="486" width="14" height="186" fill={`url(#${u("chrome")})`} />
      <rect x="199" y="560" width="22" height="16" rx="3" fill={`url(#${u("body")})`} />
      <path d="M210 666 L120 690 M210 666 L300 690 M210 666 L210 694" stroke={`url(#${u("chrome")})`} strokeWidth="9" strokeLinecap="round" />
      <circle cx="210" cy="666" r="11" fill={`url(#${u("body")})`} />

      {/* cavo */}
      <path d="M210 478 C 214 520, 250 540, 268 590 S 300 660, 350 676" fill="none" stroke={`url(#${u("cable")})`} strokeWidth="9" strokeLinecap="round" />

      {/* sospensione elastica: anello posteriore */}
      <ellipse cx="210" cy="378" rx="104" ry="26" fill="none" stroke="#1c1b20" strokeWidth="9" />
      <ellipse cx="210" cy="378" rx="104" ry="26" fill="none" stroke={`url(#${u("chrome")})`} strokeWidth="5" opacity=".7" />

      {/* corpo */}
      <rect x="140" y="278" width="140" height="196" rx="18" fill={`url(#${u("body")})`} />
      <rect x="152" y="286" width="10" height="180" rx="5" fill="#fff" opacity=".07" />
      <rect x="140" y="440" width="140" height="10" fill={`url(#${u("ring")})`} />
      <path d="M140 462 h140 v6 q0 12 -12 14 h-116 q-12 -2 -12 -14z" fill={`url(#${u("chrome")})`} />
      <rect x="196" y="476" width="28" height="14" rx="3" fill={`url(#${u("chrome")})`} />
      {/* sigillo inciso sul fronte (nessun marchio) */}
      <circle cx="210" cy="330" r="11" fill="none" stroke="#a8a5ad" strokeWidth="1.2" opacity=".75" />
      <circle cx="210" cy="330" r="4" fill="#b0507a" className="cy-mic__led" />
      <path d="M182 356 h56" stroke="#a8a5ad" strokeWidth=".8" opacity=".35" />

      {/* sospensione elastica: anello anteriore con cordini */}
      <g className="cy-mic__mount">
        <path d="M110 372 L150 300 M310 372 L270 300 M110 384 L150 462 M310 384 L270 462" stroke="#61263d" strokeWidth="3.2" />
        <path d="M110 372 L150 300 M310 372 L270 300 M110 384 L150 462 M310 384 L270 462" stroke="#c46a92" strokeWidth=".9" opacity=".6" />
        <path d="M106 378 a104 26 0 0 0 208 0" fill="none" stroke="#1c1b20" strokeWidth="10" />
        <path d="M106 378 a104 26 0 0 0 208 0" fill="none" stroke={`url(#${u("chrome")})`} strokeWidth="6" />
        <rect x="98" y="368" width="16" height="22" rx="4" fill={`url(#${u("body")})`} />
        <rect x="306" y="368" width="16" height="22" rx="4" fill={`url(#${u("body")})`} />
      </g>

      {/* testa: griglia a maglia con capsula visibile in trasparenza */}
      <g clipPath={`url(#${u("grille")})`}>
        <rect x="130" y="70" width="160" height="214" fill={`url(#${u("mesh")})`} />
        <rect x="130" y="70" width="160" height="214" fill={`url(#${u("mesh2")})`} />
        <ellipse cx="210" cy="178" rx="52" ry="58" fill={`url(#${u("capsule")})`} opacity=".55" />
        <rect x="130" y="70" width="160" height="214" fill={`url(#${u("dome")})`} />
      </g>
      <rect x="130" y="70" width="160" height="214" rx="80" fill="none" stroke={`url(#${u("chrome")})`} strokeWidth="5" />
      {/* fascia centrale e anello inferiore della griglia */}
      <rect x="128" y="172" width="164" height="12" rx="3" fill={`url(#${u("chrome")})`} />
      <rect x="128" y="172" width="164" height="3" fill="#fff" opacity=".3" />
      <path d="M136 262 h148 v14 q0 6 -6 6 h-136 q-6 0 -6 -6z" fill={`url(#${u("chrome")})`} />
      {/* riflesso speculare */}
      <path d="M156 104 q-14 60 -6 150" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".18" fill="none" />
    </svg>
  );
}

/** Taccuino dell'artista: carta, righe, elastico e penna. Oggetto secondario rispetto al microfono. */
export function Notebook({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/gu, "");
  return (
    <svg className={`cy-notebook ${className}`} viewBox="0 0 260 200" role="img" aria-labelledby={`nb-${id}`}>
      <title id={`nb-${id}`}>Taccuino aperto con penna</title>
      <defs>
        <linearGradient id={`paper-${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#efe6d7" /><stop offset="1" stopColor="#d9ccb7" /></linearGradient>
        <filter id={`nbs-${id}`}><feGaussianBlur stdDeviation="5" /></filter>
      </defs>
      <ellipse cx="130" cy="186" rx="118" ry="9" fill="#000" opacity=".5" filter={`url(#nbs-${id})`} />
      <g transform="skewX(-8) translate(18 0)">
        <rect x="8" y="22" width="236" height="156" rx="6" fill="#25232a" />
        <path d="M14 28 h112 v144 h-108 q-4 0 -4 -4z" fill={`url(#paper-${id})`} />
        <path d="M128 28 h108 q4 0 4 4 v136 q0 4 -4 4 h-108z" fill={`url(#paper-${id})`} />
        <path d="M126 28 v144" stroke="#9c8f7c" strokeWidth="2" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <path key={i} d={`M24 ${50 + i * 15} h94 M138 ${50 + i * 15} h94`} stroke="#b8aa95" strokeWidth=".8" />)}
        <path d="M28 47 q12 -5 22 0 t24 -2 t22 3 M28 62 q16 -4 30 1 t30 -3 M28 77 q10 -3 18 0 t20 1" stroke="#2a2428" strokeWidth="1.3" fill="none" opacity=".85" />
        <path d="M142 47 q14 -4 26 0 t22 -1 M142 62 q8 -3 18 1" stroke="#2a2428" strokeWidth="1.3" fill="none" opacity=".85" />
        <path d="M60 77 c4 -6 10 -6 12 0" stroke="#87375d" strokeWidth="1.4" fill="none" />
        <rect x="226" y="22" width="6" height="156" fill="#61263d" />
      </g>
      <g transform="rotate(-28 170 120)">
        <rect x="120" y="116" width="118" height="9" rx="4" fill="#141216" />
        <rect x="120" y="116" width="118" height="3" rx="1.5" fill="#fff" opacity=".18" />
        <path d="M238 116 l14 4.5 -14 4.5z" fill="#a8a5ad" />
        <rect x="132" y="113" width="4" height="15" rx="1" fill="#a8a5ad" />
      </g>
    </svg>
  );
}
