import { useState } from "react";
import type { MindCompanionMode, MindCompanionResponse, MindEntry } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { askReflectiveCompanion, base, COMPANION_MODES, discreetText, ROOM_LABELS, useData } from "../api";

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
  const [result, setResult] = useState<MindCompanionResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only explicitly shared entries are selectable for Reflective Companion
  const shared = useData<WorldPage<MindEntry>>(`${base}/entries?shared=true&limit=25`);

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
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Richiesta a JARVIS Reflective Companion non riuscita.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mind-drawer-backdrop" role="dialog" aria-modal="true" aria-label="JARVIS Reflective Companion" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mind-drawer">
        <div className="mind-row" style={{ justifyContent: "space-between" }}>
          <div>
            <div className="mind-eyebrow">Unico JARVIS · Modalità Riflessiva</div>
            <h2 className="mind-title" style={{ fontSize: "1.35rem" }}>Reflective Companion</h2>
          </div>
          <button type="button" className="mind-btn" onClick={onClose}>Chiudi</button>
        </div>

        <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.84rem" }}>
          Interviene solo quando lo chiedi tu. Non legge il diario in automatico, non formula diagnosi e non è un terapeuta.
        </p>

        <div className="mind-chips" role="radiogroup" aria-label="Modalità di JARVIS Reflective Companion">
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
        <div style={{ fontSize: "0.8rem", color: "var(--mind-silver)" }}>
          {COMPANION_MODES.find((m) => m.id === mode)?.description}
        </div>

        <label className="mind-label">
          Cosa desideri portare in riflessione?
          <textarea
            className="mind-textarea"
            rows={4}
            placeholder="Scrivi un pensiero, una domanda o un dubbio…"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <div className="mind-panel--subtle mind-stack" style={{ gap: "0.45rem" }}>
          <span style={{ fontSize: "0.8rem", color: "var(--mind-silver)" }}>
            Voci esplicitamente condivise con JARVIS ({shared.data?.items.length ?? 0})
          </span>
          {!shared.data || shared.data.items.length === 0 ? (
            <span style={{ fontSize: "0.78rem", color: "var(--world-muted)" }}>
              Nessuna voce è condivisa (tutte restano private). Puoi comunque riflettere usando solo il messaggio qui sopra.
            </span>
          ) : (
            <div className="mind-chips">
              {shared.data.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mind-chip ${selectedIds.includes(item.id) ? "mind-chip--on" : ""}`}
                  onClick={() => toggleEntry(item.id)}
                >
                  {selectedIds.includes(item.id) ? "✓ " : ""}
                  {discreetText(item.title || "(Senza titolo)", discreet, "Voce condivisa")} ({ROOM_LABELS[item.room]})
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <div className="mind-alert" role="alert">{error}</div>}

        <button
          type="button"
          className="mind-btn mind-btn--primary"
          disabled={loading || (!prompt.trim() && selectedIds.length === 0)}
          onClick={() => void handleAsk()}
        >
          {loading ? "Riflessione in corso…" : `Chiedi a JARVIS (${mode})`}
        </button>

        {result && (
          <div className={result.safetyNotice ? "mind-alert mind-stack" : "mind-panel--subtle mind-stack"} role="status">
            <strong>{result.safetyNotice ? "Avviso di supporto e sicurezza" : `JARVIS · ${result.mode}`}</strong>
            <p style={{ margin: 0, lineHeight: 1.55, fontSize: "0.9rem" }}>{result.response}</p>
            {result.questions.length > 0 && (
              <div>
                <div style={{ fontSize: "0.78rem", color: "var(--mind-silver)", marginBottom: "0.3rem" }}>Domande aperte (facoltative):</div>
                <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.86rem", lineHeight: 1.5 }}>
                  {result.questions.map((q, idx) => <li key={idx}>{q}</li>)}
                </ul>
              </div>
            )}
            {result.suggestedLinks.length > 0 && (
              <div>
                <div style={{ fontSize: "0.78rem", color: "var(--mind-silver)", marginBottom: "0.3rem" }}>Collegamenti da valutare manualmente:</div>
                <ul style={{ margin: 0, paddingLeft: "1.1rem", fontSize: "0.82rem" }}>
                  {result.suggestedLinks.map((s, idx) => <li key={idx}>{s.reason}</li>)}
                </ul>
              </div>
            )}
            <div style={{ fontSize: "0.74rem", color: "var(--world-muted)" }}>{result.disclaimer}</div>
          </div>
        )}
      </div>
    </div>
  );
}
