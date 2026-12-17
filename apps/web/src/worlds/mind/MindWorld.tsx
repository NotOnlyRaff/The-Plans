import { lazy, Suspense, useState } from "react";
import type { MindOverview, MindVaultSettings } from "@the-plan/contracts/world-mind";
import type { WorldProps } from "../registry";
import { base, href, mutate, useData } from "./api";
import { MindPalace } from "./portal/MindPalace";
import "./mind.css";

const ObservatoryRoom = lazy(() => import("./rooms/ObservatoryRoom").then((m) => ({ default: m.ObservatoryRoom })));
const MirrorRoom = lazy(() => import("./rooms/MirrorRoom").then((m) => ({ default: m.MirrorRoom })));
const JournalRoom = lazy(() => import("./rooms/JournalRoom").then((m) => ({ default: m.JournalRoom })));
const ThoughtUniverseRoom = lazy(() => import("./rooms/ThoughtUniverseRoom").then((m) => ({ default: m.ThoughtUniverseRoom })));
const PhilosophyRoom = lazy(() => import("./rooms/PhilosophyRoom").then((m) => ({ default: m.PhilosophyRoom })));
const MemoryPalaceRoom = lazy(() => import("./rooms/MemoryPalaceRoom").then((m) => ({ default: m.MemoryPalaceRoom })));
const QuietRoom = lazy(() => import("./rooms/QuietRoom").then((m) => ({ default: m.QuietRoom })));
const ConnectionRoom = lazy(() => import("./rooms/ConnectionRoom").then((m) => ({ default: m.ConnectionRoom })));
const VaultPanel = lazy(() => import("./panels/VaultPanel").then((m) => ({ default: m.VaultPanel })));
const CompanionPanel = lazy(() => import("./panels/CompanionPanel").then((m) => ({ default: m.CompanionPanel })));

export default function MindWorld({ path, query }: WorldProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const overview = useData<MindOverview>(`${base}/overview?_r=${reloadKey}`);

  const [discreetOverride, setDiscreetOverride] = useState<boolean | null>(null);
  const [hidePreviewsOverride, setHidePreviewsOverride] = useState<boolean | null>(null);
  const [showVault, setShowVault] = useState(false);
  const [showCompanion, setShowCompanion] = useState(false);

  // Optional local UI lock (session curtain only; honest non-cryptographic UI lock)
  const [unlockedSession, setUnlockedSession] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const discreet = discreetOverride ?? (overview.data?.vault.discreetModeDefault ?? false);
  const hidePreviews = hidePreviewsOverride ?? (overview.data?.vault.hidePreviews ?? true);

  const section = path.split("/")[0] ?? "";
  const refreshOverview = () => setReloadKey((k) => k + 1);

  const navigate = (nextPath: string) => {
    window.location.hash = href(nextPath);
  };

  const handleSettingsChanged = (settings: MindVaultSettings) => {
    setHidePreviewsOverride(settings.hidePreviews);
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
    <div className="mind-root">
      {/* Compact contemplative bar with immediate Discreet Mode, Quick Access, Inner Vault & JARVIS */}
      <header className="mind-topbar" aria-label="Controlli rapidi di THE MIND">
        <div className="mind-topbar__group">
          {section !== "" && (
            <a className="mind-btn" href={href("")}>← Mind Palace</a>
          )}
          <span className="mind-motto">Understand yourself, without feeling the need to optimize yourself.</span>
        </div>

        <div className="mind-topbar__group">
          <button
            type="button"
            className={`mind-btn ${discreet ? "mind-btn--active" : ""}`}
            aria-pressed={discreet}
            onClick={() => setDiscreetOverride(!discreet)}
          >
            {discreet ? "Modalità discreta: attiva" : "Modalità discreta"}
          </button>
          <button type="button" className="mind-btn" onClick={() => setShowVault(true)}>
            Inner Vault
          </button>
          <button type="button" className="mind-btn mind-btn--primary" onClick={() => setShowCompanion(true)}>
            JARVIS Reflective
          </button>
        </div>
      </header>

      {overview.error && (
        <div className="mind-alert" role="alert">
          Connessione al database temporaneamente non disponibile: {overview.error}. Puoi comunque restare nella Quiet Room o ritentare senza perdere le bozze aperte.
        </div>
      )}

      {isLocked ? (
        <section className="mind-panel mind-stack" style={{ maxWidth: 440, margin: "2rem auto", textAlign: "center" }} aria-label="Blocco locale di THE MIND">
          <div className="mind-eyebrow">Inner Vault · Blocco interfaccia locale</div>
          <h1 className="mind-title">THE MIND è protetto</h1>
          <p className="mind-subtitle" style={{ margin: "0 auto" }}>
            Inserisci il tuo PIN locale per aprire la sessione visiva.
          </p>
          {pinError && <div className="mind-alert" role="alert">{pinError}</div>}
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
            Sblocca interfaccia
          </button>
        </section>
      ) : (
        <Suspense fallback={<div className="world-shell__state">Apertura stanza…</div>}>
          {section === "" && (
            <MindPalace overview={overview.data ?? null} discreet={discreet} onNavigate={navigate} />
          )}
          {section === "observatory" && (
            <ObservatoryRoom discreet={discreet} onMutated={refreshOverview} />
          )}
          {section === "mirror" && (
            <MirrorRoom discreet={discreet} hidePreviews={hidePreviews} onMutated={refreshOverview} />
          )}
          {section === "journal" && (
            <JournalRoom
              discreet={discreet}
              hidePreviews={hidePreviews}
              initialNew={query.get("new") === "1"}
              initialId={query.get("id") ?? undefined}
              onMutated={refreshOverview}
            />
          )}
          {section === "universe" && (
            <ThoughtUniverseRoom
              discreet={discreet}
              hidePreviews={hidePreviews}
              initialId={query.get("id") ?? undefined}
              onMutated={refreshOverview}
            />
          )}
          {section === "philosophy" && (
            <PhilosophyRoom discreet={discreet} hidePreviews={hidePreviews} onMutated={refreshOverview} />
          )}
          {section === "memory" && (
            <MemoryPalaceRoom discreet={discreet} hidePreviews={hidePreviews} onMutated={refreshOverview} />
          )}
          {section === "quiet" && (
            <QuietRoom discreet={discreet} onMutated={refreshOverview} />
          )}
          {section === "connection" && (
            <ConnectionRoom discreet={discreet} hidePreviews={hidePreviews} onMutated={refreshOverview} />
          )}
          {![ "", "observatory", "mirror", "journal", "universe", "philosophy", "memory", "quiet", "connection" ].includes(section) && (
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
    </div>
  );
}
