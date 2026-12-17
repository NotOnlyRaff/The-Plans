import { useEffect, useRef, useState } from "react";
import { base, mutate } from "../api";

type QuietMode = "silence" | "breathing" | "meditation" | "focus" | "writing";

export interface BreathingStep {
  phase: "inhale" | "hold" | "exhale";
  label: string;
  scale: number;
  remaining: number;
}

/** Pure deterministic breathing phase calculator (safe gentle ranges, unit-tested). */
export function computeBreathingPhase(elapsedSec: number, inhaleSec: number, holdSec: number, exhaleSec: number): BreathingStep {
  const safeInhale = Math.max(2, Math.min(8, inhaleSec));
  const safeHold = Math.max(0, Math.min(6, holdSec));
  const safeExhale = Math.max(3, Math.min(10, exhaleSec));
  const cycle = safeInhale + safeHold + safeExhale;
  const pos = ((elapsedSec % cycle) + cycle) % cycle;

  if (pos < safeInhale) {
    return { phase: "inhale", label: "Inspira lentamente", scale: 1.18, remaining: safeInhale - pos };
  }
  if (safeHold > 0 && pos < safeInhale + safeHold) {
    return { phase: "hold", label: "Sosta con dolcezza", scale: 1.18, remaining: safeInhale + safeHold - pos };
  }
  return { phase: "exhale", label: "Espira e lascia andare", scale: 0.88, remaining: cycle - pos };
}

/**
 * Sprint 07.F · The Quiet Room.
 * Simplest, calmest space in THE MIND. Silence is default; zero goals, zero streaks, zero mandatory persistence.
 * Optional gentle Web Audio ambient tone ONLY when explicitly enabled by the user, with instant stop & full cleanup.
 */
