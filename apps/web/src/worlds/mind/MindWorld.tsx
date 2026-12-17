import { lazy, Suspense, useState } from "react";
import type { MindOverview, MindVaultSettings } from "@the-plan/contracts/world-mind";
import type { WorldProps } from "../registry";
import { base, href, mutate, useData } from "./api";
import { MindPalace } from "./portal/MindPalace";
import "./mind.css";

const ObservatoryRoom = lazy(() => import("./rooms/ObservatoryRoom").then((m) => ({ default: m.ObservatoryRoom })));
const QuietRoom = lazy(() => import("./rooms/QuietRoom").then((m) => ({ default: m.QuietRoom })));
const VaultPanel = lazy(() => import("./panels/VaultPanel").then((m) => ({ default: m.VaultPanel })));
const CompanionPanel = lazy(() => import("./panels/CompanionPanel").then((m) => ({ default: m.CompanionPanel })));

export default function MindWorld({ path }: WorldProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const overview = useData<MindOverview>(`${base}/overview?_r=${reloadKey}`);

  const [discreetOverride, setDiscreetOverride] = useState<boolean | null>(null);
  const [showVault, setShowVault] = useState(false);
  const [showCompanion, setShowCompanion] = useState(false);

  // Optional local UI lock (session curtain only; honest non-cryptographic UI lock)
  const [unlockedSession, setUnlockedSession] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const discreet = discreetOverride ?? (overview.data?.vault.discreetModeDefault ?? false);
  const section = path.split("/")[0] ?? "";
  const refreshOverview = () => setReloadKey((k) => k + 1);

  const navigate = (nextPath: string) => {
    window.location.hash = href(nextPath);
  };

  const handleSettingsChanged = (settings: MindVaultSettings) => {
    setDiscreetOverride(settings.discreetModeDefault);
    refreshOverview();
  };

  const handleUnlock = async () => {
    setPinError(null);
    try {
      await mutate(`${base}/vault/unlock`, { method: "POST", body: { pin: pinInput } });
      setUnlockedSession(true);
      setPinInput("");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "PIN locale non valido.");
    }
  };

  const isLocked = Boolean(overview.data?.vault.uiLockEnabled && overview.data?.vault.hasPin && !unlockedSession);

  return (
    <main className="mind-root" data-mind-section={section || "sanctuary"}>
      {/* Silent, borderless floating Whisper Controls — zero heavy second top bar */}
      <div className="mind-whispers" role="region" aria-label="Controlli silenziosi di THE MIND">
        <button
          type="button"
          className={`mind-whisper ${discreet ? "mind-whisper--on" : ""}`}
          aria-pressed={discreet}
          onClick={() => setDiscreetOverride(!discreet)}
          title={discreet ? "Disattiva modalità discreta" : "Attiva modalità discreta"}
        >
          <span aria-hidden="true">◐</span> Discreto
        </button>
        <button
          type="button"
          className="mind-whisper"
          onClick={() => setShowVault(true)}
        >
          Vault
        </button>
        <button
          type="button"
          className="mind-whisper mind-whisper--accent"
          onClick={() => setShowCompanion(true)}
        >
          JARVIS
        </button>
      </div>

      {overview.error && (
        <div className="mind-notice mind-notice--soft" role="alert">
          Connessione al database temporaneamente non disponibile. Puoi restare in Quiet Room o riprovare tra poco.
        </div>
      )}

      {isLocked ? (
        <section className="mind-lock" aria-label="Blocco locale di THE MIND">
          <p className="mind-eyebrow">Inner Vault · Blocco locale</p>
          <h1 id="page-title" tabIndex={-1} className="mind-title">THE MIND è riservato</h1>
          <p className="mind-subtitle">
            Inserisci il tuo PIN locale per aprire la sessione visiva.
          </p>
          {pinError && <div className="mind-notice mind-notice--soft" role="alert">{pinError}</div>}
          <input
            className="mind-input"
            type="password"
            placeholder="PIN locale…"
            aria-label="Inserisci PIN locale"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void handleUnlock(); }}
          />
          <button type="button" className="mind-btn mind-btn--primary" onClick={() => void handleUnlock()}>
            Sblocca
          </button>
        </section>
      ) : (
        <Suspense fallback={<div className="world-shell__state" role="status">Apertura spazio…</div>}>
          {section === "observatory" ? (
            <ObservatoryRoom discreet={discreet} onMutated={refreshOverview} />
          ) : section === "quiet" ? (
            <QuietRoom />
          ) : (
            <MindPalace overview={overview.data ?? null} discreet={discreet} onNavigate={navigate} />
          )}
        </Suspense>
      )}

      {showVault && (
        <Suspense fallback={null}>
          <VaultPanel onClose={() => setShowVault(false)} onSettingsChanged={handleSettingsChanged} />
        </Suspense>
      )}

      {showCompanion && (
        <Suspense fallback={null}>
          <CompanionPanel discreet={discreet} onClose={() => setShowCompanion(false)} />
        </Suspense>
      )}
    </main>
  );
}
