import { useMemo } from "react";
import { breakHref, useBreakRows, useCatalog } from "../api";
import { buildCollections, mergeBooks, mergeGlossary, mergeListening } from "../libraryModel";
import { BooksView } from "./BooksView";
import { GlossaryView } from "./GlossaryView";
import { ListeningView } from "./ListeningView";

export type BibliotecaView = "libri" | "ascolti" | "glossario";

function parseView(value: string | null, fallback: BibliotecaView = "libri"): BibliotecaView {
  if (value === "libri" || value === "ascolti" || value === "glossario") return value;
  return fallback;
}

export function BreakLibrary({ query, initialView = "libri" }: { query: URLSearchParams; initialView?: BibliotecaView }) {
  const activeView = parseView(query.get("vista"), initialView);
  const catalog = useCatalog();
  const books = useBreakRows("library");
  const collections = useBreakRows("collection");
  const releases = useBreakRows("release");
  const listenings = useBreakRows("listening");
  const glossary = useBreakRows("glossary");
  const legacy = useBreakRows("legacy");

  const activeCollectionIds = useMemo(() => new Set(buildCollections(collections.data ?? []).map((c) => c.id)), [collections.data]);
  const bookCount = useMemo(
    () => mergeBooks(books.data ?? [], catalog.data, legacy.data ?? [], activeCollectionIds).length,
    [books.data, catalog.data, legacy.data, activeCollectionIds],
  );
  const listeningCount = useMemo(
    () => mergeListening(releases.data ?? [], listenings.data ?? [], catalog.data, legacy.data ?? []).length,
    [releases.data, listenings.data, catalog.data, legacy.data],
  );
  const glossaryCount = useMemo(
    () => mergeGlossary(glossary.data ?? [], catalog.data).length,
    [glossary.data, catalog.data],
  );

  const tabs: { id: BibliotecaView; label: string; count: number }[] = [
    { id: "libri", label: "Libri", count: bookCount },
    { id: "ascolti", label: "Ascolti", count: listeningCount },
    { id: "glossario", label: "Glossario", count: glossaryCount },
  ];

  return (
    <div className="brk-library">
      <header className="brk-library__header">
        <div>
          <p className="brk-eyebrow">THE BREAK · BIBLIOTECA</p>
          <h1 id="page-title" tabIndex={-1}>Biblioteca</h1>
        </div>
        <nav className="brk-library__tabs" aria-label="Viste della Biblioteca">
          {tabs.map((tab) => (
            <a
              key={tab.id}
              href={breakHref("biblioteca", { vista: tab.id })}
              aria-current={activeView === tab.id ? "page" : undefined}
            >
              <span>{tab.label}</span>
              <span className="brk-tab-count">{tab.count}</span>
            </a>
          ))}
        </nav>
      </header>

      {activeView === "libri" && (
        <BooksView
          booksRows={books.data ?? []}
          collectionRows={collections.data ?? []}
          legacyRows={legacy.data ?? []}
          catalog={catalog.data}
          loading={books.loading || collections.loading || catalog.loading}
          error={books.error || collections.error || catalog.error}
        />
      )}

      {activeView === "ascolti" && (
        <ListeningView
          releaseRows={releases.data ?? []}
          listeningRows={listenings.data ?? []}
          legacyRows={legacy.data ?? []}
          catalog={catalog.data}
          loading={releases.loading || listenings.loading || catalog.loading}
          error={releases.error || listenings.error || catalog.error}
        />
      )}

      {activeView === "glossario" && (
        <GlossaryView
          glossaryRows={glossary.data ?? []}
          catalog={catalog.data}
          loading={glossary.loading || catalog.loading}
          error={glossary.error || catalog.error}
        />
      )}
    </div>
  );
}