export function QuietRoom({
  discreet,
  onMutated,
}: {
  discreet: boolean;
  onMutated: () => void;
}) {
  const [mode, setMode] = useState<QuietMode>("silence");
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerMinutes, setTimerMinutes] = useState<number>(0); // 0 = no timer
  const [inhaleSec, setInhaleSec] = useState(4);
  const [holdSec, setHoldSec] = useState(2);
  const [exhaleSec, setExhaleSec] = useState(6);
  const [calmMotion, setCalmMotion] = useState(true);
  const [ambientOn, setAmbientOn] = useState(false);
  const [contemplationText, setContemplationText] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);

  const stopAmbientAudio = () => {
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setAmbientOn(false);
  };

  const toggleAmbientAudio = () => {
    if (ambientOn) {
      stopAmbientAudio();
      return;
    }
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const gain = ctx.createGain();
      gain.gain.value = 0.035; // very soft ambient drone
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = "sine";
      oscB.type = "sine";
      oscA.frequency.value = 174;
      oscB.frequency.value = 261.6;
      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(ctx.destination);
      oscA.start();
      oscB.start();
      audioCtxRef.current = ctx;
      setAmbientOn(true);
    } catch {
      setAmbientOn(false);
    }
  };

  // Cleanup audio and timers on unmount
  useEffect(() => () => {
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (timerMinutes > 0 && next >= timerMinutes * 60) {
          setRunning(false);
          return timerMinutes * 60;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, timerMinutes]);

  const stopEverything = () => {
    setRunning(false);
    setElapsedSec(0);
    stopAmbientAudio();
  };

  const breathing = computeBreathingPhase(elapsedSec, inhaleSec, holdSec, exhaleSec);
  const formattedTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:${String(elapsedSec % 60).padStart(2, "0")}`;

  const saveOptionalContemplation = async () => {
    if (!contemplationText.trim()) return;
    setError(null);
    setSavedNotice(null);
    try {
      await mutate(`${base}/entries`, {
        method: "POST",
        body: {
          room: "quiet",
          kind: "contemplation",
          title: "Nota dalla Quiet Room",
          body: contemplationText.trim(),
          inUniverse: false,
        },
      });
      setContemplationText("");
      setSavedNotice("Salvata su tua richiesta. Restare in silenzio senza salvare nulla è sempre pienamente valido.");
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito. Il testo è rimasto qui.");
    }
  };

  return (
    <section className="mind-stack" aria-label="The Quiet Room">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Silenzio predefinito · Nessun obiettivo</div>
            <h1 className="mind-title">The Quiet Room</h1>
            <p className="mind-subtitle">
              Nessuna statistica, nessuna serie obbligatoria, nessuna promessa clinica. Puoi restare qui senza registrare nulla e interrompere in qualsiasi istante.
            </p>
          </div>
          <div className="mind-row">
            <button
              type="button"
              className={`mind-btn ${ambientOn ? "mind-btn--active" : ""}`}
              onClick={toggleAmbientAudio}
              aria-pressed={ambientOn}
            >
              {ambientOn ? "Suono ambientale: attivo" : "Silenzio (attiva suono soffuso)"}
            </button>
            <button type="button" className="mind-btn" onClick={stopEverything}>
              Ferma tutto
            </button>
          </div>
        </div>

        <div className="mind-row" style={{ marginBottom: "1rem" }} role="tablist" aria-label="Modalità della Quiet Room">
          {([
            ["silence", "Silenzio"],
            ["breathing", "Respirazione guidata"],
            ["meditation", "Meditazione libera"],
            ["focus", "Concentrazione"],
            ["writing", "Scrittura contemplativa"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              className={`mind-btn ${mode === id ? "mind-btn--active" : ""}`}
              onClick={() => { setMode(id); setSavedNotice(null); }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mind-quiet-sanctuary">
          {mode === "silence" && (
            <>
              <div className="mind-breath-orb" style={{ transform: "scale(1)" }}>
                <span className="mind-breath-orb__label">Quiete</span>
              </div>
              <p className="mind-subtitle" style={{ margin: 0 }}>
                Nulla da completare. Resta qui per il tempo che desideri.
              </p>
            </>
          )}

          {mode === "breathing" && (
            <>
              <div
                className="mind-breath-orb"
                style={{ transform: running && calmMotion ? `scale(${breathing.scale})` : "scale(1)" }}
              >
                <div>
                  <div className="mind-breath-orb__label">{running ? breathing.label : "Pronto"}</div>
                  {running && <div style={{ fontSize: "0.85rem", color: "var(--mind-silver)", marginTop: "0.25rem" }}>{breathing.remaining}s</div>}
                </div>
              </div>
              <div className="mind-row" style={{ justifyContent: "center" }}>
                <label className="mind-label" style={{ width: 100 }}>
                  Inspira (s)
                  <input className="mind-input" type="number" min={2} max={8} value={inhaleSec} onChange={(e) => setInhaleSec(Math.max(2, Math.min(8, Number(e.target.value) || 4)))} />
                </label>
                <label className="mind-label" style={{ width: 100 }}>
                  Pausa (s)
                  <input className="mind-input" type="number" min={0} max={6} value={holdSec} onChange={(e) => setHoldSec(Math.max(0, Math.min(6, Number(e.target.value) || 0)))} />
                </label>
                <label className="mind-label" style={{ width: 100 }}>
                  Espira (s)
                  <input className="mind-input" type="number" min={3} max={10} value={exhaleSec} onChange={(e) => setExhaleSec(Math.max(3, Math.min(10, Number(e.target.value) || 6)))} />
                </label>
              </div>
              <label className="mind-row" style={{ fontSize: "0.82rem", cursor: "pointer" }}>
                <input type="checkbox" checked={calmMotion} onChange={(e) => setCalmMotion(e.target.checked)} />
                Animazione respiro delicata
              </label>
            </>
          )}

          {(mode === "meditation" || mode === "focus") && (
            <>
              <div className="mind-breath-orb" style={{ transform: "scale(1)" }}>
                <div>
                  <div className="mind-breath-orb__label">{formattedTime}</div>
                  <div style={{ fontSize: "0.78rem", color: "var(--mind-silver)" }}>
                    {mode === "meditation" ? "Meditazione libera" : "Concentrazione tranquilla"}
                  </div>
                </div>
              </div>
              <p className="mind-subtitle" style={{ margin: 0 }}>
                {timerMinutes > 0 ? `Timer facoltativo impostato a ${timerMinutes} min. Nessuna registrazione salvata.` : "Senza limite di tempo. Nessun tracciamento."}
              </p>
            </>
          )}

          {mode === "writing" && (
            <div className="mind-stack" style={{ width: "min(100%, 40rem)", textAlign: "left" }}>
              <p className="mind-subtitle" style={{ margin: 0 }}>
                Scrivi liberamente. Questo spazio è effimero per impostazione predefinita: puoi lasciar svanire le parole oppure conservarle solo se lo decidi tu.
              </p>
              {error && <div className="mind-alert" role="alert">{error}</div>}
              {savedNotice && <div className="mind-info">{savedNotice}</div>}
              <textarea
                className="mind-textarea"
                rows={7}
                placeholder={discreet ? "Modalità discreta attiva." : "Lascia scorrere i pensieri…"}
                aria-label="Scrittura contemplativa"
                value={discreet ? "" : contemplationText}
                disabled={discreet}
                onChange={(e) => setContemplationText(e.target.value)}
              />
              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <button type="button" className="mind-btn mind-btn--ghost" onClick={() => setContemplationText("")}>
                  Lascia andare (svuota)
                </button>
                <button type="button" className="mind-btn" disabled={!contemplationText.trim()} onClick={() => void saveOptionalContemplation()}>
                  Conserva su richiesta
                </button>
              </div>
            </div>
          )}

          {/* Optional timer & play/pause (not shown in writing mode) */}
          {mode !== "writing" && (
            <div className="mind-row" style={{ justifyContent: "center" }}>
              <select
                className="mind-select"
                style={{ width: 170 }}
                aria-label="Timer facoltativo"
                value={timerMinutes}
                onChange={(e) => setTimerMinutes(Number(e.target.value))}
              >
                <option value={0}>Senza timer</option>
                <option value={3}>3 minuti</option>
                <option value={5}>5 minuti</option>
                <option value={10}>10 minuti</option>
                <option value={15}>15 minuti</option>
                <option value={25}>25 minuti</option>
              </select>
              <button
                type="button"
                className="mind-btn mind-btn--primary"
                onClick={() => setRunning((r) => !r)}
              >
                {running ? "Metti in pausa" : "Avvia"}
              </button>
              {elapsedSec > 0 && (
                <button type="button" className="mind-btn" onClick={() => { setRunning(false); setElapsedSec(0); }}>
                  Azzera
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
