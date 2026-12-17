import { useEffect, useMemo, useRef, useState } from "react";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import { addBreak, bootstrapBookCollections, changeBreak, reorderBookCollections } from "../api";
import { buildCollections, foldText, mergeBooks, type BookCollectionEntry, type BookEntry, type BookStatus } from "../libraryModel";
import { BookCoverArt, CoverPickerField } from "./CoverMedia";

interface Props {
  booksRows: readonly BreakItem[];
  collectionRows: readonly BreakItem[];
  legacyRows: readonly BreakItem[];
  catalog?: BreakLegacyCatalog;
  loading: boolean;
  error?: string;
}

export function BooksView({ booksRows, collectionRows, legacyRows, catalog, loading, error }: Props) {
  const bootstrapped = useRef(false);
  const [selectedCollection, setSelectedCollection] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | BookStatus>("all");
  const [query, setQuery] = useState("");
  const [drawerBookKey, setDrawerBookKey] = useState<string | null>(null);
  const [addingBook, setAddingBook] = useState(false);
  const [managingCollections, setManagingCollections] = useState(false);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (bootstrapped.current || loading || error) return;
    if (collectionRows.length === 0) {
      bootstrapped.current = true;
      void bootstrapBookCollections().catch(() => { bootstrapped.current = false; });
    } else {
      bootstrapped.current = true;
    }
  }, [collectionRows.length, loading, error]);

  const collections = useMemo(() => buildCollections(collectionRows), [collectionRows]);
  const activeCollectionSet = useMemo(() => new Set(collections.map((c) => c.id)), [collections]);
  const allBooks = useMemo(
    () => mergeBooks(booksRows, catalog, legacyRows, activeCollectionSet),
    [booksRows, catalog, legacyRows, activeCollectionSet],
  );

  // If the selected collection was deleted, fall back to "all"
  const activeCollection = useMemo(
    () => collections.find((c) => c.id === selectedCollection),
    [collections, selectedCollection],
  );
  const effectiveCollectionId = activeCollection ? activeCollection.id : "all";

  const collectionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of collections) counts.set(c.id, 0);
    for (const book of allBooks) {
      for (const id of book.collectionIds) {
        if (counts.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return counts;
  }, [allBooks, collections]);

  const phrase = foldText(query.trim());
  const filteredBooks = allBooks.filter((book) => {
    if (effectiveCollectionId !== "all" && !book.collectionIds.includes(effectiveCollectionId)) return false;
    if (statusFilter !== "all" && book.status !== statusFilter) return false;
    if (phrase && !foldText(`${book.title} ${book.author}`).includes(phrase)) return false;
    return true;
  });

  const activeBook = drawerBookKey ? allBooks.find((b) => b.key === drawerBookKey) ?? null : null;

  async function toggleStatus(book: BookEntry) {
    const nextStatus: BookStatus = book.status === "Letto" ? "Da leggere" : "Letto";
    setTogglingKey(book.key);
    setActionError("");
    try {
      if (book.item) {
        await changeBreak(book.item, { state: nextStatus });
      } else {
        await addBreak("library", {
          title: book.title,
          body: book.notes,
          state: nextStatus,
          data: {
            type: "Libri",
            author: book.author,
            ...(book.url ? { url: book.url } : {}),
            ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
            ...(book.catalogId ? { catalogId: book.catalogId } : {}),
            collectionIds: book.collectionIds,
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
    <section className="brk-view" aria-label="Scaffale libri">
      <div className="brk-toolbar">
        <div className="brk-collections" role="tablist" aria-label="Raccolte libri">
          <button
            type="button"
            role="tab"
            aria-selected={effectiveCollectionId === "all"}
            className="brk-pill"
            onClick={() => setSelectedCollection("all")}
          >
            Tutte <span>{allBooks.length}</span>
          </button>
          {collections.map((collection) => (
            <button
              key={collection.id}
              type="button"
              role="tab"
              aria-selected={effectiveCollectionId === collection.id}
              className="brk-pill"
              onClick={() => setSelectedCollection(collection.id)}
            >
              {collection.name} <span>{collectionCounts.get(collection.id) ?? 0}</span>
            </button>
          ))}
          <button
            type="button"
            className="brk-pill brk-pill--subtle"
            onClick={() => setManagingCollections(true)}
            aria-label="Gestisci raccolte"
          >
            + Raccolte
          </button>
        </div>

        <div className="brk-controls-row">
          <label className="brk-search">
            <span className="sr-only">Cerca per titolo o autore</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca titolo o autore…"
            />
          </label>

          <div className="brk-segmented" role="group" aria-label="Stato di lettura">
            {(["all", "Da leggere", "Letto"] as const).map((status) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                onClick={() => setStatusFilter(status)}
              >
                {status === "all" ? "Tutti" : status === "Letto" ? "Letti" : "Da leggere"}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="brk-btn brk-btn--primary"
            onClick={() => { setAddingBook(true); setDrawerBookKey(null); setFeedback(""); }}
          >
            + Aggiungi libro
          </button>
        </div>
      </div>

      {feedback && <p className="brk-notice" role="status">{feedback}</p>}
      {(error || actionError) && <p className="brk-error" role="alert">{error || actionError}</p>}
      {loading && allBooks.length === 0 && <p className="brk-status" role="status">Caricamento biblioteca…</p>}

      {!loading && filteredBooks.length === 0 ? (
        <div className="brk-empty">
          <p className="brk-empty__kicker">
            {activeCollection ? `RACCOLTA · ${activeCollection.name.toUpperCase()}` : "SCAFFALE LIBRI"}
          </p>
          <h3>
            {query || statusFilter !== "all"
              ? "Nessun libro corrisponde ai filtri attuali."
              : activeCollection
                ? `La raccolta «${activeCollection.name}» è ancora vuota.`
                : "Nessun libro nello scaffale."}
          </h3>
          <p>
            {query || statusFilter !== "all"
              ? "Prova a svuotare la ricerca o cambiare filtro di lettura."
              : "Aggiungi il primo titolo con copertina, note e raccolte condivise."}
          </p>
          <div className="brk-empty__actions">
            {(query || statusFilter !== "all") ? (
              <button type="button" className="brk-btn brk-btn--ghost" onClick={() => { setQuery(""); setStatusFilter("all"); }}>
                Reimposta filtri
              </button>
            ) : (
              <button type="button" className="brk-btn brk-btn--primary" onClick={() => setAddingBook(true)}>
                Aggiungi il primo libro
              </button>
            )}
          </div>
        </div>
      ) : (
        <ul className="brk-shelf-grid">
          {filteredBooks.map((book) => {
            const read = book.status === "Letto";
            return (
              <li key={book.key} className="brk-book-card">
                <button
                  type="button"
                  className="brk-book-card__trigger"
                  onClick={() => { setDrawerBookKey(book.key); setAddingBook(false); }}
                >
                  <BookCoverArt src={book.coverSrc} title={book.title} author={book.author} />
                  <div className="brk-book-card__meta">
                    <h3 title={book.title}>{book.title}</h3>
                    <p>{book.author || "Autore non indicato"}</p>
                  </div>
                </button>
                <div className="brk-book-card__footer">
                  <button
                    type="button"
                    className={`brk-state-pill ${read ? "brk-state-pill--done" : ""}`}
                    disabled={togglingKey === book.key}
                    aria-pressed={read}
                    onClick={() => void toggleStatus(book)}
                  >
                    {read ? "Letto ✓" : "Da leggere"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {(addingBook || activeBook) && (
        <BookDrawer
          book={activeBook}
          collections={collections}
          defaultCollectionId={effectiveCollectionId !== "all" ? effectiveCollectionId : undefined}
          viewingCollection={activeCollection}
          onClose={() => { setAddingBook(false); setDrawerBookKey(null); }}
          onSaved={(message) => { setFeedback(message); setAddingBook(false); setDrawerBookKey(null); }}
        />
      )}

      {managingCollections && (
        <CollectionsDrawer
          collections={collections}
          counts={collectionCounts}
          onClose={() => setManagingCollections(false)}
          onDeleted={(deletedId) => {
            if (selectedCollection === deletedId) setSelectedCollection("all");
          }}
        />
      )}
    </section>
  );
}

function BookDrawer({
  book,
  collections,
  defaultCollectionId,
  viewingCollection,
  onClose,
  onSaved,
}: {
  book: BookEntry | null;
  collections: readonly BookCollectionEntry[];
  defaultCollectionId?: string;
  viewingCollection?: BookCollectionEntry;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isNew = !book;
  const [title, setTitle] = useState(book?.title ?? "");
  const [author, setAuthor] = useState(book?.author ?? "");
  const [year, setYear] = useState(book?.year ?? "");
  const [url, setUrl] = useState(book?.url ?? "");
  const [notes, setNotes] = useState(book?.notes ?? "");
  const [status, setStatus] = useState<BookStatus>(book?.status ?? "Da leggere");
  const [coverId, setCoverId] = useState(book?.coverId ?? "");
  const [coverUrlValue, setCoverUrlValue] = useState(book?.coverUrl ?? "");
  const [collectionIds, setCollectionIds] = useState<string[]>(
    book ? book.collectionIds : defaultCollectionId ? [defaultCollectionId] : [],
  );
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  function toggleCollection(id: string) {
    setCollectionIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) { setError("Inserisci il titolo del libro."); return; }
    setBusy(true);
    setError("");
    const data: Record<string, unknown> = {
      type: "Libri",
      author: author.trim(),
      year: year.trim(),
      url: url.trim(),
      coverId: coverId.trim(),
      coverUrl: coverId ? "" : coverUrlValue.trim(),
      collectionIds,
      ...(book?.catalogId ? { catalogId: book.catalogId } : {}),
    };
    try {
      if (book?.item) {
        await changeBreak(book.item, { title: title.trim(), body: notes, state: status, data });
        onSaved(`Scheda aggiornata: «${title.trim()}».`);
      } else {
        await addBreak("library", { title: title.trim(), body: notes, state: status, data });
        onSaved(`Libro aggiunto alla Biblioteca: «${title.trim()}».`);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function removeFromCurrentCollection() {
    if (!book?.item || !viewingCollection) return;
    setBusy(true);
    setError("");
    try {
      const nextIds = book.collectionIds.filter((id) => id !== viewingCollection.id);
      await changeBreak(book.item, {
        data: { ...book.item.data, collectionIds: nextIds },
      });
      onSaved(`«${book.title}» rimosso dalla raccolta «${viewingCollection.name}».`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Rimozione dalla raccolta non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  async function archiveGlobally() {
    if (!book?.item) return;
    setBusy(true);
    setError("");
    try {
      await changeBreak(book.item, { archived: true });
      onSaved(`«${book.title}» eliminato dalla Biblioteca.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Eliminazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brk-drawer-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="brk-drawer" role="dialog" aria-modal="true" aria-label={isNew ? "Nuovo libro" : `Dettaglio libro ${book.title}`}>
        <header className="brk-drawer__head">
          <div>
            <p className="brk-drawer__eyebrow">{isNew ? "NUOVO LIBRO" : book.source === "catalog" ? "CATALOGO · SCHEDA LIBRO" : "SCHEDA LIBRO"}</p>
            <h2>{isNew ? "Aggiungi alla Biblioteca" : book.title}</h2>
          </div>
          <button type="button" className="brk-icon-close" onClick={onClose} aria-label="Chiudi pannello">✕</button>
        </header>

        <form className="brk-drawer__body" onSubmit={(event) => void save(event)}>
          <CoverPickerField
            aspect="book"
            titlePreview={title}
            subtitlePreview={author}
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
              <span>Autore / Autori</span>
              <input type="text" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={200} />
            </label>
            <label className="brk-field brk-field--narrow">
              <span>Anno</span>
              <input type="number" min={1800} max={2200} value={year} onChange={(e) => setYear(e.target.value)} placeholder="es. 2009" />
            </label>
          </div>

          <div className="brk-field">
            <span>Stato di lettura</span>
            <div className="brk-segmented brk-segmented--full" role="group" aria-label="Stato di lettura">
              {(["Da leggere", "Letto"] as const).map((option) => (
                <button key={option} type="button" aria-pressed={status === option} onClick={() => setStatus(option)}>
                  {option === "Letto" ? "Letto ✓" : "Da leggere"}
                </button>
              ))}
            </div>
          </div>

          <fieldset className="brk-fieldset">
            <legend>Raccolte (un libro può appartenere a più raccolte)</legend>
            {collections.length === 0 ? (
              <p className="brk-hint">Nessuna raccolta disponibile.</p>
            ) : (
              <div className="brk-check-grid">
                {collections.map((collection) => (
                  <label key={collection.id} className="brk-check-pill">
                    <input
                      type="checkbox"
                      checked={collectionIds.includes(collection.id)}
                      onChange={() => toggleCollection(collection.id)}
                    />
                    <span>{collection.name}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <label className="brk-field">
            <span>Link esterno (facoltativo)</span>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </label>
          {url && /^https?:\/\//i.test(url) && (
            <p className="brk-link-row"><a href={url} target="_blank" rel="noreferrer">Apri fonte esterna ↗</a></p>
          )}

          <label className="brk-field">
            <span>Note personali</span>
            <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={24000} placeholder="Appunti, capitoli chiave, citazioni…" />
          </label>

          {error && <p className="brk-error" role="alert">{error}</p>}

          <div className="brk-drawer__actions">
            <button type="submit" className="brk-btn brk-btn--primary" disabled={busy}>
              {busy ? "Salvataggio…" : isNew ? "Salva libro" : "Salva modifiche"}
            </button>
            <button type="button" className="brk-btn brk-btn--ghost" onClick={onClose}>Annulla</button>
          </div>

          {book?.item && (
            <div className="brk-danger-zone">
              {viewingCollection && book.collectionIds.includes(viewingCollection.id) && (
                <button
                  type="button"
                  className="brk-btn brk-btn--ghost"
                  disabled={busy}
                  onClick={() => void removeFromCurrentCollection()}
                >
                  Rimuovi da «{viewingCollection.name}»
                </button>
              )}
              {!confirmDelete ? (
                <button type="button" className="brk-btn brk-btn--danger-text" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Elimina dalla Biblioteca
                </button>
              ) : (
                <div className="brk-confirm-inline">
                  <span>Eliminare questo libro da tutta la Biblioteca?</span>
                  <button type="button" className="brk-btn brk-btn--danger" disabled={busy} onClick={() => void archiveGlobally()}>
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

function CollectionsDrawer({
  collections,
  counts,
  onClose,
  onDeleted,
}: {
  collections: readonly BookCollectionEntry[];
  counts: ReadonlyMap<string, number>;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function createCollection(event: React.FormEvent) {
    event.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      const nextPosition = collections.reduce((max, c) => Math.max(max, c.position), -1) + 1;
      await addBreak("collection", { title: clean, data: { position: nextPosition } });
      setNewName("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Creazione raccolta non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  async function saveRename(entry: BookCollectionEntry) {
    const clean = editingName.trim();
    if (!clean) return;
    setBusy(true);
    setError("");
    try {
      await changeBreak(entry.item, { title: clean });
      setEditingId(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Rinomina non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  async function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= collections.length) return;
    const ids = collections.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved!);
    setBusy(true);
    setError("");
    try {
      await reorderBookCollections(ids);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Riordino non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: BookCollectionEntry) {
    setBusy(true);
    setError("");
    try {
      await changeBreak(entry.item, { archived: true });
      onDeleted(entry.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Eliminazione raccolta non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brk-drawer-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="brk-drawer" role="dialog" aria-modal="true" aria-label="Gestione raccolte libri">
        <header className="brk-drawer__head">
          <div>
            <p className="brk-drawer__eyebrow">RACCOLTE</p>
            <h2>Gestisci raccolte</h2>
          </div>
          <button type="button" className="brk-icon-close" onClick={onClose} aria-label="Chiudi gestione raccolte">✕</button>
        </header>

        <div className="brk-drawer__body">
          <form className="brk-inline-create" onSubmit={(event) => void createCollection(event)}>
            <label className="brk-field">
              <span>Nuova raccolta</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="es. Produzione, Biografie, Teoria…"
                maxLength={80}
              />
            </label>
            <button type="submit" className="brk-btn brk-btn--primary" disabled={busy || !newName.trim()}>
              Crea
            </button>
          </form>

          {error && <p className="brk-error" role="alert">{error}</p>}

          <ul className="brk-collection-manager">
            {collections.map((entry, index) => (
              <li key={entry.id}>
                {editingId === entry.id ? (
                  <div className="brk-collection-manager__edit">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={80}
                      aria-label="Nuovo nome raccolta"
                    />
                    <button type="button" className="brk-btn brk-btn--primary" disabled={busy} onClick={() => void saveRename(entry)}>Salva</button>
                    <button type="button" className="brk-btn brk-btn--text" onClick={() => setEditingId(null)}>Annulla</button>
                  </div>
                ) : (
                  <>
                    <div className="brk-collection-manager__info">
                      <strong>{entry.name}</strong>
                      <span>{counts.get(entry.id) ?? 0} libri</span>
                    </div>
                    <div className="brk-collection-manager__actions">
                      <button type="button" disabled={busy || index === 0} onClick={() => void move(index, -1)} aria-label={`Sposta su ${entry.name}`}>↑</button>
                      <button type="button" disabled={busy || index === collections.length - 1} onClick={() => void move(index, 1)} aria-label={`Sposta giù ${entry.name}`}>↓</button>
                      <button type="button" disabled={busy} onClick={() => { setEditingId(entry.id); setEditingName(entry.name); }}>Rinomina</button>
                      <button type="button" className="brk-btn--danger-inline" disabled={busy} onClick={() => void remove(entry)}>Elimina</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="brk-hint">Eliminare una raccolta non elimina i libri contenuti: restano sempre disponibili in «Tutte».</p>
        </div>
      </aside>
    </div>
  );
}
