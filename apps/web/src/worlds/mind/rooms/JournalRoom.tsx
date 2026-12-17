import { useEffect, useRef, useState } from "react";
import type { MindEntry, MindEntryDetail, MindEntryKind, MindExternalTargets } from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import {
  base,
  discreetPreview,
  discreetText,
  formatMindDate,
  KIND_LABELS,
  LINK_RELATION_LABELS,
  mindFileDownloadUrl,
  mutate,
  parseTagsInput,
  request,
  toDatetimeLocalValue,
  uploadMindFile,
  useData,
} from "../api";

type SaveStatus = "idle" | "draft" | "saving" | "saved" | "error";

const JOURNAL_KINDS: MindEntryKind[] = ["page", "reflection", "draft"];

export function JournalRoom({
  discreet,
  hidePreviews,
  initialNew,
  initialId,
  onMutated,
}: {
  discreet: boolean;
  hidePreviews: boolean;
  initialNew?: boolean;
  initialId?: string;
  onMutated: () => void;
}) {
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const query = new URLSearchParams({ room: "journal", archived: showArchived ? "true" : "false", sort: "occurred" });
  if (search.trim()) query.set("q", search.trim());
  if (tagFilter.trim()) query.set("tag", tagFilter.trim());
  if (onlyFavorite) query.set("favorite", "true");
  if (fromDate) query.set("from", `${fromDate}T00:00:00Z`);
  if (toDate) query.set("to", `${toDate}T23:59:59Z`);

  const list = useData<WorldPage<MindEntry>>(`${base}/entries?${query.toString()}&_r=${reloadKey}`);
  const allEntries = useData<WorldPage<MindEntry>>(`${base}/entries?limit=60&_r=${reloadKey}`);
  const external = useData<MindExternalTargets>(`${base}/external-targets`);

  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? null);
  const [detail, setDetail] = useState<MindEntryDetail | null>(null);

  // Editor state (local draft preserved across failed saves & 409 conflicts)
  const [kind, setKind] = useState<MindEntryKind>("page");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [occurredLocal, setOccurredLocal] = useState(() => toDatetimeLocalValue(new Date().toISOString()));
  const [favorite, setFavorite] = useState(false);
  const [inUniverse, setInUniverse] = useState(false);
  const [shareWithJarvis, setShareWithJarvis] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [archivedAt, setArchivedAt] = useState<string | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>(initialNew ? "draft" : "idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [immersive, setImmersive] = useState(false);
  const [linkTargetKind, setLinkTargetKind] = useState<"entry" | "task" | "decision" | "goal">("entry");
  const [linkTargetId, setLinkTargetId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const loadDetail = async (id: string) => {
    try {
      const d = await request<MindEntryDetail>(`${base}/entries/${id}`);
      setSelectedId(d.id);
      setDetail(d);
      setKind(d.kind);
      setTitle(d.title);
      setBody(d.body);
      setTagsText(d.tags.join(", "));
      setOccurredLocal(toDatetimeLocalValue(d.occurredAt ?? d.createdAt));
      setFavorite(d.favorite);
      setInUniverse(d.inUniverse);
      setShareWithJarvis(d.shareWithJarvis);
      setVersion(d.version);
      setArchivedAt(d.archivedAt);
      setSaveStatus("saved");
      setSaveError(null);
      setConfirmDelete(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Impossibile caricare l'annotazione.");
    }
  };

  useEffect(() => {
    if (!initialId) return;
    let active = true;
    request<MindEntryDetail>(`${base}/entries/${initialId}`).then((d) => {
      if (!active) return;
      setSelectedId(d.id);
      setDetail(d);
      setKind(d.kind);
      setTitle(d.title);
      setBody(d.body);
      setTagsText(d.tags.join(", "));
      setOccurredLocal(toDatetimeLocalValue(d.occurredAt ?? d.createdAt));
      setFavorite(d.favorite);
      setInUniverse(d.inUniverse);
      setShareWithJarvis(d.shareWithJarvis);
      setVersion(d.version);
      setArchivedAt(d.archivedAt);
      setSaveStatus("saved");
      setSaveError(null);
      setConfirmDelete(false);
    }).catch((err: unknown) => {
      if (active) setSaveError(err instanceof Error ? err.message : "Impossibile caricare l'annotazione.");
    });
    return () => { active = false; };
  }, [initialId]);

  const startNewPage = () => {
    setSelectedId(null);
    setDetail(null);
    setKind("page");
    setTitle("");
    setBody("");
    setTagsText("");
    setOccurredLocal(toDatetimeLocalValue(new Date().toISOString()));
    setFavorite(false);
    setInUniverse(false);
    setShareWithJarvis(false);
    setVersion(null);
    setArchivedAt(null);
    setSaveStatus("draft");
    setSaveError(null);
    setConfirmDelete(false);
  };

  const markDraft = () => {
    setSaveStatus("draft");
    setSaveError(null);
  };

  const insertFormat = (before: string, after = "") => {
    const el = bodyRef.current;
    if (!el) {
      setBody((prev) => `${prev}${before}${after}`);
      markDraft();
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = body.slice(start, end);
    const next = `${body.slice(0, start)}${before}${selected}${after}${body.slice(end)}`;
    setBody(next);
    markDraft();
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, end + before.length);
    });
  };

  const handleSave = async (overrideArchived?: boolean) => {
    setSaveStatus("saving");
    setSaveError(null);
    const occurredAt = occurredLocal ? new Date(occurredLocal).toISOString() : new Date().toISOString();
    const payload = {
      room: "journal" as const,
      kind,
      title,
      body,
      tags: parseTagsInput(tagsText),
      occurredAt,
      datePrecision: "exact" as const,
      favorite,
      inUniverse,
      shareWithJarvis,
      ...(overrideArchived !== undefined ? { archived: overrideArchived } : {}),
    };

    try {
      if (!selectedId) {
        const created = await mutate<MindEntry>(`${base}/entries`, { method: "POST", body: payload });
        setSelectedId(created.id);
        setVersion(created.version);
        setArchivedAt(created.archivedAt);
        setSaveStatus("saved");
        setReloadKey((k) => k + 1);
        onMutated();
        await loadDetail(created.id);
      } else {
        const updated = await mutate<MindEntry>(`${base}/entries/${selectedId}`, {
          method: "PATCH",
          body: { ...payload, expectedVersion: version ?? 1 },
        });
        setVersion(updated.version);
        setArchivedAt(updated.archivedAt);
        setSaveStatus("saved");
        setReloadKey((k) => k + 1);
        onMutated();
        await loadDetail(updated.id);
      }
    } catch (err) {
      // Never show false save confirmation; keep local draft intact!
      setSaveStatus("error");
      setSaveError(err instanceof Error ? err.message : "Salvataggio su PostgreSQL non riuscito. La tua bozza locale è preservata.");
    }
  };

  const handlePermanentDelete = async () => {
    if (!selectedId) return;
    try {
      await mutate(`${base}/entries/${selectedId}`, { method: "DELETE", body: { confirm: true } });
      startNewPage();
      setReloadKey((k) => k + 1);
      onMutated();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
    }
  };

  const handleAddLink = async () => {
    if (!selectedId || !linkTargetId) return;
    try {
      await mutate(`${base}/links`, {
        method: "POST",
        body: linkTargetKind === "entry"
          ? { sourceEntryId: selectedId, targetKind: "entry", targetEntryId: linkTargetId, relation: "relates" }
          : { sourceEntryId: selectedId, targetKind: linkTargetKind, targetExternalId: linkTargetId, relation: "links" },
      });
      setLinkTargetId("");
      await loadDetail(selectedId);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Collegamento non riuscito.");
    }
  };

  const handleRemoveLink = async (linkId: string) => {
    if (!selectedId) return;
    try {
      await mutate(`${base}/links/${linkId}`, { method: "DELETE" });
      await loadDetail(selectedId);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Rimozione collegamento non riuscita.");
    }
  };

  const handleFileUpload = async (file: File | null) => {
    if (!selectedId || !file) return;
    setUploading(true);
    setSaveError(null);
    try {
      await uploadMindFile(selectedId, file);
      await loadDetail(selectedId);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Caricamento allegato non riuscito.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!selectedId) return;
    try {
      await mutate(`${base}/entries/${selectedId}/files/${fileId}`, { method: "DELETE" });
      await loadDetail(selectedId);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Rimozione allegato non riuscita.");
    }
  };

  const statusBadge = () => {
    if (saveStatus === "saving") return <span className="mind-badge">Salvataggio su PostgreSQL…</span>;
    if (saveStatus === "saved") return <span className="mind-badge mind-badge--saved">Salvato su PostgreSQL</span>;
    if (saveStatus === "error") return <span className="mind-badge mind-badge--error">Non salvato · Bozza preservata</span>;
    if (saveStatus === "draft") return <span className="mind-badge mind-badge--draft">Bozza locale non salvata</span>;
    return <span className="mind-badge mind-badge--private">Pronto</span>;
  };

  const editorBody = (
    <div className="mind-stack">
      <div className="mind-row" style={{ justifyContent: "space-between" }}>
        <div className="mind-row">
          {statusBadge()}
          <span className={`mind-badge ${shareWithJarvis ? "mind-badge--shared" : "mind-badge--private"}`}>
            {shareWithJarvis ? "Condivisibile con JARVIS" : "Privata"}
          </span>
        </div>
        <div className="mind-row">
          <button type="button" className="mind-btn" onClick={() => setImmersive((v) => !v)}>
            {immersive ? "Esci da scrittura immersiva" : "Scrittura immersiva"}
          </button>
          <button
            type="button"
            className="mind-btn mind-btn--primary"
            disabled={saveStatus === "saving"}
            onClick={() => void handleSave()}
          >
            {saveStatus === "saving" ? "Salvataggio…" : "Salva pagina"}
          </button>
        </div>
      </div>

      {saveError && <div className="mind-alert" role="alert">{saveError}</div>}

      <input
        className={immersive ? "mind-input mind-immersive__title" : "mind-input"}
        placeholder="Titolo facoltativo…"
        aria-label="Titolo della pagina"
        value={discreet ? "" : title}
        disabled={discreet}
        onChange={(e) => { setTitle(e.target.value); markDraft(); }}
      />

      <div className="mind-row" aria-label="Formattazione essenziale">
        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => insertFormat("## ")}>Titolo</button>
        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => insertFormat("**", "**")}>Grassetto</button>
        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => insertFormat("*", "*")}>Corsivo</button>
        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => insertFormat("> ")}>Citazione</button>
        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => insertFormat("- ")}>Elenco</button>
      </div>

      <textarea
        ref={bodyRef}
        className={immersive ? "mind-textarea mind-immersive__body" : "mind-textarea"}
        placeholder={discreet ? "Modalità discreta attiva: disattivala dalla barra in alto per leggere o scrivere." : "Scrivi liberamente, al tuo ritmo…"}
        aria-label="Testo della pagina"
        rows={immersive ? 16 : 11}
        value={discreet ? "" : body}
        disabled={discreet}
        onChange={(e) => { setBody(e.target.value); markDraft(); }}
      />
    </div>
  );

  if (immersive) {
    return (
      <div className="mind-immersive" role="dialog" aria-label="Modalità scrittura immersiva">
        <div className="mind-immersive__sheet">
          <div className="mind-eyebrow">The Journal · Scrittura senza distrazioni</div>
          {editorBody}
        </div>
      </div>
    );
  }

  return (
    <section className="mind-stack" aria-label="The Journal">
      <div className="mind-panel">
        <div className="mind-header">
          <div>
            <div className="mind-eyebrow">Inner Journal Engine</div>
            <h1 className="mind-title">The Journal</h1>
            <p className="mind-subtitle">
              Diario personale essenziale e affidabile. Ogni pagina nasce privata su PostgreSQL; le bozze locali non vengono mai spacciate per salvate.
            </p>
          </div>
          <div className="mind-row">
            <button type="button" className="mind-btn mind-btn--primary" onClick={startNewPage}>+ Nuova pagina</button>
          </div>
        </div>

        <div className="mind-split">
          {/* Left column: search, filters, archive list */}
          <aside className="mind-stack" aria-label="Archivio e filtri del diario">
            <input
              className="mind-input"
              type="search"
              placeholder="Cerca nelle pagine o nei tag…"
              aria-label="Cerca nel diario"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="mind-row">
              <input
                className="mind-input"
                style={{ flex: 1, minWidth: 110 }}
                placeholder="Tag…"
                aria-label="Filtra per tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              />
              <button
                type="button"
                className={`mind-btn ${onlyFavorite ? "mind-btn--active" : ""}`}
                onClick={() => setOnlyFavorite((v) => !v)}
              >
                ★ Preferiti
              </button>
              <button
                type="button"
                className={`mind-btn ${showArchived ? "mind-btn--active" : ""}`}
                onClick={() => setShowArchived((v) => !v)}
              >
                Archivio
              </button>
            </div>
            <div className="mind-row">
              <label className="mind-label" style={{ flex: 1 }}>
                Dal
                <input className="mind-input" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </label>
              <label className="mind-label" style={{ flex: 1 }}>
                Al
                <input className="mind-input" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </label>
            </div>

            {list.error && <div className="mind-alert" role="alert">{list.error}</div>}
            {list.loading && !list.data && <p className="mind-subtitle">Caricamento pagine…</p>}

            <div className="mind-list">
              {list.data?.items.length === 0 && (
                <div className="mind-panel--subtle">
                  <p className="mind-subtitle" style={{ margin: 0 }}>
                    {showArchived ? "Nessuna pagina archiviata." : "Nessuna pagina trovata. Inizia scrivendo a destra."}
                  </p>
                </div>
              )}
              {list.data?.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`mind-item ${selectedId === item.id ? "mind-item--selected" : ""}`}
                  onClick={() => void loadDetail(item.id)}
                >
                  <div className="mind-item__meta" style={{ justifyContent: "space-between" }}>
                    <span>{formatMindDate(item.occurredAt ?? item.createdAt, item.datePrecision, item.dateLabel)}</span>
                    <span>{item.favorite ? "★" : ""} {KIND_LABELS[item.kind]}</span>
                  </div>
                  <div className="mind-item__title">
                    {discreetText(item.title || "(Senza titolo)", discreet, "Pagina riservata")}
                  </div>
                  <div className="mind-item__preview">
                    {discreetPreview(item.body, discreet, hidePreviews)}
                  </div>
                  {!discreet && item.tags.length > 0 && (
                    <div className="mind-item__meta">
                      {item.tags.slice(0, 4).map((t) => <span key={t} className="mind-badge">#{t}</span>)}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </aside>

          {/* Right column: editor, metadata, links & attachments */}
          <div className="mind-stack">
            <div className="mind-panel--subtle mind-stack">
              {editorBody}

              <div className="mind-row" style={{ gap: "0.75rem" }}>
                <label className="mind-label" style={{ minWidth: 135 }}>
                  Tipo
                  <select className="mind-select" value={kind} onChange={(e) => { setKind(e.target.value as MindEntryKind); markDraft(); }}>
                    {JOURNAL_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                  </select>
                </label>
                <label className="mind-label" style={{ flex: 1, minWidth: 185 }}>
                  Data e ora
                  <input
                    className="mind-input"
                    type="datetime-local"
                    value={occurredLocal}
                    onChange={(e) => { setOccurredLocal(e.target.value); markDraft(); }}
                  />
                </label>
                <label className="mind-label" style={{ flex: 1, minWidth: 165 }}>
                  Tag (separati da virgola)
                  <input
                    className="mind-input"
                    placeholder="silenzio, chiarezza, sera"
                    value={tagsText}
                    onChange={(e) => { setTagsText(e.target.value); markDraft(); }}
                  />
                </label>
              </div>

              <div className="mind-row" style={{ justifyContent: "space-between" }}>
                <div className="mind-row">
                  <label className="mind-row" style={{ fontSize: "0.84rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={favorite} onChange={(e) => { setFavorite(e.target.checked); markDraft(); }} />
                    Preferita
                  </label>
                  <label className="mind-row" style={{ fontSize: "0.84rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={inUniverse} onChange={(e) => { setInUniverse(e.target.checked); markDraft(); }} />
                    Mostra nel Thought Universe
                  </label>
                  <label className="mind-row" style={{ fontSize: "0.84rem", cursor: "pointer" }}>
                    <input type="checkbox" checked={shareWithJarvis} onChange={(e) => { setShareWithJarvis(e.target.checked); markDraft(); }} />
                    Autorizza JARVIS su questa pagina
                  </label>
                </div>

                {selectedId && (
                  <div className="mind-row">
                    <button
                      type="button"
                      className="mind-btn"
                      onClick={() => void handleSave(!archivedAt)}
                    >
                      {archivedAt ? "Ripristina" : "Archivia"}
                    </button>
                    {archivedAt && !confirmDelete && (
                      <button type="button" className="mind-btn mind-btn--danger" onClick={() => setConfirmDelete(true)}>
                        Elimina definitivamente
                      </button>
                    )}
                    {archivedAt && confirmDelete && (
                      <button type="button" className="mind-btn mind-btn--danger" onClick={() => void handlePermanentDelete()}>
                        Conferma rimozione
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {selectedId && detail && (
              <div className="mind-panel--subtle mind-stack">
                <div className="mind-row" style={{ justifyContent: "space-between" }}>
                  <strong style={{ fontSize: "0.9rem", color: "var(--mind-lunar)" }}>Collegamenti e allegati</strong>
                  <span style={{ fontSize: "0.78rem", color: "var(--world-muted)" }}>
                    {detail.links.length + detail.backlinks.length} collegamenti · {detail.files.length} allegati
                  </span>
                </div>

                {/* Manual links */}
                <div className="mind-row">
                  <select
                    className="mind-select"
                    style={{ maxWidth: 165 }}
                    aria-label="Tipo destinazione collegamento"
                    value={linkTargetKind}
                    onChange={(e) => { setLinkTargetKind(e.target.value as "entry" | "task" | "decision" | "goal"); setLinkTargetId(""); }}
                  >
                    <option value="entry">Altra voce Mind</option>
                    <option value="task">Missione canonica</option>
                    <option value="decision">Decisione strategica</option>
                    <option value="goal">Obiettivo strategico</option>
                  </select>
                  <select
                    className="mind-select"
                    style={{ flex: 1, minWidth: 180 }}
                    aria-label="Elemento da collegare"
                    value={linkTargetId}
                    onChange={(e) => setLinkTargetId(e.target.value)}
                  >
                    <option value="">Seleziona elemento…</option>
                    {linkTargetKind === "entry" && allEntries.data?.items.filter((e) => e.id !== selectedId).map((e) => (
                      <option key={e.id} value={e.id}>{discreetText(e.title || "(Senza titolo)", discreet, "Voce riservata")} ({e.room})</option>
                    ))}
                    {linkTargetKind === "task" && external.data?.tasks.map((t) => (
                      <option key={t.id} value={t.id}>{t.title}</option>
                    ))}
                    {linkTargetKind === "decision" && external.data?.decisions.map((d) => (
                      <option key={d.id} value={d.id}>{d.title}</option>
                    ))}
                    {linkTargetKind === "goal" && external.data?.goals.map((g) => (
                      <option key={g.id} value={g.id}>{g.title}</option>
                    ))}
                  </select>
                  <button type="button" className="mind-btn" disabled={!linkTargetId} onClick={() => void handleAddLink()}>
                    Collega
                  </button>
                </div>

                {(detail.links.length > 0 || detail.backlinks.length > 0) && (
                  <div className="mind-list">
                    {detail.links.map((l) => (
                      <div key={l.id} className="mind-row" style={{ justifyContent: "space-between", fontSize: "0.84rem" }}>
                        <span>
                          {LINK_RELATION_LABELS[l.relation]}: <strong>{discreetText(l.targetLabel || l.targetKind, discreet, "Collegamento riservato")}</strong>
                        </span>
                        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => void handleRemoveLink(l.id)}>Rimuovi</button>
                      </div>
                    ))}
                    {detail.backlinks.map((b) => (
                      <div key={b.id} className="mind-row" style={{ fontSize: "0.82rem", color: "var(--world-muted)" }}>
                        <span>← Richiamata da: {discreetText(b.targetLabel || "Voce", discreet, "Voce riservata")}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Canonical attachments */}
                <div className="mind-row" style={{ justifyContent: "space-between", paddingTop: "0.4rem", borderTop: "1px solid var(--world-line)" }}>
                  <label className="mind-btn" style={{ cursor: "pointer" }}>
                    {uploading ? "Caricamento…" : "+ Allega PDF / PNG / JPEG"}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                      style={{ display: "none" }}
                      disabled={uploading}
                      onChange={(e) => {
                        void handleFileUpload(e.target.files?.[0] ?? null);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <span style={{ fontSize: "0.76rem", color: "var(--world-muted)" }}>Storage canonico locale (max 8 MB)</span>
                </div>

                {detail.files.length > 0 && (
                  <div className="mind-list">
                    {detail.files.map((f) => (
                      <div key={f.id} className="mind-row" style={{ justifyContent: "space-between", fontSize: "0.84rem" }}>
                        <a href={mindFileDownloadUrl(selectedId, f.id)} style={{ color: "var(--world-accent)" }}>
                          {discreetText(f.filename, discreet, "Allegato riservato")} ({Math.max(1, Math.round(f.size / 1024))} KB)
                        </a>
                        <button type="button" className="mind-btn mind-btn--ghost" onClick={() => void handleDeleteFile(f.id)}>Elimina</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
