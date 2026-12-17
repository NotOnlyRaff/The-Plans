import { useId } from "react";

const R = 100;
/** Wires of the grille: the meridians of a sphere seen from the front, in two crossed families. */
const wires = [0, 12, 24, 36, 48, 60, 72].map((angle) => Math.round(R * Math.sin((angle * Math.PI) / 180) * 10) / 10);

/**
 * THE CYPHER · the microphone that hangs from the ceiling in the middle of the circle: whoever has something to say steps
 * under the light. Original SVG, no brand and no external image: overhead lamp, speaker stacks in the dark, the heads of
 * those who listen. It is drawn still: light and position change only in answer to the pointer, the focus or the touch.
 */
export function HangingMic() {
  const id = useId().replace(/:/gu, "");
  const u = (name: string) => `${name}-${id}`;
  const url = (name: string) => `url(#${u(name)})`;
  return <svg className="cy-mic" viewBox="0 0 720 760" preserveAspectRatio="xMidYMin slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={u("steel")} x1="0" x2="1">
        <stop offset="0" stopColor="#4a4348" /><stop offset=".2" stopColor="#f4e6cf" /><stop offset=".36" stopColor="#a1958f" /><stop offset=".68" stopColor="#3a3439" /><stop offset=".9" stopColor="#c47a9b" /><stop offset="1" stopColor="#3a1f2d" />
      </linearGradient>
      <linearGradient id={u("handle")} x1="0" x2="1">
        <stop offset="0" stopColor="#17141a" /><stop offset=".16" stopColor="#6b6066" /><stop offset=".3" stopColor="#3a343b" /><stop offset=".62" stopColor="#141117" /><stop offset=".9" stopColor="#5d2c44" /><stop offset="1" stopColor="#1b0d15" />
      </linearGradient>
      <linearGradient id={u("tape")} x1="0" x2="1">
        <stop offset="0" stopColor="#8d7f6b" /><stop offset=".2" stopColor="#f5ead4" /><stop offset=".55" stopColor="#d3c4a8" /><stop offset="1" stopColor="#6d5a53" />
      </linearGradient>
      <radialGradient id={u("core")} cx=".36" cy=".24" r=".85">
        <stop offset="0" stopColor="#5c5050" /><stop offset=".45" stopColor="#262026" /><stop offset="1" stopColor="#0c090d" />
      </radialGradient>
      <linearGradient id={u("wire")} gradientUnits="userSpaceOnUse" x1={-R * 0.7} y1={-R * 0.8} x2={R * 0.8} y2={R * 0.8}>
        <stop offset="0" stopColor="#fff3da" /><stop offset=".34" stopColor="#cdbfb0" /><stop offset=".7" stopColor="#71656a" /><stop offset="1" stopColor="#8d4a68" />
      </linearGradient>
      <radialGradient id={u("volume")} cx=".34" cy=".2" r=".92">
        <stop offset="0" stopColor="#ffe9bf" stopOpacity=".5" /><stop offset=".3" stopColor="#ffe9bf" stopOpacity=".06" /><stop offset=".66" stopColor="#0a070b" stopOpacity=".3" /><stop offset="1" stopColor="#0a070b" stopOpacity=".88" />
      </radialGradient>
      <linearGradient id={u("beam")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffdf9f" stopOpacity=".62" /><stop offset=".42" stopColor="#f2bd7c" stopOpacity=".2" /><stop offset="1" stopColor="#d884aa" stopOpacity="0" />
      </linearGradient>
      <radialGradient id={u("halo")}><stop offset="0" stopColor="#f4c183" stopOpacity=".5" /><stop offset=".5" stopColor="#b0507a" stopOpacity=".2" /><stop offset="1" stopColor="#943a62" stopOpacity="0" /></radialGradient>
      <linearGradient id={u("box")} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2b232e" /><stop offset="1" stopColor="#161219" /></linearGradient>
      <radialGradient id={u("cone")} cx=".5" cy=".4"><stop offset="0" stopColor="#453846" /><stop offset=".28" stopColor="#1a151d" /><stop offset=".8" stopColor="#2a222d" /><stop offset="1" stopColor="#120f15" /></radialGradient>
      <clipPath id={u("ball")}><circle r={R} /></clipPath>
      <filter id={u("blur")} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="16" /></filter>
    </defs>

    {/* le casse, nel buio */}
    {[{ x: 26, flip: 1 }, { x: 694, flip: -1 }].map(({ x, flip }) => <g key={x} transform={`translate(${x} 250) scale(${flip} 1)`}>
      {[{ y: 0, h: 168, r: 56 }, { y: 176, h: 260, r: 82 }].map(({ y, h, r }) => <g key={y} transform={`translate(0 ${y})`}>
        <rect width="196" height={h} rx="7" fill={url("box")} />
        <path d={`M4 3 H190 M193 5 V${h - 6}`} stroke="#f2bd7c" strokeOpacity=".3" strokeWidth="1.6" fill="none" />
        <circle cx="98" cy={h / 2} r={r} fill={url("cone")} stroke="#51424f" strokeWidth="3" />
        <circle cx="98" cy={h / 2} r={r * 0.72} fill="none" stroke="#3b303b" strokeWidth="2" />
        <circle cx="98" cy={h / 2} r={r * 0.3} fill="#19141b" stroke="#5d4b59" strokeWidth="1.5" />
      </g>)}
    </g>)}

    {/* la luce dall'alto */}
    <g className="cy-mic__light">
      <path d="M306 -30 H414 L642 720 H78 Z" fill={url("beam")} filter={url("blur")} />
      <circle cx="360" cy="430" r="270" fill={url("halo")} />
    </g>

    {/* il microfono, appeso per il cavo: l'origine è il centro della griglia */}
    <g className="cy-mic__body"><g transform="translate(362 418) rotate(7)">
      <path d="M0 -352 C -2 -400, 26 -450, 44 -520" stroke="#0b090d" strokeWidth="13" fill="none" strokeLinecap="round" />
      <path d="M-3 -352 C -5 -400, 23 -450, 41 -520" stroke="#8b7a72" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <rect x="-19" y="-362" width="38" height="44" rx="5" fill={url("steel")} />
      <path d="M-19 -349 h38 M-19 -341 h38" stroke="#1b161b" strokeWidth="2" opacity=".6" />
      <path d="M-29 -322 Q0 -330 29 -322 L46 -112 H-46 Z" fill={url("handle")} />
      <path d="M-36.5 -232 Q0 -224 36.5 -232 L42.5 -158 Q0 -150 -42.5 -158 Z" fill={url("tape")} />
      <path d="M-37 -226 Q0 -218 37 -226 M-42 -165 Q0 -157 42 -165" stroke="#7b6a58" strokeWidth="1" fill="none" opacity=".7" />
      <path d="M-17 -199 q6 -3 9 -10 q-2 14 -1 29 M18 -208 q-15 5 -16 19 q1 10 9 9 q9 -2 7 -10 q-4 -7 -15 -1 M-20 -172 q20 -4 42 -1" stroke="#3a1726" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-47 -116 Q0 -106 47 -116 L60 -78 Q0 -62 -60 -78 Z" fill={url("steel")} />
      <path d="M-47 -116 Q0 -106 47 -116" stroke="#1b161b" strokeWidth="3" fill="none" />
      <circle r={R} fill={url("core")} />
      <g clipPath={url("ball")} fill="none">
        {[45, -45].map((turn) => <g key={turn} transform={`rotate(${turn})`}>
          <g stroke="#0a070b" strokeWidth="4.4" opacity=".75" transform="translate(1.4 1.8)">{wires.map((rx) => <ellipse key={rx} rx={rx || 0.1} ry={R} />)}</g>
        </g>)}
        <g stroke={url("wire")} strokeWidth="2.5">{[45, -45].map((turn) => wires.map((rx) => <ellipse key={`${turn}:${rx}`} rx={rx || 0.1} ry={R} transform={`rotate(${turn})`} />))}</g>
        <circle r={R} fill={url("volume")} />
      </g>
      <path d="M-100 -8 Q0 20 100 -8 L100 8 Q0 37 -100 8 Z" fill={url("steel")} />
      <path d="M-100 -8 Q0 20 100 -8" stroke="#fff3da" strokeWidth="1.5" strokeOpacity=".6" fill="none" />
      <path d="M84 54 A100 100 0 0 1 -8 99.7" stroke="#e394b7" strokeWidth="3.5" strokeLinecap="round" fill="none" opacity=".8" />
      <path d="M-91 -42 A100 100 0 0 1 -58 -81" stroke="#fff3da" strokeWidth="4" strokeLinecap="round" fill="none" opacity=".85" />
    </g></g>

    {/* chi ascolta: cappuccio, berretto, ricci, mano alzata */}
    <g fill="#0b090e" stroke="#c9799c" strokeOpacity=".42" strokeWidth="1.8">
      <path d="M-20 790 C-12 690 14 668 40 652 C40 604 66 574 102 574 C140 574 164 606 164 654 C194 672 216 696 224 790 Z" />
      <path d="M176 790 C182 728 204 708 232 700 C216 664 222 628 262 624 C304 622 322 654 308 698 C336 708 352 730 358 790 Z" />
      <path d="M372 790 C378 726 400 706 428 698 C420 688 416 672 416 660 L396 656 C398 646 410 644 418 644 C422 618 440 606 462 606 C490 606 506 626 506 654 C506 674 500 690 490 700 C518 710 536 734 542 790 Z" />
      <path d="M520 790 C528 712 552 686 586 672 C570 624 592 584 630 582 C670 582 692 620 678 670 C712 684 734 712 742 790 Z" />
      <path d="M538 790 C544 730 548 690 542 640 C532 632 526 616 530 604 L534 570 C536 560 548 561 548 571 L549 594 L554 560 C556 550 568 552 567 562 L566 594 L574 566 C577 557 588 560 586 570 L582 606 C592 600 600 606 594 614 C586 628 580 636 574 642 C580 692 590 740 594 790 Z" />
    </g>
  </svg>;
}
