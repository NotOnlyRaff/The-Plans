export function ReactorHud() {
  return (
    <svg className="reactor-rings" viewBox="0 0 520 520" fill="none" aria-hidden="true">
      <circle className="reactor-ring__limit" cx="260" cy="260" r="254" />
      <circle className="reactor-ring__guide" cx="260" cy="260" r="237" />
      <circle
        className="reactor-ring__telemetry"
        cx="260"
        cy="260"
        r="249"
        strokeDasharray="6 4 2 4 2 764 6 4 2 4 2 765"
        transform="rotate(-27 260 260)"
      />
      <g className="reactor-ring reactor-ring--ticks">
        <circle cx="260" cy="260" r="244" strokeDasharray="1.15 11.63" />
        <circle className="reactor-ring__indexes" cx="260" cy="260" r="246" strokeDasharray="1.4 50.12" />
      </g>
      <g className="reactor-ring reactor-ring--arcs">
        <circle cx="260" cy="260" r="229" strokeDasharray="96 42 21 135 133 74 53 198 180 72 110 325" />
        <circle className="reactor-ring__pulse" cx="260" cy="260" r="225" strokeDasharray="20 695 20 679" />
      </g>
      <g className="reactor-ring reactor-ring--inner">
        <circle cx="260" cy="260" r="216" strokeDasharray="38 15 2 6 2 15 97 164" />
      </g>
      <g className="reactor-ring__marks">
        <path d="M260 1l5 5-5 5-5-5z M260 509l5 5-5 5-5-5z M6 255l5 5-5 5-5-5z M514 255l5 5-5 5-5-5z" />
        <path d="M260 17v11 M260 492v11 M17 260h11 M492 260h11 M80 80l8 8 M432 432l8 8 M80 440l8-8 M432 88l8-8" />
      </g>
    </svg>
  );
}
