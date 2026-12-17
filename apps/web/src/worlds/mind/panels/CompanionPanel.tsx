import { useEffect, useState } from "react";
import type { MindCompanionMode, MindCompanionResponse, MindEntry } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { askReflectiveCompanion, base, COMPANION_MODES, discreetText, useData } from "../api";

export function CompanionPanel({
  discreet,
  onClose,
}: {
  discreet: boolean;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<MindCompanionMode>("listen");
  const [prompt, setPrompt] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [includeObservatory, setIncludeObservatory] = useState(false);
  const [result, setResult] = useState<MindCompanionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shared = useData<WorldPage<MindEntry>>(`${base}/entries?shared=true&limit=25`);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleEntry = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 6)));
  };

  const handleAsk = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await askReflectiveCompanion({
        mode,
        prompt: prompt.trim(),
        entryIds: selectedIds,
        includeObservatory,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Richiesta a JARVIS non riuscita.");
    } finally {
      setLoading(false);
    }
  };

  const sharedItems = shared.data?.items ?? [];

  return (
    <div
      className="mind-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="JARVIS Reflective Companion"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="mind-drawer">
        <div className="mind-drawer__head">
          <div>
            <p className="mind-eyebrow">JARVIS · RIFLESSIONE</p>
            <h2 className="mind-card-title">Reflective Companion</h2>
          </div>
          <button type="button" className="mind-icon-close" onClick={onClose} aria-label="Chiudi JARVIS">✕</button>
        </div>

        <p className="mind-calm-empty">
          Interviene solo quando lo chiedi tu. Non accede automaticamente alle tue annotazioni, non formula diagnosi e non è un terapeuta.
        </p>

        <div className="mind-chips" role="radiogroup" aria-label="Modalità di ascolto">
          {COMPANION_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              className={`mind-chip ${mode === m.id ? "mind-chip--on" : ""}`}
              onClick={() => setMode(m.id)}
              title={m.description}
            >
              {m.label}
            </button>
          ))}
        </div>

        <p className="mind-calm-empty" style={{ marginTop: "-0.35rem" }}>
          {COMPANION_MODES.find((m) => m.id === mode)?.description}
        </p>

        <label className="mind-field-block">
          <span className="mind-field-caption">Cosa desideri portare in riflessione?</span>
          <textarea
            className="mind-textarea"
            rows={4}
            placeholder="Scrivi un pensiero, una domanda o un momento che vuoi chiarire…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <label className="mind-check">
          <input type="checkbox" checked={includeObservatory} onChange={(e) => setIncludeObservatory(e.target.checked)} />
          <span>Includi solo le annotazioni dell&apos;Observatory esplicitamente autorizzate</span>
        </label>

        {sharedItems.length > 0 && (
          <div className="mind-drawer__card">
            <span className="mind-field-caption">Note d&apos;archivio autorizzate ({sharedItems.length})</span>
            <div className="mind-chips">
              {sharedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mind-chip ${selectedIds.includes(item.id) ? "mind-chip--on" : ""}`}
                  onClick={() => toggleEntry(item.id)}
                >
                  {selectedIds.includes(item.id) ? "✓ " : ""}
                  {discreetText(item.title || "Nota riservata", discreet, "Nota riservata")}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <div className="mind-notice mind-notice--soft" role="alert">{error}</div>}

        <button
          type="button"
          className="mind-btn mind-btn--primary"
          disabled={loading || (!prompt.trim() && selectedIds.length === 0 && !includeObservatory)}
          onClick={() => void handleAsk()}
        >
          {loading ? "Riflessione in corso…" : `Chiedi a JARVIS (${mode})`}
        </button>

        {result && (
          <div className={result.safetyNotice ? "mind-notice mind-notice--soft mind-stack" : "mind-drawer__card"} role="status">
            <strong className="mind-drawer__label">
              {result.safetyNotice ? "Supporto e attenzione" : `JARVIS · ${result.mode}`}
            </strong>
            <p className="mind-companion__reply">{result.response}</p>
            {result.questions.length > 0 && (
              <div className="mind-stack" style={{ gap: "0.35rem" }}>
                <span className="mind-field-caption">Domande aperte (facoltative)</span>
                <ul className="mind-companion__list">
                  {result.questions.map((q, idx) => <li key={idx}>{q}</li>)}
                </ul>
              </div>
            )}
            <p className="mind-companion__disclaimer">{result.disclaimer}</p>
          </div>
        )}
      </div>
    </div>
  );
}
