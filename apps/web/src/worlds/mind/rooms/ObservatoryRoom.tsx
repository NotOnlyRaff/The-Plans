import { useState } from "react";
import type { MindCheckin, MindEntry, MindObservatoryReport } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, discreetText, formatMindDate, formatShortDay, mutate, OBSERVATORY_EMOTIONS, useData } from "../api";

const DIMENSIONS = [
  { key: "energy", label: "Energia percepita" },
  { key: "stress", label: "Stress percepito" },
  { key: "sleepQuality", label: "Qualità del sonno" },
  { key: "focus", label: "Concentrazione" },
  { key: "rest", label: "Riposo" },
  { key: "mentalLoad", label: "Carico mentale" },
  { key: "motivation", label: "Motivazione" },
] as const;

type DimKey = (typeof DIMENSIONS)[number]["key"];

export function ObservatoryRoom({
  discreet,
  onMutated,
}: {
  discreet: boolean;
  onMutated: () => void;
}) {
  const [days, setDays] = useState<number>(30);
  const [reloadKey, setReloadKey] = useState(0);
  const report = useData<MindObservatoryReport>(`${base}/observatory?days=${days}&_r=${reloadKey}`);
  const journalPages = useData<WorldPage<MindEntry>>(`${base}/entries?room=journal&limit=30&_r=${reloadKey}`);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number>(1);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [customEmotion, setCustomEmotion] = useState("");
  const [scores, setScores] = useState<Record<DimKey, number | null>>({
    energy: null, stress: null, sleepQuality: null, focus: null, rest: null, mentalLoad: null, motivation: null,
  });
  const [contextNote, setContextNote] = useState("");
  const [entryId, setEntryId] = useState("");
  const [shareWithJarvis, setShareWithJarvis] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setEditingVersion(1);
    setEmotions([]);
    setCustomEmotion("");
    setScores({ energy: null, stress: null, sleepQuality: null, focus: null, rest: null, mentalLoad: null, motivation: null });
    setContextNote("");
    setEntryId("");
    setShareWithJarvis(false);
    setError(null);
  };

  const toggleEmotion = (emo: string) => {
    setEmotions((prev) => (prev.includes(emo) ? prev.filter((x) => x !== emo) : [...prev, emo]));
  };

  const addCustomEmotion = () => {
    const clean = customEmotion.trim();
    if (!clean) return;
    if (!emotions.includes(clean)) setEmotions((prev) => [...prev, clean]);
    setCustomEmotion("");
  };

  const loadForEdit = (c: MindCheckin) => {
    setEditingId(c.id);
    setEditingVersion(c.version);
    setEmotions(c.emotions);
    setScores({
      energy: c.energy, stress: c.stress, sleepQuality: c.sleepQuality,
      focus: c.focus, rest: c.rest, mentalLoad: c.mentalLoad, motivation: c.motivation,
    });
    setContextNote(c.contextNote);
    setEntryId(c.entryId ?? "");
    setShareWithJarvis(c.shareWithJarvis);
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        emotions,
        ...scores,
        contextNote,
        entryId: entryId || null,
        shareWithJarvis,
      };
      if (editingId) {
        await mutate(`${base}/checkins/${editingId}`, { method: "PATCH", body: { ...payload, expectedVersion: editingVersion } });
      } else {
        await mutate(`${base}/checkins`, { method: "POST", body: payload });
      }
      resetForm();
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio check-in non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await mutate(`${base}/checkins/${id}`, { method: "DELETE" });
      if (editingId === id) resetForm();
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
    }
  };

  // Build deterministic SVG trend points (chronological) for energy & mentalLoad when available
  const chrono = [...(report.data?.checkins ?? [])].reverse().slice(-14);
  const buildPath = (key: "energy" | "mentalLoad" | "sleepQuality") => {
    const pts = chrono
      .map((c, idx) => ({ v: c[key], idx }))
      .filter((p): p is { v: number; idx: number } => typeof p.v === "number");
    if (pts.length < 2) return null;
    const stepX = chrono.length > 1 ? 480 / (chrono.length - 1) : 0;
    return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${Math.round(30 + p.idx * stepX)} ${Math.round(135 - (p.v - 1) * 26)}`).join(" ");
  };

  const energyPath = buildPath("energy");
  const loadPath = buildPath("mentalLoad");
  const sleepPath = buildPath("sleepQuality");

  return (
    <section className="mind-stack" aria-label="The Observatory">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Mental Observatory Engine</div>
            <h1 className="mind-title">The Observatory</h1>
            <p className="mind-subtitle">
              Osserva il tuo equilibrio senza giudicarlo. Ogni annotazione è facoltativa, modificabile e descrittiva: nessun voto alla salute mentale, nessuna diagnosi, nessuna streak.
            </p>
          </div>
          <div className="mind-row" role="group" aria-label="Periodo osservato">
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                className={`mind-btn ${days === d ? "mind-btn--active" : ""}`}
                onClick={() => setDays(d)}
              >
                {d} giorni
              </button>
            ))}
          </div>
        </div>

        <div className="mind-split">
          {/* Voluntary Check-in form */}
          <div className="mind-panel--subtle mind-stack">
            <div className="mind-row" style={{ justifyContent: "space-between" }}>
              <strong style={{ color: "var(--mind-lunar)" }}>
                {editingId ? "Modifica annotazione" : "Nuova annotazione volontaria"}
              </strong>
              {editingId && (
                <button type="button" className="mind-btn mind-btn--ghost" onClick={resetForm}>Annulla</button>
              )}
            </div>

            {error && <div className="mind-alert" role="alert">{error}</div>}

            <div>
              <div style={{ fontSize: "0.82rem", color: "var(--mind-silver)", marginBottom: "0.4rem" }}>Emozioni percepite (facoltative)</div>
              <div className="mind-chips">
                {OBSERVATORY_EMOTIONS.map((emo) => (
                  <button
                    key={emo}
                    type="button"
                    className={`mind-chip ${emotions.includes(emo) ? "mind-chip--on" : ""}`}
                    onClick={() => toggleEmotion(emo)}
                  >
                    {emo}
                  </button>
                ))}
              </div>
              <div className="mind-row" style={{ marginTop: "0.5rem" }}>
                <input
                  className="mind-input"
                  style={{ flex: 1 }}
                  placeholder="Altra parola emotiva…"
                  aria-label="Altra parola emotiva"
                  value={customEmotion}
                  onChange={(e) => setCustomEmotion(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomEmotion(); } }}
                />
                <button type="button" className="mind-btn" onClick={addCustomEmotion}>Aggiungi</button>
              </div>
            </div>

            <div className="mind-stack" style={{ gap: "0.5rem" }}>
              <div style={{ fontSize: "0.8rem", color: "var(--world-muted)" }}>Percezioni (1–5, clicca ancora per lasciare vuoto)</div>
              {DIMENSIONS.map(({ key, label }) => (
                <div key={key} className="mind-scale">
                  <span style={{ fontSize: "0.83rem", color: "var(--mind-silver)" }}>{label}</span>
                  <div className="mind-scale__dots" role="group" aria-label={label}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`mind-scale__dot ${scores[key] === n ? "mind-scale__dot--on" : ""}`}
                        aria-pressed={scores[key] === n}
                        onClick={() => setScores((prev) => ({ ...prev, [key]: prev[key] === n ? null : n }))}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <label className="mind-label">
              Contesto testuale (facoltativo)
              <textarea
                className="mind-textarea"
                style={{ minHeight: "4.5rem" }}
                placeholder="Cosa sta accadendo intorno a questo momento?"
                value={discreet ? "" : contextNote}
                disabled={discreet}
                onChange={(e) => setContextNote(e.target.value)}
              />
            </label>

            <label className="mind-label">
              Collega a una pagina del Diario (facoltativo)
              <select className="mind-select" value={entryId} onChange={(e) => setEntryId(e.target.value)}>
                <option value="">Nessuna pagina collegata</option>
                {journalPages.data?.items.map((p) => (
                  <option key={p.id} value={p.id}>{discreetText(p.title || "(Senza titolo)", discreet, "Pagina riservata")}</option>
                ))}
              </select>
            </label>

            <label className="mind-row" style={{ fontSize: "0.82rem", cursor: "pointer" }}>
              <input type="checkbox" checked={shareWithJarvis} onChange={(e) => setShareWithJarvis(e.target.checked)} />
              Autorizza JARVIS su questo check-in (privato di default)
            </label>

            <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleSave()}>
              {saving ? "Salvataggio…" : editingId ? "Aggiorna annotazione" : "Registra annotazione"}
            </button>
          </div>

          {/* Right column: deterministic descriptive charts, distributions, cross-world signals & history */}
          <div className="mind-stack">
            {report.error && <div className="mind-alert" role="alert">{report.error}</div>}

            <div className="mind-panel--subtle mind-stack">
              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <strong style={{ color: "var(--mind-lunar)" }}>Andamento nel periodo ({days} giorni)</strong>
                <span className="mind-badge">{report.data?.totalCheckins ?? 0} annotazioni</span>
              </div>

              {chrono.length >= 2 && (energyPath || loadPath || sleepPath) ? (
                <svg viewBox="0 0 540 160" width="100%" role="img" aria-label="Andamento temporale di energia, sonno e carico mentale">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <g key={level}>
                      <line x1="28" y1={135 - (level - 1) * 26} x2="515" y2={135 - (level - 1) * 26} stroke="rgb(180 198 238 / 12%)" />
                      <text x="14" y={139 - (level - 1) * 26} fill="#9eb1d1" fontSize="9.5">{level}</text>
                    </g>
                  ))}
                  {energyPath && <path d={energyPath} fill="none" stroke="#93c5fd" strokeWidth="2.2" strokeLinecap="round" />}
                  {sleepPath && <path d={sleepPath} fill="none" stroke="#93e4d8" strokeWidth="2" strokeDasharray="4 4" />}
                  {loadPath && <path d={loadPath} fill="none" stroke="#c4b5fd" strokeWidth="2" />}
                  <text x="32" y="154" fill="#93c5fd" fontSize="9.5">— Energia</text>
                  <text x="112" y="154" fill="#93e4d8" fontSize="9.5">- - Sonno</text>
                  <text x="188" y="154" fill="#c4b5fd" fontSize="9.5">— Carico mentale</text>
                </svg>
              ) : (
                <p className="mind-subtitle" style={{ margin: 0 }}>
                  Registra almeno due annotazioni con valori percepiti per visualizzare la curva temporale. I dati mancanti non vengono mai inventati.
                </p>
              )}

              <div className="mind-metrics-grid">
                {report.data?.metrics.map((m) => (
                  <div key={m.key} className="mind-panel--subtle" style={{ padding: "0.65rem 0.8rem" }}>
                    <div style={{ fontSize: "0.78rem", color: "var(--world-muted)" }}>{m.label}</div>
                    <div style={{ fontSize: "1.1rem", fontFamily: "var(--world-serif)", color: "var(--mind-lunar)", marginTop: "0.18rem" }}>
                      {m.average !== null ? `${m.average} / 5` : "—"}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "var(--mind-silver)" }}>
                      {m.count > 0 ? `${m.count} rilevazioni (min ${m.min}, max ${m.max})` : "Nessun dato"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {report.data && report.data.emotionDistribution.length > 0 && (
              <div className="mind-panel--subtle mind-stack">
                <strong style={{ color: "var(--mind-lunar)", fontSize: "0.92rem" }}>Distribuzione delle emozioni annotate</strong>
                <div className="mind-chips">
                  {report.data.emotionDistribution.map((e) => (
                    <span key={e.emotion} className="mind-badge">
                      {discreetText(e.emotion, discreet, "Emozione")} · {e.count}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {report.data && report.data.recurrences.length > 0 && (
              <div className="mind-info">
                <strong>Ricorrenze descrittive osservate</strong>
                <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
                  {report.data.recurrences.map((r, i) => <li key={i}>{discreetText(r, discreet, "Ricorrenza nascosta in modalità discreta.")}</li>)}
                </ul>
              </div>
            )}

            <div className="mind-panel--subtle mind-stack">
              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <strong style={{ color: "var(--mind-lunar)", fontSize: "0.92rem" }}>Contesto dagli altri mondi (facoltativo)</strong>
                <span className="mind-badge">{report.data?.crossWorldAuthorized ? "Autorizzato" : "Disattivato"}</span>
              </div>
              {!report.data?.crossWorldAuthorized ? (
                <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.84rem" }}>
                  THE MIND funziona completamente da solo. Se desideri leggere un riepilogo leggero da Temporal Command, THE BODY, THE ACADEMY, THE BRIEFCASE e Strategic Life Planner, attivalo nell&apos;Inner Vault.
                </p>
              ) : report.data.crossWorldSignals.length === 0 ? (
                <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.84rem" }}>
                  Nessuna attività recente rilevata negli altri mondi nel periodo selezionato.
                </p>
              ) : (
                <div className="mind-list">
                  {report.data.crossWorldSignals.map((sig) => (
                    <div key={sig.world} className="mind-row" style={{ justifyContent: "space-between", fontSize: "0.85rem" }}>
                      <span><strong>{sig.label}</strong> · {sig.summary}</span>
                      <span className="mind-badge">{sig.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Check-in history */}
            <div className="mind-panel--subtle mind-stack">
              <strong style={{ color: "var(--mind-lunar)", fontSize: "0.92rem" }}>Cronologia annotazioni</strong>
              {!report.data || report.data.checkins.length === 0 ? (
                <p className="mind-subtitle" style={{ margin: 0, fontSize: "0.84rem" }}>
                  Nessuna annotazione in questo periodo.
                </p>
              ) : (
                <div className="mind-list">
                  {report.data.checkins.map((c) => (
                    <div key={c.id} className="mind-panel--subtle" style={{ display: "grid", gap: "0.35rem" }}>
                      <div className="mind-row" style={{ justifyContent: "space-between" }}>
                        <span style={{ fontSize: "0.82rem", color: "var(--mind-silver)" }}>
                          {formatMindDate(c.recordedAt)} ({formatShortDay(c.recordedAt)})
                        </span>
                        <div className="mind-row">
                          <button type="button" className="mind-btn mind-btn--ghost" onClick={() => loadForEdit(c)}>Modifica</button>
                          <button type="button" className="mind-btn mind-btn--ghost" onClick={() => void handleDelete(c.id)}>Elimina</button>
                        </div>
                      </div>
                      {c.emotions.length > 0 && (
                        <div className="mind-chips">
                          {c.emotions.map((e) => <span key={e} className="mind-badge">{discreetText(e, discreet, "•••")}</span>)}
                        </div>
                      )}
                      {c.contextNote && (
                        <p className="mind-item__preview" style={{ margin: 0 }}>
                          {discreetText(c.contextNote, discreet, "Nota di contesto riservata.")}
                        </p>
                      )}
                      {c.entryTitle && (
                        <span style={{ fontSize: "0.78rem", color: "var(--world-accent)" }}>
                          Riflessione collegata: {discreetText(c.entryTitle, discreet, "Pagina riservata")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
