import { useState } from "react";
import type { MindCheckin, MindObservatoryReport } from "@the-plan/contracts/world-mind";
import {
  base,
  buildSmoothAreaPath,
  buildSmoothWavePath,
  discreetText,
  formatMindDate,
  formatShortDay,
  href,
  mutate,
  OBSERVATORY_EMOTIONS,
  useData,
  type WavePoint,
} from "../api";

interface DimSpec {
  key: "energy" | "sleepQuality" | "mentalLoad" | "stress" | "focus" | "rest" | "motivation";
  label: string;
  accent: string;
  levels: readonly [string, string, string, string, string];
}

const PRIMARY_DIMENSIONS: readonly DimSpec[] = [
  { key: "energy", label: "Energia percepita", accent: "#9bb8ff", levels: ["Molto bassa", "Bassa", "Equilibrata", "Buona", "Piena"] },
  { key: "sleepQuality", label: "Qualità del sonno", accent: "#8ddbc9", levels: ["Agitato", "Leggero", "Discreto", "Ristoratore", "Profondo"] },
  { key: "mentalLoad", label: "Carico mentale", accent: "#b7a3f7", levels: ["Quieto", "Leggero", "Presente", "Denso", "Intenso"] },
];

const SECONDARY_DIMENSIONS: readonly DimSpec[] = [
  { key: "stress", label: "Stress percepito", accent: "#c7a4e8", levels: ["Assente", "Lieve", "Moderato", "Teso", "Elevato"] },
  { key: "focus", label: "Concentrazione", accent: "#9bb8ff", levels: ["Dispersa", "Sottile", "Stabile", "Nitida", "Profonda"] },
  { key: "rest", label: "Riposo", accent: "#8ddbc9", levels: ["Scarso", "Parziale", "Sufficiente", "Buono", "Rigenerante"] },
  { key: "motivation", label: "Motivazione", accent: "#a8c7fa", levels: ["Spenta", "Timida", "Serena", "Viva", "Ispirata"] },
];

type DimKey = DimSpec["key"];

const METRIC_ACCENTS: Record<string, string> = {
  energy: "#9bb8ff",
  sleepQuality: "#8ddbc9",
  mentalLoad: "#b7a3f7",
  stress: "#c7a4e8",
  focus: "#9bb8ff",
  rest: "#8ddbc9",
  motivation: "#a8c7fa",
};

const emptyScores = (): Record<DimKey, number | null> => ({
  energy: null,
  sleepQuality: null,
  mentalLoad: null,
  stress: null,
  focus: null,
  rest: null,
  motivation: null,
});

