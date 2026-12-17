import { useState } from "react";
import type { MindEntry, MindEntryKind, MindExternalTargets, MindSourceKind } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  base,
  discreetPreview,
  discreetText,
  KIND_LABELS,
  mutate,
  parseTagsInput,
  SOURCE_KIND_LABELS,
  useData,
} from "../api";

const PHILOSOPHY_KINDS: MindEntryKind[] = [
  "value", "principle", "quote", "question", "belief", "contradiction", "vision", "dialogue", "idea",
];

/**
 * Sprint 07.F · The Philosophy Room (Inner personal library).
 * Explicitly distinguishes quotes/external sources from original personal reflections,
 * and allows optional manual links to Strategic Life Planner decisions.
 */
export function PhilosophyRoom({
  discreet,
  hidePreviews,
  onMutated,
}: {
  discreet: boolean;
  hidePreviews: boolean;
  onMutated: () => void;
}) {
  const [filterKind, setFilterKind] = useState<MindEntryKind | "all">("all");
  const [reloadKey, setReloadKey] = useState(0);

  const query = new URLSearchParams({ room: "philosophy", limit: "60" });
  if (filterKind !== "all") query.set("kind", filterKind);

  const list = useData<WorldPage<MindEntry>>(`${base}/entries?${query.toString()}&_r=${reloadKey}`);
  const external = useData<MindExternalTargets>(`${base}/external-targets`);

  const [editing, setEditing] = useState<MindEntry | null>(null);
  const [kind, setKind] = useState<MindEntryKind>("value");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sourceKind, setSourceKind] = useState<MindSourceKind>("original");
  const [sourceAttribution, setSourceAttribution] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [inUniverse, setInUniverse] = useState(true);
  const [shareWithJarvis, setShareWithJarvis] = useState(false);
  const [decisionId, setDecisionId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startNew = () => {
    setEditing(null);
    setKind(filterKind === "all" ? "value" : filterKind);
    setTitle("");
    setBody("");
    setSourceKind("original");
    setSourceAttribution("");
    setTagsText("");
    setInUniverse(true);
    setShareWithJarvis(false);
    setDecisionId("");
    setError(null);
  };

  const selectEntry = (e: MindEntry) => {
    setEditing(e);
    setKind(e.kind);
    setTitle(e.title);
    setBody(e.body);
    setSourceKind(e.sourceKind);
    setSourceAttribution(e.sourceAttribution);
    setTagsText(e.tags.join(", "));
    setInUniverse(e.inUniverse);
    setShareWithJarvis(e.shareWithJarvis);
    setDecisionId("");
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        room: "philosophy" as const,
        kind,
        title,
        body,
        sourceKind,
        sourceAttribution,
        tags: parseTagsInput(tagsText),
        inUniverse,
        shareWithJarvis,
      };
      const saved = editing
        ? await mutate<MindEntry>(`${base}/entries/${editing.id}`, { method: "PATCH", body: { ...payload, expectedVersion: editing.version } })
        : await mutate<MindEntry>(`${base}/entries`, { method: "POST", body: payload });

      if (decisionId) {
        await mutate(`${base}/links`, {
          method: "POST",
          body: { sourceEntryId: saved.id, targetKind: "decision", targetExternalId: decisionId, relation: "grounds" },
        }).catch(() => undefined);
      }
      setEditing(saved);
      setDecisionId("");
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mind-stack" aria-label="The Philosophy Room">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Biblioteca interiore</div>
            <h1 className="mind-title">The Philosophy Room</h1>
            <p className="mind-subtitle">
              Valori, principi, citazioni con fonte, domande esistenziali, contraddizioni e visioni della vita. Distingue sempre le citazioni dalle tue riflessioni originali.
            </p>
          </div>
          <button type="button" className="mind-btn mind-btn--primary" onClick={startNew}>+ Nuova voce</button>
        </div>

        <div className="mind-chips" style={{ marginBottom: "0.9rem" }}>
          <button type="button" className={`mind-chip ${filterKind === "all" ? "mind-chip--on" : ""}`} onClick={() => setFilterKind("all")}>Tutti</button>
          {PHILOSOPHY_KINDS.map((k) => (
            <button key={k} type="button" className={`mind-chip ${filterKind === k ? "mind-chip--on" : ""}`} onClick={() => setFilterKind(k)}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="mind-split">
          <div className="mind-list">
            {list.data?.items.length === 0 && (
              <div className="mind-panel--subtle">
                <p className="mind-subtitle" style={{ margin: 0 }}>La biblioteca interiore è vuota. Aggiungi un valore, un principio o una citazione che ti accompagna.</p>
              </div>
            )}
            {list.data?.items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mind-item ${editing?.id === item.id ? "mind-item--selected" : ""}`}
                onClick={() => selectEntry(item)}
              >
                <div className="mind-item__meta" style={{ justifyContent: "space-between" }}>
                  <span>{KIND_LABELS[item.kind]}</span>
                  <span className="mind-badge">{SOURCE_KIND_LABELS[item.sourceKind]}</span>
                </div>
                <div className="mind-item__title">{discreetText(item.title || "(Senza titolo)", discreet, "Voce riservata")}</div>
                <div className="mind-item__preview">{discreetPreview(item.body, discreet, hidePreviews)}</div>
                {!discreet && item.sourceAttribution && (
                  <div style={{ fontSize: "0.76rem", color: "var(--mind-violet)" }}>Fonte: {item.sourceAttribution}</div>
                )}
              </button>
            ))}
          </div>

          <div className="mind-panel--subtle mind-stack">
            {error && <div className="mind-alert" role="alert">{error}</div>}
            <div className="mind-row">
              <label className="mind-label" style={{ minWidth: 165 }}>
                Categoria
                <select className="mind-select" value={kind} onChange={(e) => setKind(e.target.value as MindEntryKind)}>
                  {PHILOSOPHY_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                </select>
              </label>
              <label className="mind-label" style={{ minWidth: 175 }}>
                Origine
                <select className="mind-select" value={sourceKind} onChange={(e) => setSourceKind(e.target.value as MindSourceKind)}>
                  {(Object.entries(SOURCE_KIND_LABELS) as [MindSourceKind, string][]).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="mind-label">
              Titolo o principio
              <input
                className="mind-input"
                placeholder="Es. Lentezza intenzionale / Domanda aperta…"
                value={discreet ? "" : title}
                disabled={discreet}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <label className="mind-label">
              Testo, citazione o dialogo interiore
              <textarea
                className="mind-textarea"
                rows={7}
                placeholder={discreet ? "Modalità discreta attiva." : "Scrivi il pensiero, la citazione o la contraddizione che stai esplorando…"}
                value={discreet ? "" : body}
                disabled={discreet}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>

            <div className="mind-row">
              <label className="mind-label" style={{ flex: 1 }}>
                Fonte / Autore / Libro (se non originale)
                <input
                  className="mind-input"
                  placeholder="Es. Seneca, Lettere a Lucilio — oppure lascia vuoto se originale"
                  value={sourceAttribution}
                  onChange={(e) => setSourceAttribution(e.target.value)}
                />
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Tag
                <input className="mind-input" placeholder="etica, libertà, tempo" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
              </label>
            </div>

            <label className="mind-label">
              Collega a una decisione nello Strategic Life Planner (facoltativo)
              <select className="mind-select" value={decisionId} onChange={(e) => setDecisionId(e.target.value)}>
                <option value="">Nessuna decisione collegata</option>
                {external.data?.decisions.map((d) => (
                  <option key={d.id} value={d.id}>{d.title}</option>
                ))}
              </select>
            </label>

            <div className="mind-row" style={{ justifyContent: "space-between" }}>
              <div className="mind-row">
                <label className="mind-row" style={{ fontSize: "0.82rem", cursor: "pointer" }}>
                  <input type="checkbox" checked={inUniverse} onChange={(e) => setInUniverse(e.target.checked)} />
                  Mostra nel Thought Universe
                </label>
                <label className="mind-row" style={{ fontSize: "0.82rem", cursor: "pointer" }}>
                  <input type="checkbox" checked={shareWithJarvis} onChange={(e) => setShareWithJarvis(e.target.checked)} />
                  Autorizza JARVIS
                </label>
              </div>
              <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "Salvataggio…" : "Salva nella biblioteca"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
