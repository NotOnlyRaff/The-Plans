import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import { asStringArray, asText, resolveCoverSrc } from "./api";
import { overlayLegacyCatalog } from "./legacy-overlay";

export type BookStatus = "Da leggere" | "Letto";
export type ListeningStatus = "Da ascoltare" | "Ascoltato";
export type ListeningType = "album" | "track";

export interface BookCollectionEntry {
  id: string;
  name: string;
  position: number;
  item: BreakItem;
}

export interface BookEntry {
  key: string;
  source: "personal" | "catalog";
  catalogId?: string;
  item?: BreakItem;
  title: string;
  author: string;
  year: string;
  url: string;
  notes: string;
  coverSrc: string;
  coverUrl: string;
  coverId: string;
  status: BookStatus;
  collectionIds: string[];
}

export interface ListeningEntry {
  key: string;
  source: "personal" | "catalog";
  catalogId?: string;
  item?: BreakItem;
  kind: "release" | "listening";
  itemType: ListeningType;
  title: string;
  artist: string;
  album: string;
  year: string;
  url: string;
  notes: string;
  coverSrc: string;
  coverUrl: string;
  coverId: string;
  status: ListeningStatus;
}

export interface GlossaryEntry {
  key: string;
  source: "personal" | "catalog";
  item?: BreakItem;
  term: string;
  category: string;
  definition: string;
  english: string;
  example: string;
  url: string;
}

export function foldText(text: string): string {
  return text.toLocaleLowerCase("it-IT").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function normalizeBookStatus(state?: string, legacyChecked?: boolean): BookStatus {
  const s = foldText(state ?? "").trim();
  if (s === "letto" || s === "letta" || s === "consultata" || s === "completato" || s === "completata") return "Letto";
  if (s === "da leggere" || s === "da consultare" || s === "in lettura") return "Da leggere";
  return legacyChecked ? "Letto" : "Da leggere";
}

export function normalizeListeningStatus(state?: string, legacyChecked?: boolean): ListeningStatus {
  const s = foldText(state ?? "").trim();
  if (s === "ascoltato" || s === "ascoltata" || s === "analizzato" || s === "preferito" || s === "completato") return "Ascoltato";
  if (s === "da ascoltare" || s === "da approfondire") return "Da ascoltare";
  return legacyChecked ? "Ascoltato" : "Da ascoltare";
}

export function monogramFromTitle(title: string): string {
  const words = title.trim().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return "TB";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

export function buildCollections(rows: readonly BreakItem[]): BookCollectionEntry[] {
  return rows
    .filter((row) => row.kind === "collection" && !row.archivedAt)
    .map((item, idx) => ({
      id: item.id,
      name: item.title,
      position: typeof item.data.position === "number" ? item.data.position : Number(asText(item.data.position) || idx),
      item,
    }))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name, "it-IT"));
}

export function mergeBooks(
  personalRows: readonly BreakItem[],
  catalog?: BreakLegacyCatalog,
  legacyRows: readonly BreakItem[] = [],
  activeCollectionIds?: ReadonlySet<string>,
): BookEntry[] {
  const activePersonal = personalRows.filter((row) => row.kind === "library" && !row.archivedAt);
  const byCatalogId = new Map<string, BreakItem>();
  for (const row of activePersonal) {
    const cid = asText(row.data.catalogId);
    if (cid) byCatalogId.set(cid, row);
  }

  const filterCollections = (ids: string[]) =>
    activeCollectionIds ? ids.filter((id) => activeCollectionIds.has(id)) : ids;

  const entries: BookEntry[] = activePersonal.map((item) => {
    const coverId = asText(item.data.coverId);
    const coverUrlValue = asText(item.data.coverUrl);
    return {
      key: item.id,
      source: "personal",
      catalogId: asText(item.data.catalogId) || undefined,
      item,
      title: item.title,
      author: asText(item.data.author),
      year: asText(item.data.year),
      url: asText(item.data.url),
      notes: item.body,
      coverSrc: resolveCoverSrc(item.data),
      coverUrl: coverUrlValue,
      coverId,
      status: normalizeBookStatus(item.state),
      collectionIds: filterCollections(asStringArray(item.data.collectionIds)),
    };
  });

  if (catalog) {
    const overlay = overlayLegacyCatalog(catalog, [...legacyRows]);
    const seen = new Set<string>();
    for (const resource of overlay.resources) {
      if (foldText(resource.type) !== "libri") continue;
      if (byCatalogId.has(resource.id) || seen.has(resource.id)) continue;
      seen.add(resource.id);
      const prev = overlay.progress[resource.id];
      entries.push({
        key: `catalog:${resource.id}`,
        source: "catalog",
        catalogId: resource.id,
        title: resource.title,
        author: resource.author.split("·")[0]?.trim() || resource.author,
        year: "",
        url: resource.url,
        notes: [resource.description, prev?.note].filter(Boolean).join("\n\n"),
        coverSrc: resource.image || "",
        coverUrl: resource.image || "",
        coverId: "",
        status: normalizeBookStatus(undefined, prev?.checked),
        collectionIds: [],
      });
    }
  }

  return entries;
}

