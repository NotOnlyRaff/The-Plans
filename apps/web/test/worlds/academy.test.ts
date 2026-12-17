import { describe, expect, it } from "vitest";
import { addDays, daysBetween, formatDuration, formatMinutes, mondayOf } from "../../src/worlds/academy/api";
import { bookmarkSides, chapterPath, folios, frontPages, locationKey, parseLocation, position, roman, spreads, turnDirection, visibleModules } from "../../src/worlds/academy/book/locations";
import { textToDocument } from "../../src/worlds/academy/chapter/Practice";
import { sameDocument } from "../../src/worlds/academy/editor/draft";
import { createHistory, record, redo, undo } from "../../src/worlds/academy/editor/history";
import { inlineText, parseInline, safeHref } from "../../src/worlds/academy/editor/inline";
import { missionRoute } from "../../src/worlds/academy/book/MissionLayer";
import { sessionDay, weekOf } from "../../src/worlds/academy/pages/Planner";
import { worldForArea } from "../../src/worlds/registry";

const modules = (keys: string[], hidden: string[] = []) => keys.map((key) => ({ key, visible: !hidden.includes(key) })) as never;
const subjects = [
  { id: "a", title: "Analisi", modules: modules(["intro", "program", "notes", "exercises"]) },
  { id: "b", title: "Fisica", modules: modules(["intro", "notes", "review"], ["review"]) },
];

describe("Sprint 07 · THE ACADEMY inline syntax", () => {
  it("parses bold, italic, highlight, code, formulas, links and internal references into a tree", () => {
    const id = "0a1b2c3d-0000-4000-8000-000000000001";
    const nodes = parseInline(`**forte** *corsivo* ==giallo== \`x+1\` $\\frac{a}{b}$ [MIT](https://ocw.mit.edu) [[topic:${id}|Limiti]]`);
    expect(nodes.map((n) => n.t).filter((t) => t !== "text")).toEqual(["b", "i", "mark", "code", "math", "link", "ref"]);
    expect(nodes.find((n) => n.t === "ref")).toMatchObject({ kind: "topic", id, label: "Limiti" });
    expect(nodes.find((n) => n.t === "math")).toMatchObject({ v: "\\frac{a}{b}" });
  });

  it("never turns an unsafe address into a link and honours escapes", () => {
    expect(parseInline("[x](javascript:alert(1))").every((n) => n.t === "text")).toBe(true);
    expect(safeHref("https://example.org")).toBe(true);
    expect(safeHref("data:text/html,x")).toBe(false);
    expect(parseInline("\\*non corsivo\\*")).toEqual([{ t: "text", v: "*non corsivo*" }]);
    expect(inlineText(parseInline("**a** e $b$ e [c](https://x.org)"))).toBe("a e b e c");
  });
});

describe("Sprint 07 · THE ACADEMY editor history", () => {
  it("coalesces typing in the same field, keeps structural changes apart and undoes/redoes", () => {
    let h = createHistory("a");
    h = record(h, "ab", "title", 1000);
    h = record(h, "abc", "title", 1500);
    expect(h.past).toEqual(["a"]);
    h = record(h, "abc!", "title", 3000);
    expect(h.past).toEqual(["a", "abc"]);
    h = record(h, "abc!+", null, 3100);
    h = undo(undo(h));
    expect(h.present).toBe("abc");
    h = redo(h);
    expect(h.present).toBe("abc!");
    expect(record(h, "x", null).future).toEqual([]);
    expect(undo(createHistory(1))).toEqual(createHistory(1));
  });

  it("limits the undo stack to 200 steps", () => {
    let h = createHistory(0);
    for (let i = 1; i <= 260; i++) h = record(h, i, null, i * 10_000);
    expect(h.past).toHaveLength(200);
    expect(h.past[0]).toBe(60);
  });

  it("compares documents by their blocks only", () => {
    const a = { format: "academy-blocks/1", blocks: [{ id: "1", type: "paragraph", text: "x" }] } as never;
    const b = { format: "academy-blocks/1", blocks: [{ id: "1", type: "paragraph", text: "x" }] } as never;
    expect(sameDocument(a, b)).toBe(true);
    expect(textToDocument("Prima parte\n\n$$x^2$$\n\n")).toEqual({ format: "academy-blocks/1", blocks: [{ id: "t0", type: "paragraph", text: "Prima parte" }, { id: "t1", type: "math", tex: "x^2" }] });
  });
});

