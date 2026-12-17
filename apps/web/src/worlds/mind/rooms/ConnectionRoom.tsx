import { useState } from "react";
import type { MindEntry, MindEntryKind } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, discreetPreview, discreetText, formatShortDay, KIND_LABELS, mutate, parseTagsInput, useData } from "../api";

const CONNECTION_KINDS: MindEntryKind[] = [
  "relationship", "experience", "expectation", "boundary", "doubt", "conversation",
];

/**
 * Sprint 07.F · The Connection Room (Voluntary interpersonal reflections).
 * Supports optional names or pseudonyms. Zero contact import, zero relationship scoring, zero ranking/judging people.
 */
export function ConnectionRoom({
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

  const query = new URLSearchParams({ room: "connection", limit: "60" });
  if (filterKind !== "all") query.set("kind", filterKind);

  const list = useData<WorldPage<MindEntry>>(`${base}/entries?${query.toString()}&_r=${reloadKey}`);
  const journalAndMem = useData<WorldPage<MindEntry>>(`${base}/entries?limit=50&_r=${reloadKey}`);

  const [editing, setEditing] = useState<MindEntry | null>(null);
  const [kind, setKind] = useState<MindEntryKind>("relationship");
  const [personLabel, setPersonLabel] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [linkEntryId, setLinkEntryId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startNew = () => {
    setEditing(null);
    setKind(filterKind === "all" ? "relationship" : filterKind);
    setPersonLabel("");
    setTitle("");
    setBody("");
    setTagsText("");
    setLinkEntryId("");
    setError(null);
  };

  const selectEntry = (e: MindEntry) => {
    setEditing(e);
    setKind(e.kind);
    setPersonLabel(e.personLabel);
    setTitle(e.title);
    setBody(e.body);
    setTagsText(e.tags.join(", "));
    setLinkEntryId("");
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        room: "connection" as const,
        kind,
        personLabel,
        title,
        body,
        tags: parseTagsInput(tagsText),
      };
      const saved = editing
        ? await mutate<MindEntry>(`${base}/entries/${editing.id}`, { method: "PATCH", body: { ...payload, expectedVersion: editing.version } })
        : await mutate<MindEntry>(`${base}/entries`, { method: "POST", body: payload });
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

  return (
    <section className="mind-stack" aria-label="The Connection Room">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Relazioni interpersonali</div>
            <h1 className="mind-title">The Connection Room</h1>
            <p className="mind-subtitle">
              Spazio riservato per riflettere su relazioni significative, confini personali, aspettative e conversazioni da ricordare. Puoi usare nomi o pseudonimi: nessun accesso ai contatti e nessun punteggio sulle persone.
            </p>
          </div>
          <button type="button" className="mind-btn mind-btn--primary" onClick={startNew}>+ Nuova nota relazionale</button>
        </div>

        <div className="mind-chips" style={{ marginBottom: "0.9rem" }}>
          <button type="button" className={`mind-chip ${filterKind === "all" ? "mind-chip--on" : ""}`} onClick={() => setFilterKind("all")}>Tutte</button>
          {CONNECTION_KINDS.map((k) => (
            <button key={k} type="button" className={`mind-chip ${filterKind === k ? "mind-chip--on" : ""}`} onClick={() => setFilterKind(k)}>
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="mind-split">
          <div className="mind-list">
            {list.data?.items.length === 0 && (
              <div className="mind-panel--subtle">
                <p className="mind-subtitle" style={{ margin: 0 }}>Nessuna riflessione registrata. Tutto ciò che scrivi resta locale e privato.</p>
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
                <div className="mind-item__title">
                  {discreetText(item.personLabel ? `${item.personLabel} — ${item.title || KIND_LABELS[item.kind]}` : (item.title || "(Senza titolo)"), discreet, "Nota riservata")}
                </div>
                <div className="mind-item__preview">{discreetPreview(item.body, discreet, hidePreviews)}</div>
              </button>
            ))}
          </div>

          <div className="mind-panel--subtle mind-stack">
            {error && <div className="mind-alert" role="alert">{error}</div>}
            <div className="mind-row">
              <label className="mind-label" style={{ minWidth: 165 }}>
                Aspetto
                <select className="mind-select" value={kind} onChange={(e) => setKind(e.target.value as MindEntryKind)}>
                  {CONNECTION_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                </select>
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Nome o pseudonimo (facoltativo)
                <input
                  className="mind-input"
                  placeholder="Es. A., Amico d'infanzia, Mentore…"
                  value={discreet ? "" : personLabel}
                  disabled={discreet}
                  onChange={(e) => setPersonLabel(e.target.value)}
                />
              </label>
            </div>

            <label className="mind-label">
              Titolo breve
              <input
                className="mind-input"
                placeholder="Es. Confine chiaro sui tempi di risposta…"
                value={discreet ? "" : title}
                disabled={discreet}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <label className="mind-label">
              Riflessione personale
              <textarea
                className="mind-textarea"
                rows={7}
                placeholder={discreet ? "Modalità discreta attiva." : "Cosa hai notato, desiderato o compreso in questa relazione?"}
                value={discreet ? "" : body}
                disabled={discreet}
                onChange={(e) => setBody(e.target.value)}
              />
            </label>

            <div className="mind-row">
              <label className="mind-label" style={{ flex: 1 }}>
                Tag
                <input className="mind-input" placeholder="ascolto, confini, fiducia" value={tagsText} onChange={(e) => setTagsText(e.target.value)} />
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Collega a Diario o Ricordo (facoltativo)
                <select className="mind-select" value={linkEntryId} onChange={(e) => setLinkEntryId(e.target.value)}>
                  <option value="">Nessun collegamento nuovo</option>
                  {journalAndMem.data?.items.filter((e) => e.id !== editing?.id && (e.room === "journal" || e.room === "memory")).map((e) => (
                    <option key={e.id} value={e.id}>{discreetText(e.title || "(Senza titolo)", discreet, "Voce riservata")} ({e.room})</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mind-row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="mind-btn mind-btn--primary" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "Salvataggio…" : "Salva riflessione"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
