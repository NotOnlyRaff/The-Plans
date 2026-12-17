import { useMemo, useState } from "react";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import { addBreak, changeBreak } from "../api";
import { foldText, glossaryLetter, mergeGlossary, type GlossaryEntry } from "../libraryModel";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

interface Props {
  glossaryRows: readonly BreakItem[];
  catalog?: BreakLegacyCatalog;
  loading: boolean;
  error?: string;
}

export function GlossaryView({ glossaryRows, catalog, loading, error }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [letter, setLetter] = useState<string>("all");
  const [editing, setEditing] = useState<GlossaryEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState("");

  const entries = useMemo(() => mergeGlossary(glossaryRows, catalog), [glossaryRows, catalog]);
  const categories = useMemo(
    () => [...new Set(entries.map((entry) => entry.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "it-IT")),
    [entries],
  );

  const availableLetters = useMemo(() => new Set(entries.map((entry) => glossaryLetter(entry.term))), [entries]);

  const filtered = useMemo(() => {
    const phrase = foldText(query.trim());
    return entries.filter((entry) => {
      if (category && entry.category !== category) return false;
      if (letter !== "all" && glossaryLetter(entry.term) !== letter) return false;
      if (phrase && !foldText(`${entry.term} ${entry.definition} ${entry.english} ${entry.example}`).includes(phrase)) return false;
      return true;
    });
  }, [entries, category, letter, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, GlossaryEntry[]>();
    for (const entry of filtered) {
      const key = glossaryLetter(entry.term);
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  return (
    <section className="brk-view" aria-label="Glossario musicale">
      <div className="brk-toolbar">
        <div className="brk-controls-row">
          <label className="brk-search">
            <span className="sr-only">Cerca termine o definizione</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca termine o definizione…"
            />
          </label>

          <label className="brk-select">
            <span className="sr-only">Categoria</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filtra per categoria">
              <option value="">Tutte le categorie</option>
              {categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          </label>

          <button
            type="button"
            className="brk-btn brk-btn--primary"
            onClick={() => { setAdding(true); setEditing(null); setFeedback(""); }}
          >
            + Aggiungi termine
          </button>
        </div>

        <nav className="brk-alpha-bar" aria-label="Indice alfabetico">
          <button type="button" aria-pressed={letter === "all"} onClick={() => setLetter("all")}>Tutte</button>
          {alphabet.map((char) => {
            const has = availableLetters.has(char);
            return (
              <button
                key={char}
                type="button"
                disabled={!has}
                aria-pressed={letter === char}
                onClick={() => setLetter(letter === char ? "all" : char)}
              >
                {char}
              </button>
            );
          })}
          {availableLetters.has("#") && (
            <button type="button" aria-pressed={letter === "#"} onClick={() => setLetter(letter === "#" ? "all" : "#")}>#</button>
          )}
        </nav>
      </div>

      {feedback && <p className="brk-notice" role="status">{feedback}</p>}
      {error && <p className="brk-error" role="alert">{error}</p>}
      {loading && entries.length === 0 && <p className="brk-status" role="status">Caricamento glossario…</p>}

      {!loading && grouped.length === 0 ? (
        <div className="brk-empty">
          <p className="brk-empty__kicker">GLOSSARIO MUSICALE</p>
          <h3>Nessun termine corrisponde alla ricerca.</h3>
          <p>Puoi azzerare i filtri oppure aggiungere una nuova voce personale al dizionario.</p>
          <div className="brk-empty__actions">
            <button type="button" className="brk-btn brk-btn--ghost" onClick={() => { setQuery(""); setCategory(""); setLetter("all"); }}>
              Mostra tutti i termini
            </button>
          </div>
        </div>
      ) : (
        <div className="brk-glossary-groups">
          {grouped.map(([groupLetter, groupEntries]) => (
            <section key={groupLetter} className="brk-glossary-section" aria-label={`Lettera ${groupLetter}`}>
              <h3 className="brk-glossary-letter">{groupLetter}</h3>
              <dl className="brk-glossary-list">
                {groupEntries.map((entry) => (
                  <div key={entry.key} className={`brk-glossary-entry ${entry.source === "personal" ? "brk-glossary-entry--personal" : ""}`}>
                    <dt>
                      <span className="brk-glossary-term">{entry.term}</span>
                      {entry.english && <span className="brk-glossary-en">({entry.english})</span>}
                      <span className="brk-glossary-badges">
                        <span className="brk-tag">{entry.category}</span>
                        <span className={`brk-tag ${entry.source === "personal" ? "brk-tag--personal" : "brk-tag--catalog"}`}>
                          {entry.source === "personal" ? "Personale" : "Catalogo"}
                        </span>
                      </span>
                      {entry.source === "personal" && (
                        <button
                          type="button"
                          className="brk-glossary-edit"
                          onClick={() => { setEditing(entry); setAdding(false); }}
                        >
                          Modifica
                        </button>
                      )}
                    </dt>
                    <dd>
                      <p>{entry.definition}</p>
                      {entry.example && <p className="brk-glossary-example"><em>Esempio:</em> {entry.example}</p>}
                      {entry.url && /^https?:\/\//i.test(entry.url) && (
                        <p className="brk-glossary-ref"><a href={entry.url} target="_blank" rel="noreferrer">Riferimento ↗</a></p>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}

      {(adding || editing) && (
        <GlossaryDrawer
          entry={editing}
          categories={categories}
          onClose={() => { setAdding(false); setEditing(null); }}
          onSaved={(message) => { setFeedback(message); setAdding(false); setEditing(null); }}
        />
      )}
    </section>
  );
}

function GlossaryDrawer({
  entry,
  categories,
  onClose,
  onSaved,
}: {
  entry: GlossaryEntry | null;
  categories: readonly string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isNew = !entry;
  const [term, setTerm] = useState(entry?.term ?? "");
  const [category, setCategory] = useState(entry?.category ?? "Personale");
  const [definition, setDefinition] = useState(entry?.definition ?? "");
  const [english, setEnglish] = useState(entry?.english ?? "");
  const [example, setExample] = useState(entry?.example ?? "");
  const [url, setUrl] = useState(entry?.url ?? "");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!term.trim() || !definition.trim()) {
      setError("Inserisci sia il termine sia la definizione.");
      return;
    }
    setBusy(true);
    setError("");
    const data: Record<string, unknown> = {
      category: category.trim() || "Personale",
      english: english.trim(),
      example: example.trim(),
      url: url.trim(),
    };
    try {
      if (entry?.item) {
        await changeBreak(entry.item, { title: term.trim(), body: definition.trim(), data });
        onSaved(`Voce aggiornata: «${term.trim()}».`);
      } else {
        await addBreak("glossary", { title: term.trim(), body: definition.trim(), data });
        onSaved(`Nuovo termine aggiunto al Glossario: «${term.trim()}».`);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!entry?.item) return;
    setBusy(true);
    setError("");
    try {
      await changeBreak(entry.item, { archived: true });
      onSaved(`Voce «${entry.term}» rimossa dal Glossario.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Eliminazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="brk-drawer-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="brk-drawer" role="dialog" aria-modal="true" aria-label={isNew ? "Nuovo termine del glossario" : `Modifica ${entry.term}`}>
        <header className="brk-drawer__head">
          <div>
            <p className="brk-drawer__eyebrow">{isNew ? "NUOVA VOCE PERSONALE" : "VOCE PERSONALE"}</p>
            <h2>{isNew ? "Aggiungi al Glossario" : entry.term}</h2>
          </div>
          <button type="button" className="brk-icon-close" onClick={onClose} aria-label="Chiudi pannello">✕</button>
        </header>

        <form className="brk-drawer__body" onSubmit={(event) => void save(event)}>
          <label className="brk-field">
            <span>Termine *</span>
            <input type="text" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={200} required autoFocus={isNew} />
          </label>

          <div className="brk-field-row">
            <label className="brk-field">
              <span>Categoria</span>
              <input type="text" list="brk-glossary-categories" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={120} />
              <datalist id="brk-glossary-categories">
                {categories.map((cat) => <option key={cat} value={cat} />)}
              </datalist>
            </label>
            <label className="brk-field">
              <span>Equivalente inglese</span>
              <input type="text" value={english} onChange={(e) => setEnglish(e.target.value)} maxLength={120} />
            </label>
          </div>

          <label className="brk-field">
            <span>Definizione *</span>
            <textarea rows={4} value={definition} onChange={(e) => setDefinition(e.target.value)} maxLength={12000} required />
          </label>

          <label className="brk-field">
            <span>Esempio pratico (facoltativo)</span>
            <textarea rows={2} value={example} onChange={(e) => setExample(e.target.value)} maxLength={2000} />
          </label>

          <label className="brk-field">
            <span>Riferimento esterno (facoltativo)</span>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </label>

          {error && <p className="brk-error" role="alert">{error}</p>}

          <div className="brk-drawer__actions">
            <button type="submit" className="brk-btn brk-btn--primary" disabled={busy}>
              {busy ? "Salvataggio…" : isNew ? "Salva termine" : "Salva modifiche"}
            </button>
            <button type="button" className="brk-btn brk-btn--ghost" onClick={onClose}>Annulla</button>
          </div>

          {entry?.item && (
            <div className="brk-danger-zone">
              {!confirmDelete ? (
                <button type="button" className="brk-btn brk-btn--danger-text" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  Elimina voce personale
                </button>
              ) : (
                <div className="brk-confirm-inline">
                  <span>Eliminare «{entry.term}»?</span>
                  <button type="button" className="brk-btn brk-btn--danger" disabled={busy} onClick={() => void remove()}>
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
