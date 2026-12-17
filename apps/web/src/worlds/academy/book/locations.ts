import type { AcademyModule, AcademySubject } from "@the-plan/contracts/world-academy";
import { moduleLabel, moduleSlug, slugModule } from "../api";

/**
 * Sprint 07 · THE ACADEMY book geometry: where a route is in the book. Pure functions, unit-tested.
 * The permanent front pages come first, in a fixed order; then one chapter per subject (opening spread + one spread per
 * visible module). The order decides the direction of a page turn, the folio numbers and the side of every bookmark.
 */
export const frontPages = [
  { id: "frontispiece", path: "", label: "Frontespizio" },
  { id: "index", path: "materie", label: "Materie" },
  { id: "planner", path: "agenda", label: "Agenda" },
  { id: "timetable", path: "orario", label: "Orario lezioni" },
  { id: "exams", path: "esami", label: "Appelli" },
  { id: "career", path: "carriera", label: "Carriera universitaria" },
  { id: "archive", path: "archivio", label: "Archivio" },
] as const;
export type FrontPageId = (typeof frontPages)[number]["id"];

export type BookLocation =
  | { kind: "front"; page: FrontPageId }
  | { kind: "chapter"; subjectId: string; module: string }
  | { kind: "page"; pageId: string }
  | { kind: "topic"; topicId: string }
  | { kind: "search"; q: string }
  | { kind: "study"; tool: string; id: string }
  | { kind: "live" }
  | { kind: "unknown"; path: string };

/** Parses the sub-path after `#/mondo/academy/`, including bookmarks saved before the navigation changed. */
export function parseLocation(path: string, query: URLSearchParams = new URLSearchParams()): BookLocation {
  const [first = "", second = "", third = ""] = path.split("/");
  const canonical = first === "indice" || first === "segnalibri" ? "materie" : first === "planner" ? "agenda" : first;
  const front = frontPages.find((p) => p.path === canonical);
  if (front && !second) return { kind: "front", page: front.id };
  if (first === "capitolo" && second) return { kind: "chapter", subjectId: second, module: third ? slugModule[third] ?? "unknown" : "intro" };
  if (first === "pagina" && second) return { kind: "page", pageId: second };
  if (first === "argomento" && second) return { kind: "topic", topicId: second };
  if (first === "cerca") return { kind: "search", q: query.get("q") ?? "" };
  if (first === "studio" && second && third) return { kind: "study", tool: second, id: third };
  if (first === "sessione") return { kind: "live" };
  return { kind: "unknown", path };
}

export function chapterPath(subjectId: string, module = "intro") {
  const slug = moduleSlug[module] ?? "";
  return `capitolo/${subjectId}${slug ? `/${slug}` : ""}`;
}

export const visibleModules = (modules: AcademyModule[]) => modules.filter((m) => m.visible && m.key !== "intro").map((m) => m.key);

/** Ordered spreads of the book: front pages, then every chapter's opening and visible modules. */
export function spreads(subjects: Pick<AcademySubject, "id" | "title" | "modules">[]) {
  const list: { key: string; label: string; subjectId: string | null }[] = frontPages.map((p) => ({ key: `front:${p.id}`, label: p.label, subjectId: null }));
  for (const s of subjects) {
    list.push({ key: `chapter:${s.id}:intro`, label: s.title, subjectId: s.id });
    for (const m of visibleModules(s.modules)) list.push({ key: `chapter:${s.id}:${m}`, label: `${s.title} · ${moduleLabel[m]}`, subjectId: s.id });
  }
  return list;
}

/** Key of a location in the spread list; a note page belongs to its chapter's notes, a topic to its chapter's program. */
export function locationKey(location: BookLocation, pageSubject?: string | null) {
  if (location.kind === "front") return `front:${location.page}`;
  if (location.kind === "chapter") return `chapter:${location.subjectId}:${location.module}`;
  if (location.kind === "page" && pageSubject) return `chapter:${pageSubject}:notes`;
  if (location.kind === "topic" && pageSubject) return `chapter:${pageSubject}:program`;
  if (location.kind === "search") return "front:index";
  return null;
}

/** Position of a location (0-based spread index); unknown locations stay at the index. */
export function position(location: BookLocation, subjects: Pick<AcademySubject, "id" | "title" | "modules">[], pageSubject?: string | null) {
  const key = locationKey(location, pageSubject);
  const list = spreads(subjects);
  const index = key ? list.findIndex((s) => s.key === key) : -1;
  if (index >= 0) return { index, total: list.length };
  if (location.kind === "chapter") {
    const opening = list.findIndex((s) => s.key === `chapter:${location.subjectId}:intro`);
    if (opening >= 0) return { index: opening, total: list.length };
  }
  return { index: 1, total: list.length };
}

/** Folio numbers of a spread: front matter in lower-case roman numerals, chapters in arabic numerals. */
export function folios(index: number) {
  const front = frontPages.length;
  if (index < front) return [roman(index * 2 + 1), roman(index * 2 + 2)] as const;
  const n = (index - front) * 2 + 1;
  return [String(n), String(n + 1)] as const;
}

export function roman(value: number) {
  const table: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let rest = value; let out = "";
  for (const [n, s] of table) while (rest >= n) { out += s; rest -= n; }
  return out;
}

/** Turn direction between two positions: forward when the new spread comes later. */
export const turnDirection = (from: number, to: number) => (to > from ? "forward" : to < from ? "backward" : null);

/** Splits the bookmarks into the two stacks of an open book: chapters already passed on the left, the others on the right. */
export function bookmarkSides<T extends { id: string }>(subjects: T[], currentSubjectId: string | null, currentIndex: number, subjectIndex: (s: T) => number) {
  const left: T[] = []; const right: T[] = [];
  for (const s of subjects) {
    if (s.id === currentSubjectId) right.unshift(s);
    else if (subjectIndex(s) < currentIndex) left.push(s);
    else right.push(s);
  }
  return { left, right };
}