export function mergeListening(
  releaseRows: readonly BreakItem[],
  listeningRows: readonly BreakItem[],
  catalog?: BreakLegacyCatalog,
  legacyRows: readonly BreakItem[] = [],
): ListeningEntry[] {
  const personal = [...releaseRows, ...listeningRows]
    .filter((row) => (row.kind === "release" || row.kind === "listening") && !row.archivedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const byCatalogId = new Map<string, BreakItem>();
  for (const row of personal) {
    const cid = asText(row.data.catalogId);
    if (cid) byCatalogId.set(cid, row);
  }

  const entries: ListeningEntry[] = personal.map((item) => {
    const rawType = asText(item.data.itemType);
    const itemType: ListeningType = rawType === "track" || rawType === "album"
      ? rawType
      : item.kind === "listening" ? "track" : "album";
    const coverId = asText(item.data.coverId);
    const coverUrlValue = asText(item.data.coverUrl);
    return {
      key: item.id,
      source: "personal",
      catalogId: asText(item.data.catalogId) || undefined,
      item,
      kind: item.kind as "release" | "listening",
      itemType,
      title: item.title,
      artist: asText(item.data.artist),
      album: asText(item.data.album),
      year: asText(item.data.year),
      url: asText(item.data.url),
      notes: item.body || asText(item.data.observations),
      coverSrc: resolveCoverSrc(item.data),
      coverUrl: coverUrlValue,
      coverId,
      status: normalizeListeningStatus(item.state),
    };
  });

  if (catalog) {
    const overlay = overlayLegacyCatalog(catalog, [...legacyRows]);
    for (const album of catalog.albums) {
      if (byCatalogId.has(album.id)) continue;
      const prev = overlay.progress[album.id];
      entries.push({
        key: `catalog:${album.id}`,
        source: "catalog",
        catalogId: album.id,
        kind: "release",
        itemType: "album",
        title: album.title,
        artist: album.artist,
        album: "",
        year: album.year ? String(album.year) : "",
        url: "",
        notes: [album.description, prev?.note].filter(Boolean).join("\n\n"),
        coverSrc: "",
        coverUrl: "",
        coverId: "",
        status: normalizeListeningStatus(undefined, prev?.checked),
      });
    }
    for (const assignment of catalog.assignments) {
      if (byCatalogId.has(assignment.id)) continue;
      const prev = overlay.progress[assignment.id];
      entries.push({
        key: `catalog:${assignment.id}`,
        source: "catalog",
        catalogId: assignment.id,
        kind: "listening",
        itemType: "track",
        title: assignment.title,
        artist: assignment.artist,
        album: "",
        year: assignment.year ? String(assignment.year) : "",
        url: "",
        notes: [assignment.description, prev?.note].filter(Boolean).join("\n\n"),
        coverSrc: "",
        coverUrl: "",
        coverId: "",
        status: normalizeListeningStatus(undefined, prev?.checked),
      });
    }
  }

  return entries;
}

export function mergeGlossary(
  personalRows: readonly BreakItem[],
  catalog?: BreakLegacyCatalog,
): GlossaryEntry[] {
  const personal: GlossaryEntry[] = personalRows
    .filter((row) => row.kind === "glossary" && !row.archivedAt)
    .map((item) => ({
      key: item.id,
      source: "personal",
      item,
      term: item.title,
      category: asText(item.data.category) || "Personale",
      definition: item.body,
      english: asText(item.data.english),
      example: asText(item.data.example),
      url: asText(item.data.url),
    }));

  const catalogEntries: GlossaryEntry[] = (catalog?.glossary ?? []).map((row) => ({
    key: `catalog:${row.id}`,
    source: "catalog",
    term: row.term,
    category: row.category,
    definition: row.definition,
    english: "",
    example: "",
    url: "",
  }));

  return [...personal, ...catalogEntries].sort((a, b) => a.term.localeCompare(b.term, "it-IT", { sensitivity: "base" }));
}

export function glossaryLetter(term: string): string {
  const clean = foldText(term).trim();
  const first = clean[0]?.toUpperCase() ?? "#";
  return /^[A-Z]$/u.test(first) ? first : "#";
}
