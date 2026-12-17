import { useMemo, useState } from "react";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import { addBreak, changeBreak } from "../api";
import { foldText, mergeListening, type ListeningEntry, type ListeningStatus, type ListeningType } from "../libraryModel";
import { CoverPickerField, VinylSleeveArt } from "./CoverMedia";

interface Props {
  releaseRows: readonly BreakItem[];
  listeningRows: readonly BreakItem[];
  legacyRows: readonly BreakItem[];
  catalog?: BreakLegacyCatalog;
  loading: boolean;
  error?: string;
}

export function ListeningView({ releaseRows, listeningRows, legacyRows, catalog, loading, error }: Props) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | ListeningType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ListeningStatus>("all");
  const [drawerKey, setDrawerKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [actionError, setActionError] = useState("");

  const allItems = useMemo(
    () => mergeListening(releaseRows, listeningRows, catalog, legacyRows),
    [releaseRows, listeningRows, catalog, legacyRows],
  );

  const filtered = useMemo(() => {
    const phrase = foldText(query.trim());
    return allItems.filter((entry) => {
      if (typeFilter !== "all" && entry.itemType !== typeFilter) return false;
      if (statusFilter !== "all" && entry.status !== statusFilter) return false;
      if (phrase && !foldText(`${entry.title} ${entry.artist} ${entry.album}`).includes(phrase)) return false;
      return true;
    });
  }, [allItems, typeFilter, statusFilter, query]);

  const activeEntry = drawerKey ? allItems.find((item) => item.key === drawerKey) ?? null : null;

  async function toggleStatus(entry: ListeningEntry) {
    const nextStatus: ListeningStatus = entry.status === "Ascoltato" ? "Da ascoltare" : "Ascoltato";
    setTogglingKey(entry.key);
    setActionError("");
    try {
      if (entry.item) {
        await changeBreak(entry.item, { state: nextStatus });
      } else {
        await addBreak(entry.kind, {
          title: entry.title,
          body: entry.notes,
          state: nextStatus,
          data: {
            artist: entry.artist,
            itemType: entry.itemType,
            ...(entry.album ? { album: entry.album } : {}),
            ...(entry.year ? { year: Number(entry.year) } : {}),
            ...(entry.catalogId ? { catalogId: entry.catalogId } : {}),
          },
        });
      }
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Aggiornamento stato non riuscito.");
    } finally {
      setTogglingKey(null);
    }
  }

  return (
    <section className="brk-view" aria-label="Ascolti: album e brani">
      <div className="brk-toolbar">
        <div className="brk-controls-row">
          <label className="brk-search">
            <span className="sr-only">Cerca per titolo o artista</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca titolo o artista…"
            />
          </label>

          <div className="brk-segmented" role="group" aria-label="Tipo ascolto">
            {(["all", "album", "track"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={typeFilter === option} onClick={() => setTypeFilter(option)}>
                {option === "all" ? "Tutti" : option === "album" ? "Album" : "Brani"}
              </button>
            ))}
          </div>

          <div className="brk-segmented" role="group" aria-label="Stato ascolto">
            {(["all", "Da ascoltare", "Ascoltato"] as const).map((status) => (
              <button key={status} type="button" aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
                {status === "all" ? "Tutti" : status === "Ascoltato" ? "Ascoltati" : "Da ascoltare"}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="brk-btn brk-btn--primary"
            onClick={() => { setAdding(true); setDrawerKey(null); setFeedback(""); }}
          >
            + Aggiungi ascolto
          </button>
        </div>
      </div>

      {feedback && <p className="brk-notice" role="status">{feedback}</p>}
      {(error || actionError) && <p className="brk-error" role="alert">{error || actionError}</p>}
      {loading && allItems.length === 0 && <p className="brk-status" role="status">Caricamento ascolti…</p>}

      {!loading && filtered.length === 0 ? (
        <div className="brk-empty">
          <p className="brk-empty__kicker">ASCOLTI · ALBUM E BRANI</p>
          <h3>Nessun ascolto corrisponde ai filtri attuali.</h3>
          <p>Aggiungi un album o un singolo brano da esplorare e annotare.</p>
          <div className="brk-empty__actions">
            {(query || typeFilter !== "all" || statusFilter !== "all") ? (
              <button type="button" className="brk-btn brk-btn--ghost" onClick={() => { setQuery(""); setTypeFilter("all"); setStatusFilter("all"); }}>
                Reimposta filtri
              </button>
            ) : (
              <button type="button" className="brk-btn brk-btn--primary" onClick={() => setAdding(true)}>
                Aggiungi ascolto
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="brk-sleeve-grid">
          {filtered.map((entry) => {
            const done = entry.status === "Ascoltato";
            return (
              <li key={entry.key} className="brk-sleeve-card">
                <button
                  type="button"
                  className="brk-sleeve-card__trigger"
                  onClick={() => { setDrawerKey(entry.key); setAdding(false); }}
                >
                  <VinylSleeveArt src={entry.coverSrc} title={entry.title} artist={entry.artist} type={entry.itemType} />
                  <div className="brk-sleeve-card__meta">
                    <span className="brk-type-kicker">
                      {entry.itemType === "album" ? "Album" : "Brano"}
                      {entry.year ? ` · ${entry.year}` : ""}
                    </span>
                    <h3 title={entry.title}>{entry.title}</h3>
                    <p>
                      {entry.artist || "Artista non indicato"}
                      {entry.itemType === "track" && entry.album ? ` · ${entry.album}` : ""}
                    </p>
                  </div>
                </button>
                <div className="brk-sleeve-card__footer">
                  <button
                    type="button"
                    className={`brk-state-pill ${done ? "brk-state-pill--done" : ""}`}
                    disabled={togglingKey === entry.key}
                    aria-pressed={done}
                    onClick={() => void toggleStatus(entry)}
                  >
                    {done ? "Ascoltato ✓" : "Da ascoltare"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(adding || activeEntry) && (
        <ListeningDrawer
          entry={activeEntry}
          onClose={() => { setAdding(false); setDrawerKey(null); }}
          onSaved={(message) => { setFeedback(message); setAdding(false); setDrawerKey(null); }}
        />
      )}
    </section>
  );
}

function ListeningDrawer({
  entry,
  onClose,
  onSaved,
}: {
  entry: ListeningEntry | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isNew = !entry;
  const [itemType, setItemType] = useState<ListeningType>(entry?.itemType ?? "album");
  const [title, setTitle] = useState(entry?.title ?? "");
  const [artist, setArtist] = useState(entry?.artist ?? "");
  const [album, setAlbum] = useState(entry?.album ?? "");
  const [year, setYear] = useState(entry?.year ?? "");
  const [url, setUrl] = useState(entry?.url ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [status, setStatus] = useState<ListeningStatus>(entry?.status ?? "Da ascoltare");
  const [coverId, setCoverId] = useState(entry?.coverId ?? "");
  const [coverUrlValue, setCoverUrlValue] = useState(entry?.coverUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Inserisci il titolo."); return; }
    setBusy(true);
    setError("");
    const targetKind = entry?.item ? entry.item.kind : itemType === "album" ? "release" : "listening";
    const data: Record<string, unknown> = {
      ...(entry?.item?.data ?? {}),
      artist: artist.trim(),
      itemType,
      album: itemType === "track" ? album.trim() : "",
      year: year.trim(),
      url: url.trim(),
      coverId: coverId.trim(),
      coverUrl: coverId ? "" : coverUrlValue.trim(),
      ...(entry?.catalogId ? { catalogId: entry.catalogId } : {}),
    };
    try {
      if (entry?.item) {
        await changeBreak(entry.item, { title: title.trim(), body: notes, state: status, data });
        onSaved(`Ascolto aggiornato: «${title.trim()}».`);
      } else {
        await addBreak(targetKind, { title: title.trim(), body: notes, state: status, data });
        onSaved(`${itemType === "album" ? "Album" : "Brano"} aggiunto agli Ascolti: «${title.trim()}».`);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function archiveItem() {
    if (!entry?.item) return;
    setBusy(true);
    setError("");
    try {
      await changeBreak(entry.item, { archived: true });
      onSaved(`«${entry.title}» rimosso dagli Ascolti.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Rimozione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brk-drawer-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="brk-drawer" role="dialog" aria-modal="true" aria-label={isNew ? "Nuovo ascolto" : `Dettaglio ${entry.title}`}>
        <header className="brk-drawer__head">
          <div>
            <p className="brk-drawer__eyebrow">{isNew ? "NUOVO ASCOLTO" : entry.itemType === "album" ? "SCHEDA ALBUM" : "SCHEDA BRANO"}</p>
            <h2>{isNew ? "Aggiungi agli Ascolti" : entry.title}</h2>
          </div>
          <button type="button" className="brk-icon-close" onClick={onClose} aria-label="Chiudi pannello">✕</button>
        </header>

        <form className="brk-drawer__body" onSubmit={(event) => void save(event)}>
          <div className="brk-field">
            <span>Tipo</span>
            <div className="brk-segmented brk-segmented--full" role="group" aria-label="Tipo di ascolto">
              <button type="button" aria-pressed={itemType === "album"} onClick={() => setItemType("album")}>Album</button>
              <button type="button" aria-pressed={itemType === "track"} onClick={() => setItemType("track")}>Brano</button>
            </div>
          </div>

          <CoverPickerField
            aspect="sleeve"
            type={itemType}
            titlePreview={title}
            subtitlePreview={artist}
            coverId={coverId}
            coverUrlValue={coverUrlValue}
            onChange={(next) => { setCoverId(next.coverId); setCoverUrlValue(next.coverUrl); }}
          />

          <label className="brk-field">
            <span>Titolo *</span>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus={isNew} />
          </label>

          <div className="brk-field-row">
            <label className="brk-field">
              <span>Artista / Artisti</span>
              <input type="text" value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={200} />
            </label>
            <label className="brk-field brk-field--narrow">
              <span>Anno</span>
              <input type="number" min={1800} max={2200} value={year} onChange={(e) => setYear(e.target.value)} placeholder="es. 1994" />
            </label>
          </div>

          {itemType === "track" && (
            <label className="brk-field">
              <span>Album di appartenenza (facoltativo)</span>
              <input type="text" value={album} onChange={(e) => setAlbum(e.target.value)} maxLength={200} placeholder="es. Illmatic" />
            </label>
          )}

          <div className="brk-field">
            <span>Stato</span>
            <div className="brk-segmented brk-segmented--full" role="group" aria-label="Stato ascolto">
              {(["Da ascoltare", "Ascoltato"] as const).map((option) => (
                <button key={option} type="button" aria-pressed={status === option} onClick={() => setStatus(option)}>
                  {option === "Ascoltato" ? "Ascoltato ✓" : "Da ascoltare"}
                </button>
              ))}
            </div>
          </div>

          <label className="brk-field">
            <span>Link esterno (facoltativo)</span>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </label>
          {url && /^https?:\/\//i.test(url) && (
            <p className="brk-link-row"><a href={url} target="_blank" rel="noreferrer">Apri link esterno ↗</a></p>
          )}

          <label className="brk-field">
            <span>Note d’ascolto</span>
            <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={24000} placeholder="Groove, arrangiamento, campioni, atmosfera…" />
          </label>

          {error && <p className="brk-error" role="alert">{error}</p>}

          <div className="brk-drawer__actions">
            <button type="submit" className="brk-btn brk-btn--primary" disabled={busy}>
              {busy ? "Salvataggio…" : isNew ? "Salva ascolto" : "Salva modifiche"}
            </button>
            <button type="button" className="brk-btn brk-btn--ghost" onClick={onClose}>Annulla</button>
          </div>

          {entry?.item && (
            <div className="brk-danger-zone">
              {!confirmDelete ? (
                <button type="button" className="brk-btn brk-btn--danger-text" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Elimina dagli Ascolti
                </button>
              ) : (
                <div className="brk-confirm-inline">
                  <span>Rimuovere questa scheda dagli Ascolti?</span>
                  <button type="button" className="brk-btn brk-btn--danger" disabled={busy} onClick={() => void archiveItem()}>
                    Conferma eliminazione
                  </button>
                  <button type="button" className="brk-btn brk-btn--text" onClick={() => setConfirmDelete(false)}>
                    Annulla
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </aside>
    </div>
  );
}