describe("Sprint 07 · THE ACADEMY book geometry", () => {
  it("parses every kind of book address", () => {
    expect(parseLocation("")).toEqual({ kind: "front", page: "frontispiece" });
    expect(parseLocation("carriera")).toEqual({ kind: "front", page: "career" });
    expect(parseLocation("capitolo/a")).toEqual({ kind: "chapter", subjectId: "a", module: "intro" });
    expect(parseLocation("capitolo/a/ripasso")).toEqual({ kind: "chapter", subjectId: "a", module: "review" });
    expect(parseLocation("capitolo/a/boh")).toMatchObject({ module: "unknown" });
    expect(parseLocation("pagina/p1")).toEqual({ kind: "page", pageId: "p1" });
    expect(parseLocation("argomento/t1")).toEqual({ kind: "topic", topicId: "t1" });
    expect(parseLocation("cerca", new URLSearchParams("q=limiti"))).toEqual({ kind: "search", q: "limiti" });
    expect(parseLocation("studio/ripasso/a")).toEqual({ kind: "study", tool: "ripasso", id: "a" });
    expect(parseLocation("sessione")).toEqual({ kind: "live" });
    expect(parseLocation("nulla/qui")).toEqual({ kind: "unknown", path: "nulla/qui" });
    expect(chapterPath("a", "notes")).toBe("capitolo/a/appunti");
    expect(chapterPath("a")).toBe("capitolo/a");
  });

  it("orders front pages, then each chapter's opening and visible modules", () => {
    const list = spreads(subjects);
    expect(list.slice(0, frontPages.length).map((s) => s.key)).toEqual(frontPages.map((p) => `front:${p.id}`));
    expect(list.slice(frontPages.length).map((s) => s.key)).toEqual(["chapter:a:intro", "chapter:a:program", "chapter:a:notes", "chapter:a:exercises", "chapter:b:intro", "chapter:b:notes"]);
    expect(visibleModules(subjects[1]!.modules)).toEqual(["notes"]);
    expect(position({ kind: "page", pageId: "p" }, subjects, "a")).toEqual({ index: frontPages.length + 2, total: list.length });
    expect(position({ kind: "chapter", subjectId: "b", module: "review" }, subjects).index).toBe(frontPages.length + 4);
    expect(locationKey({ kind: "search", q: "" })).toBe("front:index");
  });

  it("numbers folios like a real book and turns in the right direction", () => {
    expect(folios(0)).toEqual(["i", "ii"]);
    expect(folios(6)).toEqual(["xiii", "xiv"]);
    expect(folios(7)).toEqual(["1", "2"]);
    expect(roman(1994)).toBe("mcmxciv");
    expect(turnDirection(3, 5)).toBe("forward");
    expect(turnDirection(5, 3)).toBe("backward");
    expect(turnDirection(4, 4)).toBeNull();
  });

  it("puts the bookmarks of chapters already passed on the left and the current one first on the right", () => {
    const marks = [{ id: "a", i: 8 }, { id: "b", i: 12 }, { id: "c", i: 20 }];
    expect(bookmarkSides(marks, "b", 12, (s) => s.i)).toEqual({ left: [marks[0]], right: [marks[1], marks[2]] });
    expect(bookmarkSides(marks, null, 1, (s) => s.i)).toEqual({ left: [], right: marks });
  });

  it("keeps all previous entry points in four sections", () => {
    expect(worldForArea("universita")?.sections.map((s) => s.label)).toEqual(["Libro", "Materie", "Agenda", "Missioni"]);
    expect(parseLocation("indice")).toEqual(parseLocation("materie"));
    expect(parseLocation("segnalibri")).toEqual(parseLocation("materie"));
    expect(parseLocation("planner")).toEqual(parseLocation("agenda"));
    expect(parseLocation("orario")).toMatchObject({ page: "timetable" });
    expect(parseLocation("esami")).toMatchObject({ page: "exams" });
  });

  it("preserves book context when a draft becomes a record, and on close", () => {
    const route = "#/mondo/academy/esami?settimana=2026-12-14&appello=x";
    const draft = missionRoute(route, "new", "topic");
    expect(draft).toBe(route + "&task=new&daArgomento=topic");
    expect(missionRoute(draft, "id")).toBe(route + "&task=id");
    expect(missionRoute(draft)).toBe(route);
  });

  it("groups sessions around midnight by Rome civil date and honours the selected week", () => {
    expect(sessionDay({ startedAt: null, plannedStart: "2026-06-07T22:30:00Z", plannedDate: null })).toBe("2026-06-08");
    expect(weekOf("2026-12-17")).toBe("2026-12-14");
    expect(weekOf("2026-02-31")).toBe(weekOf(null));
  });

  it("opens the world from the Università sphere", () => {
    expect(worldForArea("universita")?.id).toBe("academy");
  });
});

describe("Sprint 07 · THE ACADEMY civil dates and durations", () => {
  it("works on Europe/Rome civil dates without drifting across daylight saving", () => {
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatMinutes(135)).toBe("2 h 15 min");
    expect(formatMinutes(0)).toBe("0 min");
  });
});
