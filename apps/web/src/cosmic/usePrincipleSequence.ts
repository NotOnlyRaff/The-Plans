import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPrincipleClock, readingTime } from "./principleClock";
import type { PrinciplePhase } from "./principleClock";
import { quotes } from "./principles";
import { createRotation, currentQuoteId, nextQuote, previousQuote, shuffleCycle } from "./rotation";

const quoteIds = quotes.map(({ id }) => id);
const quoteById = new Map(quotes.map((quote) => [quote.id, quote]));
const themes = new Map(quotes.map(({ id, principle }) => [id, principle.id]));
const lockKey = "the-plan.locked-quote";
const recentKey = "the-plan.recent-quote";
const motionQuery = "(prefers-reduced-motion: reduce)";

function readQuoteId(storage: "localStorage" | "sessionStorage", key: string) {
  try {
    const saved = window[storage].getItem(key);
    return saved && quoteById.has(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

function rememberQuote(storage: "localStorage" | "sessionStorage", key: string, id?: string) {
  try {
    if (id === undefined) window[storage].removeItem(key);
    else window[storage].setItem(key, id);
  } catch {
    // Rotation remains available in browsers that block storage.
  }
}

function subscribeVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

function subscribeReducedMotion(listener: () => void) {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export function usePrincipleSequence(blocked: boolean) {
  const visible = useSyncExternalStore(subscribeVisibility, () => !document.hidden, () => true);
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(motionQuery).matches, () => false);
  const [lockedId, setLockedId] = useState(() => readQuoteId("localStorage", lockKey));
  const [rotation, setRotation] = useState(() => {
    const cycle = shuffleCycle(quoteIds);
    const recent = readQuoteId("sessionStorage", recentKey);
    return createRotation(cycle, lockedId ?? cycle.find((id) => id !== recent));
  });
  const [phase, setPhase] = useState<PrinciplePhase>("empty");
  const clockRef = useRef<ReturnType<typeof createPrincipleClock>>(null);
  const id = currentQuoteId(rotation);
  const quote = id === undefined ? undefined : quoteById.get(id);
  const locked = lockedId !== undefined;
  const browsingHistory = rotation.cursor < rotation.history.length - 1;
  const suspended = blocked || !visible || locked || browsingHistory || reducedMotion || quoteIds.length < 2;
  const duration = readingTime(quote?.text ?? "");

  const advance = useCallback(() => {
    const cycle = shuffleCycle(quoteIds);
    setRotation((current) => nextQuote(current, cycle, themes));
  }, []);

  useEffect(() => {
    const clock = createPrincipleClock({ onPhase: setPhase, onAdvance: advance });
    clockRef.current = clock;
    return () => clock.dispose();
  }, [advance]);

  useEffect(() => {
    clockRef.current?.setReadingDuration(duration);
  }, [duration]);

  useEffect(() => {
    clockRef.current?.setSuspended(suspended);
  }, [suspended]);

  useEffect(() => {
    rememberQuote("sessionStorage", recentKey, id);
  }, [id]);

  function toggleLock() {
    if (id === undefined) return;
    const next = locked ? undefined : id;
    setLockedId(next);
    rememberQuote("localStorage", lockKey, next);
  }

  function seek(direction: "previous" | "next") {
    if (locked) return;
    const next = direction === "previous"
      ? previousQuote(rotation)
      : nextQuote(rotation, shuffleCycle(quoteIds), themes);
    const nextId = currentQuoteId(next);
    if (nextId === undefined || nextId === id) return;
    setRotation(next);
    clockRef.current?.restartReading(readingTime(quoteById.get(nextId)?.text ?? ""));
  }

  return { quote, phase: suspended ? "reading" : phase, locked, reducedMotion, toggleLock, seek };
}
