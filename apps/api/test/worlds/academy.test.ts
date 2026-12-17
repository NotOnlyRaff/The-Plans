import { describe, expect, it } from "vitest";
import { inlinePlain, parseDocument, plainText, referencedFiles } from "../../src/worlds/academy/blocks.js";
import { addDays, weekday } from "../../src/worlds/academy/common.js";
import { markdownToDocument } from "../../src/worlds/academy/importer.js";
import { parseOutline } from "../../src/worlds/academy/knowledge.js";
import { checkAnswer } from "../../src/worlds/academy/learning.js";
import { INTERVALS, schedule } from "../../src/worlds/academy/review.js";
import { abbreviation, defaultModules } from "../../src/worlds/academy/subjects.js";

/** Sprint 07 · THE ACADEMY pure rules: block format, review schedule, outline, Markdown import, deterministic checks. */
describe("THE ACADEMY · review schedule (Leitner, documented and reproducible)", () => {
  it("moves cards between boxes with fixed intervals and no penalties", () => {
    expect(INTERVALS).toEqual([0, 1, 2, 4, 8, 16, 32, 64, 128]);
    expect(schedule(0, "good", "2026-12-07")).toEqual({ box: 1, dueOn: "2026-12-08", interval: 1 });
    expect(schedule(3, "good", "2026-12-07")).toEqual({ box: 4, dueOn: "2026-12-15", interval: 8 });
    expect(schedule(3, "easy", "2026-12-07")).toEqual({ box: 5, dueOn: "2026-12-23", interval: 16 });
    expect(schedule(5, "again", "2026-12-07")).toEqual({ box: 1, dueOn: "2026-12-08", interval: 1 });
    expect(schedule(4, "hard", "2026-12-07")).toEqual({ box: 4, dueOn: "2026-12-11", interval: 4 });
    expect(schedule(0, "hard", "2026-12-07").box).toBe(1);
    expect(schedule(8, "easy", "2026-12-07").box).toBe(8);
    // Same input, same output: nothing random, nothing depending on the clock.
    expect(schedule(2, "good", "2027-03-27")).toEqual(schedule(2, "good", "2027-03-27"));
  });
});

describe("THE ACADEMY · block format", () => {
  it("accepts every block type and refuses unknown fields, unsafe links and unknown versions", () => {
    const fileId = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const doc = parseDocument({ format: "academy-blocks/1", blocks: [
      { id: "a", type: "paragraph", text: "**Grassetto** *corsivo* ==evidenza== `codice` $x^2$ [sito](https://example.org) [[topic:0f8fad5b-d9cb-469f-a165-70867728950e|Limiti]]" },
      { id: "b", type: "math", tex: "\\int_0^1 x\\,dx" }, { id: "c", type: "code", language: "c", code: "int main(void) { return 0; }" },
      { id: "d", type: "image", fileId, caption: "", alt: "figura" }, { id: "e", type: "callout", variant: "proof", title: "Dimostrazione", text: "□" },
    ] });
    expect(doc.blocks).toHaveLength(5);
    expect(referencedFiles(doc)).toEqual([fileId]);
    expect(plainText(doc)).toContain("Grassetto corsivo evidenza");
    expect(plainText(doc)).toContain("Limiti");
    expect(() => parseDocument({ format: "academy-blocks/1", blocks: [{ id: "a", type: "paragraph", text: "[x](javascript:alert(1))" }] })).toThrow();
    expect(() => parseDocument({ format: "academy-blocks/1", blocks: [{ id: "a", type: "paragraph", text: "x", html: "<b>" }] })).toThrow();
    expect(() => parseDocument({ format: "academy-blocks/1", blocks: [{ id: "a", type: "code", language: "brainfuck", code: "" }] })).toThrow();
    expect(() => parseDocument({ format: "academy-blocks/1", blocks: [{ id: "a", type: "paragraph" }, { id: "a", type: "divider" }] })).toThrow();
    expect(() => parseDocument({ format: "academy-blocks/2", blocks: [] })).toThrow();
    expect(inlinePlain("[[page:0f8fad5b-d9cb-469f-a165-70867728950e|Appunto]] e $a+b$")).toBe("Appunto e $a+b$");
  });
});

describe("THE ACADEMY · chapters, outline and dates", () => {
  it("derives bookmark abbreviations and default modules from the kind", () => {
    expect(abbreviation("Analisi Matematica 1")).toBe("AM1");
    expect(abbreviation("Fisica")).toBe("Fis");
    expect(abbreviation("Basi di Dati")).toBe("BD");
    expect(defaultModules("collection").find((m) => m.key === "exams")?.visible ?? false).toBe(false);
    expect(defaultModules("subject").every((m) => m.visible)).toBe(true);
  });

  it("parses an indented official program into a tree", () => {
    const tree = parseOutline("1. Numeri reali\n2. Limiti\n  2.1 Limiti di funzioni\n  - Successioni\n\t\tCriteri\n3. Derivate");
    expect(tree.map((t) => t.title)).toEqual(["Numeri reali", "Limiti", "Derivate"]);
    expect(tree[1]!.children.map((t) => t.title)).toEqual(["Limiti di funzioni", "Successioni"]);
    expect(tree[1]!.children[1]!.children[0]!.title).toBe("Criteri");
  });

  it("computes civil dates without the local clock", () => {
    expect(addDays("2027-03-27", 1)).toBe("2027-03-28");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(weekday("2026-12-07")).toBe(1);
    expect(weekday("2026-12-13")).toBe(7);
  });
});

describe("THE ACADEMY · deterministic checks and Markdown import", () => {
  it("checks only objectively verifiable answers", () => {
    expect(checkAnswer({ type: "numeric", value: "0.5", tolerance: 0.01 }, "0,505")).toBe("correct");
    expect(checkAnswer({ type: "numeric", value: "0.5" }, "1/2")).toBe("wrong");
    expect(checkAnswer({ type: "exact", value: "O(n log n)" }, "  o(n LOG n) ")).toBe("correct");
    expect(checkAnswer(null, "qualsiasi")).toBeNull();
  });

  it("turns Markdown into blocks, keeping formulas and code and reporting images", () => {
    const { title, document, warnings } = markdownToDocument("# Titolo\n\nTesto con $x$.\n\n$$\na^2+b^2=c^2\n$$\n\n```c\nint x;\n```\n\n- [ ] da fare\n- [x] fatto\n\n> citazione\n\n![img](a.png)\n");
    expect(title).toBe("Titolo");
    expect(document.blocks.map((b) => b.type)).toEqual(["paragraph", "math", "code", "checklist", "quote", "paragraph"]);
    expect(warnings.join(" ")).toMatch(/immagini/);
  });
});
