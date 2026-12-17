import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPrincipleClock, principleTiming, readingTime } from "../../src/cosmic/principleClock";

const reveal = principleTiming.quoteDelay + principleTiming.quoteFade;

describe("Sequenza dei principi", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("completa apparizione, lettura, dissolvenza e pausa prima di cambiare frase", () => {
    const onPhase = vi.fn();
    const onAdvance = vi.fn();
    const clock = createPrincipleClock({ onPhase, onAdvance });
    clock.setSuspended(false);

    vi.advanceTimersByTime(principleTiming.empty - 1);
    expect(onPhase).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onPhase).toHaveBeenLastCalledWith("revealing");
    vi.advanceTimersByTime(reveal);
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    vi.advanceTimersByTime(principleTiming.minimumReading - 1);
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    vi.advanceTimersByTime(1);
    expect(onPhase).toHaveBeenLastCalledWith("dissolving");
    vi.advanceTimersByTime(principleTiming.fadeOut);
    expect(onPhase).toHaveBeenLastCalledWith("empty");
    vi.advanceTimersByTime(principleTiming.empty - 1);
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onAdvance).toHaveBeenCalledTimes(1);
    expect(onPhase).toHaveBeenLastCalledWith("revealing");
    clock.dispose();
  });

  it("riprende la lettura dal tempo residuo dopo una sospensione", () => {
    const onPhase = vi.fn();
    const onAdvance = vi.fn();
    const clock = createPrincipleClock({ onPhase, onAdvance });
    clock.setSuspended(false);
    vi.advanceTimersByTime(principleTiming.empty + reveal + 3_000);

    clock.setSuspended(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(60_000);
    expect(onAdvance).not.toHaveBeenCalled();

    clock.setSuspended(false);
    vi.advanceTimersByTime(principleTiming.minimumReading - 3_001);
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    vi.advanceTimersByTime(1);
    expect(onPhase).toHaveBeenLastCalledWith("dissolving");
    clock.dispose();
  });

  it("ripristina la frase corrente se la sospensione interrompe una dissolvenza", () => {
    const onPhase = vi.fn();
    const onAdvance = vi.fn();
    const clock = createPrincipleClock({ onPhase, onAdvance });
    clock.setSuspended(false);
    vi.advanceTimersByTime(principleTiming.empty + reveal + principleTiming.minimumReading);
    expect(onPhase).toHaveBeenLastCalledWith("dissolving");

    clock.setSuspended(true);
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    vi.advanceTimersByTime(1_000);
    clock.setSuspended(false);
    vi.advanceTimersByTime(principleTiming.minimumReading - 1);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    clock.dispose();
  });

  it("resta stabile con sospensione iniziale e cancella i callback allo smontaggio", () => {
    const onPhase = vi.fn();
    const onAdvance = vi.fn();
    const clock = createPrincipleClock({ onPhase, onAdvance });
    clock.setSuspended(true);
    expect(onPhase).toHaveBeenLastCalledWith("reading");
    expect(vi.getTimerCount()).toBe(0);
    clock.setSuspended(false);
    expect(vi.getTimerCount()).toBe(1);
    clock.dispose();
    vi.advanceTimersByTime(60_000);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(onPhase).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("adatta il tempo al numero di parole entro l'intervallo di lettura", () => {
    const words = (count: number) => Array(count).fill("parola").join(" ");
    expect(readingTime(words(3))).toBe(9_000);
    expect(readingTime(words(22))).toBeGreaterThan(9_000);
    expect(readingTime(words(200))).toBe(20_000);
  });
});
