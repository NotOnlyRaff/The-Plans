import { useEffect, useState } from "react";
import type { MindVaultSettings } from "@the-plan/contracts/world-mind";
import { base, mindExportUrl, mutate, useData } from "../api";

export function VaultPanel({
  onClose,
  onSettingsChanged,
}: {
  onClose: () => void;
  onSettingsChanged: (settings: MindVaultSettings) => void;
}) {
  const [reloadKey, setReloadKey] = useState(0);
  const vault = useData<MindVaultSettings>(`${base}/vault?_r=${reloadKey}`);

  const [newPin, setNewPin] = useState("");
  const [includeArchivedExport, setIncludeArchivedExport] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const updateSettings = async (patch: Record<string, unknown>, okMsg?: string) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await mutate<MindVaultSettings>(`${base}/vault`, {
        method: "PATCH",
        body: { ...patch, expectedVersion: vault.data?.version },
      });
      setNewPin("");
      setReloadKey((k) => k + 1);
      onSettingsChanged(updated);
      if (okMsg) setMessage(okMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Aggiornamento Vault non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeAll = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await mutate<{ revokedEntries: number; revokedCheckins: number }>(`${base}/vault/revoke-all`, {
        method: "POST",
        body: { revokeJarvisPermissions: true },
      });
      setReloadKey((k) => k + 1);
      setMessage(`Revoca completata: ${res.revokedEntries} voci storiche e ${res.revokedCheckins} annotazioni riportate a private; permessi JARVIS disattivati.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revoca non riuscita.");
    } finally {
      setSaving(false);
    }
  };

  const data = vault.data;

  return (
    <div
      className="mind-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Inner Vault e Privacy"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="mind-drawer">
        <div className="mind-drawer__head">
          <div>
            <p className="mind-eyebrow">PRIVACY BY DESIGN</p>
            <h2 className="mind-card-title">Inner Vault</h2>
          </div>
          <button type="button" className="mind-icon-close" onClick={onClose} aria-label="Chiudi Vault">✕</button>
        </div>

        {error && <div className="mind-notice mind-notice--soft" role="alert">{error}</div>}
        {message && <div className="mind-notice" role="status">{message}</div>}
        {vault.loading && !data && <p className="mind-calm-empty">Caricamento impostazioni…</p>}

        {data && (
          <>
            <div className="mind-drawer__card">
              <strong className="mind-drawer__label">Protezioni e contesto</strong>
              <label className="mind-check">
                <input
                  type="checkbox"
                  checked={data.discreetModeDefault}
                  disabled={saving}
                  onChange={(e) => void updateSettings({ discreetModeDefault: e.target.checked }, "Preferenza modalità discreta aggiornata.")}
                />
                <span>Apri THE MIND in modalità discreta per impostazione predefinita</span>
              </label>
              <label className="mind-check">
                <input
                  type="checkbox"
                  checked={data.allowCrossWorldSignals}
                  disabled={saving}
                  onChange={(e) => void updateSettings({ allowCrossWorldSignals: e.target.checked }, "Preferenza contesto dagli altri mondi aggiornata.")}
                />
                <span>Autorizza The Observatory a leggere riepiloghi leggeri dagli altri mondi</span>
              </label>
            </div>

            <div className="mind-drawer__card">
              <div className="mind-card-head">
                <strong className="mind-drawer__label">Isolamento AI e revoca</strong>
                <span className="mind-badge mind-badge--muted">{data.sharedCheckinCount} annotazioni · {data.sharedEntryCount} archivio</span>
              </div>
              <p className="mind-calm-empty">
                Ogni contenuto di THE MIND nasce privato ed escluso dal contesto globale di JARVIS. Puoi revocare in un solo gesto tutte le condivisioni.
              </p>
              <button type="button" className="mind-btn mind-btn--soft-danger" disabled={saving} onClick={() => void handleRevokeAll()}>
                Revoca tutte le condivisioni AI
              </button>
            </div>

            <div className="mind-drawer__card">
              <strong className="mind-drawer__label">Blocco locale dell&apos;interfaccia</strong>
              <p className="mind-calm-empty">
                Protegge lo schermo con un PIN locale (hash <code>scrypt</code>). Non cifra il database PostgreSQL su disco.
              </p>
              <div className="mind-inline-add">
                <input
                  className="mind-input"
                  type="password"
                  placeholder={data.hasPin ? "Nuovo PIN (4–16 caratteri)…" : "Imposta PIN locale (4–16 caratteri)…"}
                  aria-label="PIN blocco locale"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                />
                <button
                  type="button"
                  className="mind-btn mind-btn--primary"
                  disabled={saving || newPin.trim().length < 4}
                  onClick={() => void updateSettings({ newPin: newPin.trim(), uiLockEnabled: true }, "Blocco locale dell'interfaccia attivato.")}
                >
                  Attiva
                </button>
              </div>
              {data.hasPin && (
                <div className="mind-row">
                  <button
                    type="button"
                    className="mind-btn"
                    disabled={saving}
                    onClick={() => void updateSettings({ uiLockEnabled: !data.uiLockEnabled }, data.uiLockEnabled ? "Blocco UI disattivato." : "Blocco UI attivato.")}
                  >
                    {data.uiLockEnabled ? "Disattiva blocco UI" : "Riattiva blocco UI"}
                  </button>
                  <button
                    type="button"
                    className="mind-btn mind-btn--ghost"
                    disabled={saving}
                    onClick={() => void updateSettings({ clearPin: true }, "PIN locale rimosso.")}
                  >
                    Rimuovi PIN
                  </button>
                </div>
              )}
            </div>

            <div className="mind-drawer__card">
              <strong className="mind-drawer__label">Esportazione personale</strong>
              <label className="mind-check">
                <input type="checkbox" checked={includeArchivedExport} onChange={(e) => setIncludeArchivedExport(e.target.checked)} />
                <span>Includi anche le voci archiviate</span>
              </label>
              <div className="mind-row">
                <a className="mind-btn" href={mindExportUrl("json", includeArchivedExport)} download>Esporta JSON</a>
                <a className="mind-btn" href={mindExportUrl("markdown", includeArchivedExport)} download>Esporta Markdown</a>
              </div>
            </div>

            <div className="mind-drawer__card mind-drawer__disclosure">
              <strong className="mind-drawer__label">Livelli di protezione</strong>
              <div><strong>Modalità discreta:</strong> {data.protections.uiDiscreetMode}</div>
              <div><strong>Blocco interfaccia:</strong> {data.protections.uiLock}</div>
              <div><strong>Controllo accessi:</strong> {data.protections.accessControl}</div>
              <div><strong>Database e backup:</strong> {data.protections.databaseEncryption}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
