import { useEffect, useRef, useState, type CSSProperties } from "react";

type QuietMode = "stillness" | "breathing" | "presence";

export interface BreathingStep {
  phase: "inhale" | "hold" | "exhale";
  label: string;
  scale: number;
  remaining: number;
}

export interface BreathingPreset {
  id: string;
  label: string;
  rhythm: string;
  inhale: number;
  hold: number;
  exhale: number;
}

export const BREATHING_PRESETS: readonly BreathingPreset[] = [
  { id: "deep-calm", label: "Calma profonda", rhythm: "4 · 2 · 6", inhale: 4, hold: 2, exhale: 6 },
  { id: "balance", label: "Equilibrio", rhythm: "4 · 4 · 4", inhale: 4, hold: 4, exhale: 4 },
  { id: "slow-wave", label: "Onda lenta", rhythm: "5 · 0 · 7", inhale: 5, hold: 0, exhale: 7 },
];

const DURATIONS = [
  { minutes: 0, label: "Libero" },
  { minutes: 3, label: "3 min" },
  { minutes: 5, label: "5 min" },
  { minutes: 10, label: "10 min" },
  { minutes: 15, label: "15 min" },
] as const;

/** Pure deterministic breathing phase calculator (safe gentle ranges, unit-tested). */
export function computeBreathingPhase(elapsedSec: number, inhaleSec: number, holdSec: number, exhaleSec: number): BreathingStep {
  const safeInhale = Math.max(2, Math.min(8, inhaleSec));
  const safeHold = Math.max(0, Math.min(6, holdSec));
  const safeExhale = Math.max(3, Math.min(10, exhaleSec));
  const cycle = safeInhale + safeHold + safeExhale;
  const pos = ((elapsedSec % cycle) + cycle) % cycle;

  if (pos < safeInhale) {
    const t = pos / safeInhale;
    const smooth = 0.86 + (1.22 - 0.86) * (0.5 - 0.5 * Math.cos(Math.PI * t));
    return { phase: "inhale", label: "Inspira lentamente", scale: Math.round(smooth * 1000) / 1000, remaining: Math.ceil(safeInhale - pos) };
  }
  if (safeHold > 0 && pos < safeInhale + safeHold) {
    return { phase: "hold", label: "Sosta con dolcezza", scale: 1.22, remaining: Math.ceil(safeInhale + safeHold - pos) };
  }
  const exhalePos = pos - safeInhale - safeHold;
  const t = exhalePos / safeExhale;
  const smooth = 1.22 - (1.22 - 0.86) * (0.5 - 0.5 * Math.cos(Math.PI * t));
  return { phase: "exhale", label: "Espira e lascia andare", scale: Math.round(smooth * 1000) / 1000, remaining: Math.ceil(cycle - pos) };
}

interface AmbientNodes {
  ctx: AudioContext;
  gain: GainNode;
  oscillators: OscillatorNode[];
  closeTimer: number | null;
}

/**
 * Sprint 07.13 · The Quiet Room (Frameless Sanctuary).
 * Pure stillness, continuous organic lunar breath, and click-free fade-in/fade-out ambient sound.
 */
