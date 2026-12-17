import { useState } from "react";
import type { MindEntry, MindEntryKind } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  base,
  discreetPreview,
  discreetText,
  formatShortDay,
  KIND_LABELS,
  MIRROR_PROMPTS,
  mutate,
  parseTagsInput,
  useData,
} from "../api";

const MIRROR_KINDS: MindEntryKind[] = [
  "identity", "desire", "fear", "aspiration", "belief", "doubt", "conflict", "viewpoint", "change",
];

/**
 * Sprint 07.F · The Mirror (Self-knowledge space).
 * Flexible user-editable sections + optional ignorable reflection prompts + manual linking.
 * Zero personality profiling, zero psychometric tests.
 */
export function MirrorRoom({
  discreet,
  hidePreviews,
  onMutated,
}: {
  discreet: boolean;
  hidePreviews: boolean;
  onMutated: () => void;
}) {
  const [activeKind, setActiveKind] = useState<MindEntryKind | "all">("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [promptIndex, setPromptIndex] = useState(0);

  const query = new URLSearchParams({ room: "mirror", limit: "60" });
  if (activeKind !== "all") query.set("kind", activeKind);

  const list = useData<WorldPage<MindEntry>>(`${base}/entries?${query.toString()}&_r=${reloadKey}`);
  const journalAndMem = useData<WorldPage<MindEntry>>(`${base}/entries?limit=50&_r=${reloadKey}`);

  const [editing, setEditing] = useState<MindEntry | null>(null);
  const [kind, setKind] = useState<MindEntryKind>("identity");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [inUniverse, setInUniverse] = useState(false);
  const [shareWithJarvis, setShareWithJarvis] = useState(false);
  const [linkEntryId, setLinkEntryId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startNew = (k: MindEntryKind = activeKind === "all" ? "identity" : activeKind) => {
    setEditing(null);
    setKind(k);
    setTitle("");
    setBody("");
    setTagsText("");
    setInUniverse(false);
    setShareWithJarvis(false);
    setLinkEntryId("");
    setError(null);
  };

  const selectEntry = (e: MindEntry) => {
    setEditing(e);
    setKind(e.kind);
    setTitle(e.title);
    setBody(e.body);
    setTagsText(e.tags.join(", "));
    setInUniverse(e.inUniverse);
    setShareWithJarvis(e.shareWithJarvis);
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        room: "mirror" as const,
        kind,
        title,
        body,
        tags: parseTagsInput(tagsText),
        inUniverse,
        shareWithJarvis,
      };
      let saved: MindEntry;
      if (editing) {
        saved = await mutate<MindEntry>(`${base}/entries/${editing.id}`, {
          method: "PATCH",
          body: { ...payload, expectedVersion: editing.version },
        });
      } else {
        saved = await mutate<MindEntry>(`${base}/entries`, { method: "POST", body: payload });
      }
      if (linkEntryId && linkEntryId !== saved.id) {
        await mutate(`${base}/links`, {
          method: "POST",
          body: { sourceEntryId: saved.id, targetKind: "entry", targetEntryId: linkEntryId, relation: "relates" },
        }).catch(() => undefined);
      }
      setEditing(saved);
      setLinkEntryId("");
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!editing) return;
    try {
      await mutate(`${base}/entries/${editing.id}`, {
        method: "PATCH",
        body: { archived: true, expectedVersion: editing.version },
      });
      startNew();
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archiviazione non riuscita.");
    }
  };

  return (
    <section className="mind-stack" aria-label="The Mirror">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Conoscenza di sé</div>
            <h1 className="mind-title">The Mirror</h1>
            <p className="mind-subtitle">
              Esplora identità, desideri, paure, aspirazioni, convinzioni, dubbi e cambiamenti personali. Nessun test psicometrico e nessuna etichetta automatica sulla personalità.
            </p>
          </div>
          <button type="button" className="mind-btn mind-btn--primary" onClick={() => startNew()}>+ Nuova riflessione</button>
        </div>

        {/* Optional, ignorable reflection prompt */}
        <div className="mind-info" style={{ marginBottom: "0.9rem", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <span>
            <strong>Spunto facoltativo:</strong> {MIRROR_PROMPTS[promptIndex]}
          </span>
          <div className="mind-row">
            <button type="button" className="mind-btn mind-btn--ghost" onClick={() => setPromptIndex((i) => (i + 1) % MIRROR_PROMPTS.length)}>
              Altra domanda
            </button>
            <button
              type="button"
              className="mind-btn"
              onClick={() => {
                startNew();
                setTitle(MIRROR_PROMPTS[promptIndex]!);
              }}
            >
              Usa come titolo
            </button>
          </div>
        </div>

        {/* Section pills */}
        <div className="mind-chips" style={{ marginBottom: "0.9rem" }}>
          <button type="button" className={`mind-chip ${activeKind === "all" ? "mind-chip--on" : ""}`} onClick={() => setActiveKind("all")}>
            Tutte le dimensioni
          </button>
          {MIRROR_KINDS.map((k) => (
            <button key={k} type="button" className={`mind-chip ${activeKind === k ? "mind-chip--on" : ""}`} onClick={() => setActiveKind(k)}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="mind-split">
          <div className="mind-list">
            {list.data?.items.length === 0 && (
              <div className="mind-panel--subtle">
                <p className="mind-subtitle" style={{ margin: 0 }}>Nessuna annotazione in questa dimensione.</p>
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
                  <span>{formatShortDay(item.updatedAt)}</span>
                </div>
                <div className="mind-item__title">{discreetText(item.title || "(Senza titolo)", discreet, "Riflessione riservata")}</div>
                <div className="mind-item__preview">{discreetPreview(item.body, discreet, hidePreviews)}</div>
              </button>
            ))}
          </div>

          <div className="mind-panel--subtle mind-stack">
            {error && <div className="mind-alert" role="alert">{error}</div>}
            <div className="mind-row">
              <label className="mind-label" style={{ minWidth: 165 }}>
                Dimensione
                <select className="mind-select" value={kind} onChange={(e) => setKind(e.target.value as MindEntryKind)}>
                  {MIRROR_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                </select>
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Titolo o domanda
                <input
                  className="mind-input"
                  placeholder="Es. Cosa desidero proteggere quest'anno…"
                  value={discreet ? "" : title}
                  disabled={discreet}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
            </div>
            <label className="mind-label">
              Riflessione
              <textarea
                className="mind-textarea"
                rows={8}
                placeholder={discreet ? "Modalità discreta attiva." : "Osserva senza doverti giudicare…"}
                value={discreet ? "" : body}
                disabled={discreet}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>
            <div className="mind-row">
              <label className="mind-label" style={{ flex: 1 }}>
                Tag
                <input className="mind-input" placeholder="identità, scelta" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Collega a un ricordo o pagina (facoltativo)
                <select className="mind-select" value={linkEntryId} onChange={(e) => setLinkEntryId(e.target.value)}>
                  <option value="">Nessun collegamento nuovo</option>
                  {journalAndMem.data?.items.filter((e) => e.id !== editing?.id).map((e) => (
                    <option key={e.id} value={e.id}>{discreetText(e.title || "(Senza titolo)", discreet, "Voce riservata")} ({e.room})</option>
                  ))}
                </select>
              </label>
            </div>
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
              <div className="mind-row">
                {editing && <button type="button" className="mind-btn" onClick={() => void handleArchive()}>Archivia</button>}
                <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleSave()}>
                  {saving ? "Salvataggio…" : "Salva"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
