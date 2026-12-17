import { describe, expect, it } from "vitest";
import { changedFields, describeChangedFields } from "../../src/missions/conflict";

type Item = { title: string; notes: string | null; tags: string[] };
const readers = { Titolo: (item: Item) => item.title, Note: (item: Item) => item.notes, Tag: (item: Item) => [...item.tags].sort() };

describe("conflitto di versione", () => {
  it("elenca solo i campi cambiati altrove", () => {
    const opened: Item = { title: "A", notes: null, tags: ["x", "y"] };
    expect(changedFields(opened, { title: "A", notes: "nuove", tags: ["y", "x"] }, readers)).toEqual(["Note"]);
    expect(changedFields(opened, { ...opened, title: "B" }, readers)).toEqual(["Titolo"]);
  });
  it("tratta null e undefined come lo stesso valore", () => {
    expect(changedFields({ title: "A", notes: null, tags: [] }, { title: "A", notes: undefined as unknown as null, tags: [] }, readers)).toEqual([]);
  });
  it("spiega il conflitto anche senza campi diversi", () => {
    expect(describeChangedFields(["Titolo", "Note"])).toBe("Cambiati altrove: Titolo, Note.");
    expect(describeChangedFields([])).toContain("Nessuno dei campi");
  });
});
