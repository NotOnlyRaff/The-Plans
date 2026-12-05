import type { CSSProperties } from "react";
import { principleTiming } from "./principleClock";
import type { PrinciplePhase } from "./principleClock";
import type { Principle } from "./principles";

const transitionDurations = {
  "--principle-title-fade": `${principleTiming.titleFade}ms`,
  "--principle-quote-delay": `${principleTiming.quoteDelay}ms`,
  "--principle-quote-fade": `${principleTiming.quoteFade}ms`,
  "--principle-fade-out": `${principleTiming.fadeOut}ms`,
} as CSSProperties;

export function ReactorPrinciple({
  quote, phase, hidden, locked, onRead, onToggleLock, onSeek,
  onHover, onFocus, onTouch,
}: {
  quote: { text: string; principle: Principle } | undefined;
  phase: PrinciplePhase;
  hidden: boolean;
  locked: boolean;
  onRead: () => void;
  onToggleLock: () => void;
  onSeek: (direction: "previous" | "next") => void;
  onHover: (hovered: boolean) => void;
  onFocus: (focused: boolean) => void;
  onTouch: (touched: boolean) => void;
}) {
  if (!quote) return null;
  const long = quote.text.length > 95;

  return (
    <div
      className="reactor-sphere__principle"
      data-long={long}
      data-phase={phase}
      data-hidden={hidden}
      style={transitionDurations}
      inert={hidden}
    >
      <div
        className="principle-thought"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") onHover(true);
        }}
        onPointerLeave={() => onHover(false)}
        onPointerDown={(event) => {
          if (event.pointerType === "touch") onTouch(true);
        }}
        onPointerUp={() => onTouch(false)}
        onPointerCancel={() => onTouch(false)}
        onFocus={() => onFocus(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) onFocus(false);
        }}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          onSeek(event.key === "ArrowLeft" ? "previous" : "next");
        }}
      >
        <div className="principle-heading">
          <button
            type="button"
            className="principle-theme"
            aria-label={`Leggi il testo integrale di ${quote.principle.title}`}
            aria-haspopup="dialog"
            aria-keyshortcuts="ArrowLeft ArrowRight"
            title="Leggi il principio integrale"
            tabIndex={phase === "empty" ? -1 : undefined}
            onClick={onRead}
          >
            {quote.principle.number} · {quote.principle.title}
          </button>
          <button
            type="button"
            className="principle-pause"
            aria-pressed={locked}
            aria-label="Pausa rotazione dei principi"
            title={locked ? "Riprendi la rotazione" : "Pausa la rotazione"}
            onClick={onToggleLock}
          >
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path d={locked ? "M5 3l7 5-7 5Z" : "M6 3.5v9M10 3.5v9"} />
            </svg>
          </button>
        </div>
        <blockquote className="principle-quote" data-long={long} tabIndex={phase === "empty" ? -1 : 0}>
          «{quote.text}»
        </blockquote>
      </div>
    </div>
  );
}
