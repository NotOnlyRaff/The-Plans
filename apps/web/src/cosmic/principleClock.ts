export const principleTiming = {
  empty: 800,
  titleFade: 680,
  quoteDelay: 140,
  quoteFade: 720,
  fadeOut: 850,
  minimumReading: 9_000,
  maximumReading: 20_000,
  readingAllowance: 2_500,
  wordsPerMinute: 110,
} as const;

export type PrinciplePhase = "empty" | "revealing" | "reading" | "dissolving";

export function readingTime(text: string) {
  const words = text.match(/\S+/g)?.length ?? 0;
  const estimate = principleTiming.readingAllowance + (words * 60_000) / principleTiming.wordsPerMinute;
  return Math.round(Math.min(principleTiming.maximumReading, Math.max(principleTiming.minimumReading, estimate)));
}

export function createPrincipleClock({ onPhase, onAdvance }: {
  onPhase: (phase: PrinciplePhase) => void;
  onAdvance: () => void;
}) {
  let phase: PrinciplePhase = "empty";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = 0;
  let readingDuration: number = principleTiming.minimumReading;
  let remaining: number = principleTiming.empty;
  let advanceOnReveal = false;
  let suspended: boolean | undefined;

  function stop() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function enter(next: PrinciplePhase, duration: number) {
    phase = next;
    remaining = duration;
    onPhase(next);
  }

  function tick() {
    timer = undefined;
    if (phase === "empty") {
      if (advanceOnReveal) onAdvance();
      advanceOnReveal = false;
      enter("revealing", principleTiming.quoteDelay + principleTiming.quoteFade);
    } else if (phase === "revealing") {
      enter("reading", readingDuration);
    } else if (phase === "reading") {
      enter("dissolving", principleTiming.fadeOut);
    } else {
      advanceOnReveal = true;
      enter("empty", principleTiming.empty);
    }

    start();
  }

  function start() {
    deadline = performance.now() + remaining;
    timer = setTimeout(tick, remaining);
  }

  return {
    setReadingDuration(duration: number) {
      readingDuration = duration;
    },
    setSuspended(next: boolean) {
      if (next === suspended) return;
      suspended = next;

      if (next) {
        if (phase === "reading" && timer !== undefined) {
          remaining = Math.max(0, deadline - performance.now());
        } else if (phase !== "reading") {
          advanceOnReveal = false;
          enter("reading", readingDuration);
        }
        stop();
      } else {
        start();
      }
    },
    restartReading(duration: number) {
      stop();
      readingDuration = duration;
      advanceOnReveal = false;
      enter("reading", duration);
      if (suspended === false) start();
    },
    dispose: stop,
  };
}