export function QuietRoom() {
  const [mode, setMode] = useState<QuietMode>("stillness");
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [timerMinutes, setTimerMinutes] = useState<number>(0);
  const [inhaleSec, setInhaleSec] = useState(4);
  const [holdSec, setHoldSec] = useState(2);
  const [exhaleSec, setExhaleSec] = useState(6);
  const [showCustom, setShowCustom] = useState(false);
  const [calmMotion, setCalmMotion] = useState(true);
  const [ambientOn, setAmbientOn] = useState(false);

  const audioRef = useRef<AmbientNodes | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const stopAmbientAudio = (immediate = false) => {
    const current = audioRef.current;
    if (!current) {
      setAmbientOn(false);
      return;
    }
    audioRef.current = null;
    setAmbientOn(false);
    if (current.closeTimer !== null) {
      window.clearTimeout(current.closeTimer);
    }
    if (immediate) {
      for (const osc of current.oscillators) {
        try { osc.stop(); } catch { /* already stopped */ }
      }
      void current.ctx.close().catch(() => undefined);
      return;
    }
    try {
      const now = current.ctx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
      current.gain.gain.linearRampToValueAtTime(0.0001, now + 1.2);
      const timer = window.setTimeout(() => {
        for (const osc of current.oscillators) {
          try { osc.stop(); } catch { /* already stopped */ }
        }
        void current.ctx.close().catch(() => undefined);
      }, 1260);
      current.closeTimer = timer;
    } catch {
      void current.ctx.close().catch(() => undefined);
    }
  };

  const toggleAmbientAudio = () => {
    if (ambientOn) {
      stopAmbientAudio(false);
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 640;

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 1.2);

      const frequencies = [174, 261.63, 348];
      const oscillators = frequencies.map((freq, idx) => {
        const osc = ctx.createOscillator();
        const subGain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        subGain.gain.value = idx === 2 ? 0.28 : 0.65;
        osc.connect(subGain);
        subGain.connect(filter);
        osc.start(now);
        return osc;
      });

      filter.connect(gain);
      gain.connect(ctx.destination);
      audioRef.current = { ctx, gain, oscillators, closeTimer: null };
      setAmbientOn(true);
    } catch {
      setAmbientOn(false);
    }
  };

  useEffect(() => () => stopAmbientAudio(true), []);

  // Continuous smooth clock for organic breathing & gentle presence timer
  useEffect(() => {
    if (!running) {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (now: number) => {
      const prev = lastFrameRef.current ?? now;
      lastFrameRef.current = now;
      const delta = Math.min(250, Math.max(0, now - prev));
      setElapsedMs((current) => {
        const next = current + delta;
        if (timerMinutes > 0 && next >= timerMinutes * 60_000) {
          setRunning(false);
          return timerMinutes * 60_000;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [running, timerMinutes]);

  const elapsedSec = elapsedMs / 1000;
  const wholeSec = Math.floor(elapsedSec);
  const formattedTime = `${String(Math.floor(wholeSec / 60)).padStart(2, "0")}:${String(wholeSec % 60).padStart(2, "0")}`;
  const breathing = computeBreathingPhase(elapsedSec, inhaleSec, holdSec, exhaleSec);

  const orbScale = mode === "breathing" && running && calmMotion && !reducedMotion ? breathing.scale : 1;
  const activePreset = BREATHING_PRESETS.find((p) => p.inhale === inhaleSec && p.hold === holdSec && p.exhale === exhaleSec);

  const adjust = (setter: (fn: (v: number) => number) => void, delta: number, min: number, max: number) => {
    setter((prev) => Math.max(min, Math.min(max, prev + delta)));
  };

  return (
    <section className="mind-quiet" aria-label="The Quiet Room">
      <h1 id="page-title" tabIndex={-1} className="sr-only">The Quiet Room</h1>

      {/* 3 Essential Silent Mode Pills */}
      <div className="mind-quiet__modes" role="tablist" aria-label="Modalità della Quiet Room">
        {([
          ["stillness", "Quiete"],
          ["breathing", "Respiro"],
          ["presence", "Presenza"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            className={`mind-quiet__mode ${mode === id ? "is-active" : ""}`}
            onClick={() => setMode(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Centered Multi-Halo Organic Lunar Orb */}
      <div className="mind-quiet__stage">
        <div
          className={`mind-orb ${running ? "is-running" : ""} ${mode === "breathing" ? `is-${breathing.phase}` : ""}`}
          style={{ "--orb-scale": orbScale } as CSSProperties}
          aria-live={mode === "breathing" && running ? "polite" : "off"}
        >
          <span className="mind-orb__halo mind-orb__halo--outer" aria-hidden="true" />
          <span className="mind-orb__halo mind-orb__halo--mid" aria-hidden="true" />
          <span className="mind-orb__halo mind-orb__halo--inner" aria-hidden="true" />
          <div className="mind-orb__core">
            {mode === "stillness" && (
              <>
                <span className="mind-orb__title">Quiete</span>
                {wholeSec > 0 && <span className="mind-orb__sub">{formattedTime}</span>}
              </>
            )}
            {mode === "breathing" && (
              <>
                <span className="mind-orb__title">{running ? breathing.label : "Respiro"}</span>
                <span className="mind-orb__sub">
                  {running ? `${breathing.remaining} s` : `${inhaleSec} · ${holdSec} · ${exhaleSec}`}
                </span>
              </>
            )}
            {mode === "presence" && (
              <>
                <span className="mind-orb__title">{formattedTime}</span>
                <span className="mind-orb__sub">
                  {timerMinutes > 0 ? `su ${timerMinutes} min` : "Presenza libera"}
                </span>
              </>
            )}
          </div>
        </div>

        <p className="mind-quiet__whisper">
          {mode === "stillness" && "Nulla da fare. Resta qui il tempo che senti giusto."}
          {mode === "breathing" && (running ? "Segui la luce senza forzare il ritmo." : "Scegli un ritmo e premi Avvia quando sei pronto.")}
          {mode === "presence" && "Un tempo morbido di attenzione tranquilla, senza tracciamenti."}
        </p>

        {/* Curated 1-Tap Breathing Presets + Discreet Custom Rhythm Drawer */}
        {mode === "breathing" && (
          <div className="mind-quiet__presets-wrap">
            <div className="mind-quiet__presets" role="group" aria-label="Ritmi di respiro">
              {BREATHING_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`mind-preset ${activePreset?.id === preset.id ? "is-active" : ""}`}
                  aria-pressed={activePreset?.id === preset.id}
                  onClick={() => {
                    setInhaleSec(preset.inhale);
                    setHoldSec(preset.hold);
                    setExhaleSec(preset.exhale);
                  }}
                >
                  <span>{preset.label}</span>
                  <small>{preset.rhythm}</small>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="mind-quiet__tune-toggle"
              aria-expanded={showCustom}
              onClick={() => setShowCustom((open) => !open)}
            >
              {showCustom ? "Nascondi personalizzazione" : "Personalizza ritmo"}
            </button>

            {showCustom && (
              <div className="mind-quiet__custom">
                <div className="mind-stepper">
                  <span>Inspira</span>
                  <div>
                    <button type="button" aria-label="Riduci inspirazione" onClick={() => adjust(setInhaleSec, -1, 2, 8)}>−</button>
                    <strong>{inhaleSec}s</strong>
                    <button type="button" aria-label="Aumenta inspirazione" onClick={() => adjust(setInhaleSec, 1, 2, 8)}>+</button>
                  </div>
                </div>
                <div className="mind-stepper">
                  <span>Sosta</span>
                  <div>
                    <button type="button" aria-label="Riduci sosta" onClick={() => adjust(setHoldSec, -1, 0, 6)}>−</button>
                    <strong>{holdSec}s</strong>
                    <button type="button" aria-label="Aumenta sosta" onClick={() => adjust(setHoldSec, 1, 0, 6)}>+</button>
                  </div>
                </div>
                <div className="mind-stepper">
                  <span>Espira</span>
                  <div>
                    <button type="button" aria-label="Riduci espirazione" onClick={() => adjust(setExhaleSec, -1, 3, 10)}>−</button>
                    <strong>{exhaleSec}s</strong>
                    <button type="button" aria-label="Aumenta espirazione" onClick={() => adjust(setExhaleSec, 1, 3, 10)}>+</button>
                  </div>
                </div>
                <label className="mind-check mind-quiet__motion">
                  <input type="checkbox" checked={calmMotion} onChange={(e) => setCalmMotion(e.target.checked)} />
                  <span>Movimento morbido della sfera</span>
                </label>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Minimal Floating Bottom Dock */}
      <div className="mind-quiet__dock" role="group" aria-label="Controlli della Quiet Room">
        <button
          type="button"
          className="mind-btn mind-btn--primary"
          onClick={() => setRunning((r) => !r)}
        >
          {running ? "Pausa" : "Avvia"}
        </button>

        <div className="mind-quiet__durations" role="group" aria-label="Durata facoltativa">
          {DURATIONS.map((opt) => (
            <button
              key={opt.minutes}
              type="button"
              className={`mind-dur ${timerMinutes === opt.minutes ? "is-active" : ""}`}
              aria-pressed={timerMinutes === opt.minutes}
              onClick={() => setTimerMinutes(opt.minutes)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {wholeSec > 0 && (
          <button
            type="button"
            className="mind-btn mind-btn--ghost"
            onClick={() => { setRunning(false); setElapsedMs(0); }}
          >
            Azzera
          </button>
        )}

        <button
          type="button"
          className={`mind-btn mind-btn--sound ${ambientOn ? "mind-btn--active" : ""}`}
          aria-pressed={ambientOn}
          onClick={toggleAmbientAudio}
        >
          <span aria-hidden="true">{ambientOn ? "◉" : "○"}</span> Suono soffuso
        </button>
      </div>
    </section>
  );
}
