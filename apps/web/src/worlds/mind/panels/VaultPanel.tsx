import { useState } from "react";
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
      setError(err instanceof Error ? err.message : "Aggiornamento Inner Vault non riuscito.");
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
      setMessage(`Revoca completata: ${res.revokedEntries} voci e ${res.revokedCheckins} check-in riportati a privati, permessi JARVIS mind disattivati.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revoca non riuscita.");
    } finally {
      setSaving(false);
    }
  };

  const data = vault.data;

  return (
    <div className="mind-drawer-backdrop" role="dialog" aria-modal="true" aria-label="Inner Vault e Privacy" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mind-drawer">
        <div className="mind-row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="mind-eyebrow">Privacy by design</div>
            <h2 className="mind-title" style={{ fontSize: "1.35rem" }}>Inner Vault</h2>
          </div>
          <button type="button" className="mind-btn" onClick={onClose}>Chiudi</button>
        </div>

        {error && <div className="mind-alert" role="alert">{error}</div>}
        {message && <div className="mind-info">{message}</div>}
        {vault.loading && !data && <p className="mind-subtitle">Caricamento impostazioni…</p>}

        {data && (
          <>
            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Protezioni dell&apos;interfaccia e condivisione</strong>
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
                  checked={data.hidePreviews}
                  disabled={saving}
                  onChange={(e) => void updateSettings({ hidePreviews: e.target.checked }, "Preferenza anteprime aggiornata.")}
                />
                <span>Nascondi le anteprime sensibili negli elenchi</span>
              </label>
              <label className="mind-check">
                <input
                  type="checkbox"
                  checked={data.allowCrossWorldSignals}
                  disabled={saving}
                  onChange={(e) => void updateSettings({ allowCrossWorldSignals: e.target.checked }, "Preferenza segnali dagli altri mondi aggiornata.")}
                />
                <span>Autorizza The Observatory a leggere riepiloghi dagli altri mondi</span>
              </label>
            </div>

            <div className="mind-panel--subtle mind-stack">
              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Isolamento AI e revoca immediata</strong>
                <span className="mind-badge mind-badge--private">{data.sharedEntryCount} voci · {data.sharedCheckinCount} check-in condivisi</span>
              </div>
              <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.82rem" }}>
                I contenuti di THE MIND nascono privati ed esclusi dal contesto globale di JARVIS. Puoi revocare in un solo gesto tutte le condivisioni e i permessi <code>mind</code>.
              </p>
              <button type="button" className="mind-btn mind-btn--danger" disabled={saving} onClick={() => void handleRevokeAll()}>
                Revoca tutte le condivisioni AI
              </button>
            </div>

            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Blocco locale facoltativo dell&apos;interfaccia</strong>
              <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.8rem" }}>
                Protegge lo schermo con un PIN locale (hash <code>scrypt</code>). Non cifra il database PostgreSQL su disco.
              </p>
              <div className="mind-row">
                <input
                  className="mind-input"
                  style={{ flex: 1 }}
                  type="password"
                  placeholder={data.hasPin ? "Nuovo PIN (4–16 caratteri)…" : "Imposta PIN locale (4–16 caratteri)…"}
                  aria-label="PIN blocco locale"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                />
                <button
                  type="button"
                  className="mind-btn"
                  disabled={saving || newPin.trim().length < 4}
                  onClick={() => void updateSettings({ newPin: newPin.trim(), uiLockEnabled: true }, "Blocco locale dell'interfaccia attivato.")}
                >
                  Salva e attiva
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

            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.9rem" }}>Esportazione personale controllata</strong>
              <label className="mind-check">
                <input type="checkbox" checked={includeArchivedExport} onChange={(e) => setIncludeArchivedExport(e.target.checked)} />
                <span>Includi anche le voci archiviate</span>
              </label>
              <div className="mind-row">
                <a className="mind-btn" href={mindExportUrl("json", includeArchivedExport)} download>Esporta JSON</a>
                <a className="mind-btn" href={mindExportUrl("markdown", includeArchivedExport)} download>Esporta Markdown</a>
              </div>
            </div>

            {/* Honest architectural boundary disclosure */}
            <div className="mind-panel--subtle mind-stack" style={{ fontSize: "0.78rem", color: "var(--world-muted)" }}>
              <strong style={{ color: "var(--mind-lunar)" }}>Trasparenza sui livelli di protezione</strong>
              <div><strong>Modalità discreta:</strong> {data.protections.uiDiscreetMode}</div>
              <div><strong>Blocco interfaccia:</strong> {data.protections.uiLock}</div>
              <div><strong>Controllo accessi:</strong> {data.protections.accessControl}</div>
              <div><strong>Cifratura database/backup:</strong> {data.protections.databaseEncryption}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