function DimensionSelector({
  spec,
  value,
  onChange,
}: {
  spec: DimSpec;
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const activeText = value ? spec.levels[value - 1] : "Non indicato";
  return (
    <div className="mind-dim">
      <div className="mind-dim__head">
        <span className="mind-dim__label">{spec.label}</span>
        <span className="mind-dim__value" style={{ color: value ? spec.accent : undefined }}>
          {activeText}
        </span>
      </div>
      <div className="mind-dim__dots" role="group" aria-label={spec.label}>
        {[1, 2, 3, 4, 5].map((level) => {
          const selected = value === level;
          const filled = value !== null && level <= value;
          return (
            <button
              key={level}
              type="button"
              className={`mind-dim__orb ${filled ? "is-filled" : ""} ${selected ? "is-selected" : ""}`}
              style={{ "--dim-accent": spec.accent } as React.CSSProperties}
              aria-label={`${spec.label}: ${spec.levels[level - 1]} (${level} su 5)`}
              aria-pressed={selected}
              title={`${spec.levels[level - 1]} — clicca di nuovo per svuotare`}
              onClick={() => onChange(selected ? null : level)}
            >
              <span className="mind-dim__orb-core" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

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

  const [composerOpen, setComposerOpen] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingVersion, setEditingVersion] = useState<number>(1);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [customEmotion, setCustomEmotion] = useState("");
  const [scores, setScores] = useState<Record<DimKey, number | null>>(emptyScores);
  const [contextNote, setContextNote] = useState("");
  const [shareWithJarvis, setShareWithJarvis] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setEditingVersion(1);
    setEmotions([]);
    setCustomEmotion("");
    setScores(emptyScores());
    setContextNote("");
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
    setComposerOpen(true);
    setEditingId(c.id);
    setEditingVersion(c.version);
    setEmotions(c.emotions);
    setScores({
      energy: c.energy,
      sleepQuality: c.sleepQuality,
      mentalLoad: c.mentalLoad,
      stress: c.stress,
      focus: c.focus,
      rest: c.rest,
      motivation: c.motivation,
    });
    setContextNote(c.contextNote);
    setShareWithJarvis(c.shareWithJarvis);
    setNotice(null);
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        emotions,
        ...scores,
        contextNote,
        entryId: null,
        shareWithJarvis,
      };
      if (editingId) {
        await mutate(`${base}/checkins/${editingId}`, { method: "PATCH", body: { ...payload, expectedVersion: editingVersion } });
        setNotice("Momento aggiornato con cura.");
      } else {
        await mutate(`${base}/checkins`, { method: "POST", body: payload });
        setNotice("Momento di ascolto registrato.");
      }
      resetForm();
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await mutate(`${base}/checkins/${id}`, { method: "DELETE" });
      if (editingId === id) resetForm();
      setConfirmDeleteId(null);
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
    }
  };

  // Build smooth lunar wave coordinates (chronological, up to last 14 entries)
  const chrono = [...(report.data?.checkins ?? [])].reverse().slice(-14);
  const chartLeft = 36;
  const chartWidth = 516;
  const chartBaseY = 148;
  const chartTopY = 24;
  const levelY = (v: number) => chartBaseY - ((v - 1) / 4) * (chartBaseY - chartTopY);

  const seriesPoints = (key: "energy" | "sleepQuality" | "mentalLoad"): WavePoint[] => {
    const stepX = chrono.length > 1 ? chartWidth / (chrono.length - 1) : 0;
    return chrono
      .map((c, idx) => ({ v: c[key], idx }))
      .filter((p): p is { v: number; idx: number } => typeof p.v === "number")
      .map((p) => ({
        x: Math.round((chartLeft + p.idx * stepX) * 10) / 10,
        y: Math.round(levelY(p.v) * 10) / 10,
      }));
  };

  const energyPts = seriesPoints("energy");
  const sleepPts = seriesPoints("sleepQuality");
  const loadPts = seriesPoints("mentalLoad");

  const energyWave = buildSmoothWavePath(energyPts, chartTopY - 4, chartBaseY);
  const energyArea = buildSmoothAreaPath(energyPts, chartBaseY, chartTopY - 4);
  const sleepWave = buildSmoothWavePath(sleepPts, chartTopY - 4, chartBaseY);
  const sleepArea = buildSmoothAreaPath(sleepPts, chartBaseY, chartTopY - 4);
  const loadWave = buildSmoothWavePath(loadPts, chartTopY - 4, chartBaseY);
  const loadArea = buildSmoothAreaPath(loadPts, chartBaseY, chartTopY - 4);

  const hasWaves = Boolean(energyWave || sleepWave || loadWave);

  return (
    <section className="mind-obs" aria-label="The Observatory">
      <header className="mind-obs__header">
        <div>
          <p className="mind-eyebrow">THE MIND · OBSERVATORY</p>
          <h1 id="page-title" tabIndex={-1} className="mind-title">The Observatory</h1>
          <p className="mind-subtitle">
            Ascolta il tuo equilibrio con gentilezza. Ogni annotazione è facoltativa, riservata e libera da giudizi.
          </p>
        </div>

        <div className="mind-obs__head-actions">
          <div className="mind-period" role="group" aria-label="Periodo osservato">
            {[7, 14, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                className={`mind-period__btn ${days === d ? "is-active" : ""}`}
                aria-pressed={days === d}
                onClick={() => setDays(d)}
              >
                {d}g
              </button>
            ))}
          </div>
          <a className="mind-btn mind-btn--gentle" href={href("missioni", { task: "new" })}>
            + Crea una Missione per il tuo equilibrio
          </a>
        </div>
      </header>

      {notice && <div className="mind-notice" role="status">{notice}</div>}
      {(error || report.error) && <div className="mind-notice mind-notice--soft" role="alert">{error || report.error}</div>}

      <div className="mind-obs__layout">
        {/* Left: Calm, Unhurried Check-in ("Momento di ascolto") */}
        <section className="mind-glass mind-checkin" aria-label="Momento di ascolto">
          <div className="mind-checkin__head">
            <div>
              <p className="mind-eyebrow">{editingId ? "MODIFICA" : "ASCOLTO VOLONTARIO"}</p>
              <h2 className="mind-card-title">{editingId ? "Aggiorna questo momento" : "Momento di ascolto"}</h2>
            </div>
            <div className="mind-row">
              {editingId && (
                <button type="button" className="mind-btn mind-btn--ghost" onClick={resetForm}>Annulla</button>
              )}
              <button
                type="button"
                className="mind-btn mind-btn--ghost"
                aria-expanded={composerOpen}
                onClick={() => setComposerOpen((open) => !open)}
              >
                {composerOpen ? "Riduci" : "Apri"}
              </button>
            </div>
          </div>

          {composerOpen && (
            <div className="mind-checkin__body">
              <div className="mind-field-block">
                <span className="mind-field-caption">Emozioni percepite</span>
                <div className="mind-chips">
                  {OBSERVATORY_EMOTIONS.map((emo) => (
                    <button
                      key={emo}
                      type="button"
                      className={`mind-chip ${emotions.includes(emo) ? "mind-chip--on" : ""}`}
                      aria-pressed={emotions.includes(emo)}
                      onClick={() => toggleEmotion(emo)}
                    >
                      {emo}
                    </button>
                  ))}
                  {emotions
                    .filter((emo) => !OBSERVATORY_EMOTIONS.includes(emo))
                    .map((emo) => (
                      <button
                        key={emo}
                        type="button"
                        className="mind-chip mind-chip--on"
                        aria-pressed={true}
                        onClick={() => toggleEmotion(emo)}
                      >
                        {emo} ×
                      </button>
                    ))}
                </div>
                <div className="mind-inline-add">
                  <input
                    className="mind-input"
                    placeholder="Aggiungi una tua sfumatura emotiva…"
                    aria-label="Altra parola emotiva"
                    value={customEmotion}
                    onChange={(e) => setCustomEmotion(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomEmotion(); } }}
                  />
                  <button type="button" className="mind-btn mind-btn--ghost" disabled={!customEmotion.trim()} onClick={addCustomEmotion}>
                    Aggiungi
                  </button>
                </div>
              </div>

              <div className="mind-field-block">
                <span className="mind-field-caption">Percezioni primarie (tocca di nuovo per lasciare vuoto)</span>
                <div className="mind-dims">
                  {PRIMARY_DIMENSIONS.map((spec) => (
                    <DimensionSelector
                      key={spec.key}
                      spec={spec}
                      value={scores[spec.key]}
                      onChange={(next) => setScores((prev) => ({ ...prev, [spec.key]: next }))}
                    />
                  ))}
                </div>
              </div>

              <details className="mind-nuances">
                <summary>Altre sfumature</summary>
                <div className="mind-nuances__body">
                  <div className="mind-dims">
                    {SECONDARY_DIMENSIONS.map((spec) => (
                      <DimensionSelector
                        key={spec.key}
                        spec={spec}
                        value={scores[spec.key]}
                        onChange={(next) => setScores((prev) => ({ ...prev, [spec.key]: next }))}
                      />
                    ))}
                  </div>

                  <label className="mind-check">
                    <input type="checkbox" checked={shareWithJarvis} onChange={(e) => setShareWithJarvis(e.target.checked)} />
                    <span>Autorizza JARVIS su questo check-in (privato di default)</span>
                  </label>
                </div>
              </details>

              <label className="mind-field-block">
                <span className="mind-field-caption">Cosa c&apos;è intorno a questo momento? (facoltativo)</span>
                <textarea
                  className="mind-textarea"
                  rows={3}
                  placeholder={discreet ? "Modalità discreta attiva." : "Un pensiero breve, il ritmo della giornata, un dettaglio che ti ha colpito…"}
                  value={discreet ? "" : contextNote}
                  disabled={discreet}
                  onChange={(e) => setContextNote(e.target.value)}
                />
              </label>

              <button
                type="button"
                className="mind-btn mind-btn--primary mind-checkin__submit"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                {saving ? "Salvataggio…" : editingId ? "Aggiorna momento" : "Registra momento"}
              </button>
            </div>
          )}
        </section>

        {/* Right: Smooth Lunar Waves, Horizontal Balance Meters & Calm History */}
        <div className="mind-obs__insights">
          {/* Onde Lunari */}
          <section className="mind-glass mind-stack" aria-label="Onde lunari nel periodo">
            <div className="mind-card-head">
              <div>
                <p className="mind-eyebrow">ONDE LUNARI · {days} GIORNI</p>
                <h2 className="mind-card-title">Andamento del periodo</h2>
              </div>
              <span className="mind-badge">{report.data?.totalCheckins ?? 0} momenti</span>
            </div>

            {hasWaves ? (
              <div className="mind-wave-box">
                <svg
                  className="mind-wave-svg"
                  viewBox="0 0 580 182"
                  role="img"
                  aria-label="Grafico ad onde morbide di energia, sonno e carico mentale"
                >
                  <defs>
                    <linearGradient id="mindWaveEnergy" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9bb8ff" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#9bb8ff" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="mindWaveSleep" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#8ddbc9" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#8ddbc9" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="mindWaveLoad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#b7a3f7" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#b7a3f7" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {[1, 2, 3, 4, 5].map((level) => {
                    const y = Math.round(levelY(level));
                    return (
                      <g key={level}>
                        <line x1="34" y1={y} x2="554" y2={y} stroke="rgba(186, 208, 248, 0.08)" strokeWidth="1" />
                        <text x="16" y={y + 3.5} fill="#7e92b5" fontSize="9.5" fontFamily="ui-monospace, Consolas, monospace">
                          {level}
                        </text>
                      </g>
                    );
                  })}

                  {energyArea && <path d={energyArea} fill="url(#mindWaveEnergy)" />}
                  {sleepArea && <path d={sleepArea} fill="url(#mindWaveSleep)" />}
                  {loadArea && <path d={loadArea} fill="url(#mindWaveLoad)" />}

                  {energyWave && <path d={energyWave} fill="none" stroke="#9bb8ff" strokeWidth="2.3" strokeLinecap="round" />}
                  {sleepWave && <path d={sleepWave} fill="none" stroke="#8ddbc9" strokeWidth="2.1" strokeLinecap="round" />}
                  {loadWave && <path d={loadWave} fill="none" stroke="#b7a3f7" strokeWidth="2.1" strokeLinecap="round" />}

                  {energyPts.map((p, idx) => <circle key={`e-${idx}`} cx={p.x} cy={p.y} r="3.2" fill="#070b18" stroke="#9bb8ff" strokeWidth="1.8" />)}
                  {sleepPts.map((p, idx) => <circle key={`s-${idx}`} cx={p.x} cy={p.y} r="3" fill="#070b18" stroke="#8ddbc9" strokeWidth="1.8" />)}
                  {loadPts.map((p, idx) => <circle key={`l-${idx}`} cx={p.x} cy={p.y} r="3" fill="#070b18" stroke="#b7a3f7" strokeWidth="1.8" />)}
                </svg>

                <div className="mind-wave-legend">
                  <span><i style={{ background: "#9bb8ff" }} aria-hidden="true" /> Energia</span>
                  <span><i style={{ background: "#8ddbc9" }} aria-hidden="true" /> Sonno</span>
                  <span><i style={{ background: "#b7a3f7" }} aria-hidden="true" /> Carico mentale</span>
                </div>
              </div>
            ) : (
              <p className="mind-calm-empty">
                Quando avrai registrato almeno due momenti con percezioni, qui emergeranno le tue onde lunari. Nulla viene stimato o inventato.
              </p>
            )}

            {/* Thin Horizontal Balance Bars (replaces rigid 7-box grid) */}
            {report.data && report.data.metrics.length > 0 && (
              <div className="mind-bars" aria-label="Indicatori di equilibrio">
                {report.data.metrics.map((m) => {
                  const pct = m.average !== null ? Math.round((m.average / 5) * 100) : 0;
                  const accent = METRIC_ACCENTS[m.key] ?? "#9bb8ff";
                  return (
                    <div key={m.key} className="mind-bar-row">
                      <div className="mind-bar-row__head">
                        <span className="mind-bar-row__label">{m.label}</span>
                        <span className="mind-bar-row__meta">
                          {m.average !== null ? `${m.average} / 5` : "—"}
                          {m.count > 0 && <small> · {m.count}</small>}
                        </span>
                      </div>
                      <div className="mind-bar-track" aria-hidden="true">
                        <div
                          className="mind-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, color-mix(in srgb, ${accent}, transparent 45%), ${accent})`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Emotions & Descriptive Recurrences */}
          {report.data && (report.data.emotionDistribution.length > 0 || report.data.recurrences.length > 0) && (
            <section className="mind-glass mind-stack" aria-label="Emozioni e ricorrenze">
              {report.data.emotionDistribution.length > 0 && (
                <div className="mind-stack" style={{ gap: "0.55rem" }}>
                  <span className="mind-field-caption">Sfumature annotate</span>
                  <div className="mind-chips">
                    {report.data.emotionDistribution.map((e) => (
                      <span key={e.emotion} className="mind-badge">
                        {discreetText(e.emotion, discreet, "Sfumatura")} · {e.count}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {report.data.recurrences.length > 0 && (
                <div className="mind-recurrences">
                  <span className="mind-field-caption">Osservazioni descrittive</span>
                  <ul>
                    {report.data.recurrences.map((r, i) => (
                      <li key={i}>{discreetText(r, discreet, "Osservazione protetta in modalità discreta.")}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* Optional Cross-World Context */}
          <section className="mind-glass mind-stack" aria-label="Contesto dagli altri mondi">
            <div className="mind-card-head">
              <h2 className="mind-card-title mind-card-title--sm">Contesto dagli altri mondi</h2>
              <span className="mind-badge">{report.data?.crossWorldAuthorized ? "Attivo" : "Facoltativo"}</span>
            </div>
            {!report.data?.crossWorldAuthorized ? (
              <p className="mind-calm-empty">
                THE MIND vive in autonomia. Puoi autorizzare un riepilogo leggero dagli altri mondi dentro <strong>Vault</strong> quando lo desideri.
              </p>
            ) : report.data.crossWorldSignals.length === 0 ? (
              <p className="mind-calm-empty">Nessun segnale recente dagli altri mondi nel periodo osservato.</p>
            ) : (
              <ul className="mind-signals">
                {report.data.crossWorldSignals.map((sig) => (
                  <li key={sig.world}>
                    <span><strong>{sig.label}</strong> · {sig.summary}</span>
                    <span className="mind-badge">{sig.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Airy Check-in History */}
          <section className="mind-glass mind-stack" aria-label="Cronologia annotazioni">
            <div className="mind-card-head">
              <h2 className="mind-card-title mind-card-title--sm">Cronologia annotazioni</h2>
            </div>
            {!report.data || report.data.checkins.length === 0 ? (
              <p className="mind-calm-empty">Ancora nessuna annotazione in questo periodo.</p>
            ) : (
              <ul className="mind-history">
                {report.data.checkins.map((c) => {
                  const summaryPills = [
                    c.energy !== null ? `Energia ${c.energy}/5` : null,
                    c.sleepQuality !== null ? `Sonno ${c.sleepQuality}/5` : null,
                    c.mentalLoad !== null ? `Carico ${c.mentalLoad}/5` : null,
                  ].filter((item): item is string => Boolean(item));
                  return (
                    <li key={c.id} className="mind-history__item">
                      <div className="mind-history__top">
                        <span className="mind-history__date">
                          {formatMindDate(c.recordedAt)} · {formatShortDay(c.recordedAt)}
                        </span>
                        <div className="mind-row">
                          <button type="button" className="mind-btn mind-btn--ghost" onClick={() => loadForEdit(c)}>
                            Modifica
                          </button>
                          {confirmDeleteId === c.id ? (
                            <span className="mind-row">
                              <button type="button" className="mind-btn mind-btn--soft-danger" onClick={() => void handleDelete(c.id)}>
                                Conferma
                              </button>
                              <button type="button" className="mind-btn mind-btn--ghost" onClick={() => setConfirmDeleteId(null)}>
                                Annulla
                              </button>
                            </span>
                          ) : (
                            <button type="button" className="mind-btn mind-btn--ghost" onClick={() => setConfirmDeleteId(c.id)}>
                              Rimuovi
                            </button>
                          )}
                        </div>
                      </div>

                      {(c.emotions.length > 0 || summaryPills.length > 0) && (
                        <div className="mind-chips">
                          {c.emotions.map((e) => (
                            <span key={e} className="mind-badge">{discreetText(e, discreet, "•••")}</span>
                          ))}
                          {!discreet && summaryPills.map((pill) => (
                            <span key={pill} className="mind-badge mind-badge--muted">{pill}</span>
                          ))}
                        </div>
                      )}

                      {c.contextNote && (
                        <p className="mind-history__note">
                          {discreetText(c.contextNote, discreet, "Nota riservata in modalità discreta.")}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
