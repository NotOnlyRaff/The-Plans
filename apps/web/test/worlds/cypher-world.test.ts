import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { CypherFigure, CypherSection, CypherText } from "@the-plan/contracts/world-cypher";
import { originLabel } from "../../src/missions/navigationContext";
import { changes, isFocus, pick } from "../../src/worlds/cypher/pen/draft";
import {
  addSection, barHeading, barPayload, barText, barTypeLabel, duplicateSection, formatLabel, moveLine, moveSection, sectionName,
} from "../../src/worlds/cypher/pen/notebook";
import { categories, filterFigures, ideaTypeFor, linkFigures, noFilters } from "../../src/worlds/cypher/rhetoric/atlas";
import { retiredRoute } from "../../src/worlds/cypher/routes";
import { worlds } from "../../src/worlds/registry";
import { WorldMissionsView } from "../../src/worlds/shell/WorldMissionsView";
import { WorldShell } from "../../src/worlds/shell/WorldShell";

const figure = (key: string, name: string, extra: Partial<CypherFigure> = {}): CypherFigure => ({
  key, name, source: "catalogo", record: null, category: "significato", definition: "", howItWorks: "", purpose: "", examples: [], differences: "", pitfalls: "",
  poetry: "", rap: "", sources: [], rapExample: "", poetryExample: "", state: "", note: null, mine: [], ...extra,
});
const section = (id: string, lines: string[], extra: Partial<CypherSection> = {}): CypherSection => ({ id, kind: "strofa", label: "", lines, note: "", ...extra });

describe("THE CYPHER 07.12 · navigazione", () => {
  const world = worlds.find((entry) => entry.id === "cypher")!;

  it("ha quattro destinazioni, con Missioni una sola volta", () => {
    expect(world.sections.map((entry) => [entry.path, entry.label])).toEqual([["", "Studio"], ["pen", "Taccuino"], ["rhetoric", "Retorica"], ["missioni", "Missioni"]]);
    const html = renderToStaticMarkup(createElement(WorldShell, { world, path: "missioni" } as Parameters<typeof WorldShell>[0]));
    expect(html.match(/<a /gu)).toHaveLength(5); // marchio + quattro voci
    expect(html.match(/#\/mondo\/cypher\/missioni/gu)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>Missioni</u);
  });

  it("porta gli indirizzi dismessi nel posto giusto senza toccare quelli attuali", () => {
    const id = "0b9f2c1e-1111-4222-8333-444455556666";
    const to = (path: string, query = "") => retiredRoute(path, new URLSearchParams(query));
    for (const path of ["", "pen", `pen/${id}`, "pen/barre", "rhetoric", "rhetoric/metafora", "missioni"]) expect(to(path)).toBeNull();
    expect(to("pen", "mode=ideas")).toBe("pen/barre");
    for (const mode of ["analysis", "performance", "revisions", "workshop"]) expect(to(`pen/${id}`, `mode=${mode}`)).toBe(`pen/${id}`);
    for (const mode of ["focus", "free"]) expect(to(`pen/${id}`, `mode=${mode}`)).toBeNull();
    expect(to("mic")).toBe("pen");
    expect(to("flow", `textId=${id}`)).toBe(`pen/${id}`);
    expect(to("mic", "textId=../../x")).toBe("pen");
    expect(to("freestyle")).toBe("pen");
    expect(to("journal")).toBe("pen/barre?tipo=diario");
    expect(to("artist")).toBe("pen");
    expect(to(`artist/projects/${id}`)).toBe(`pen/progetti/${id}`);
    expect(to("lexicon/rime")).toBe("rhetoric");
    expect(to("rhetoric/percorso")).toBe("rhetoric");
    expect(to("dashboard")).toBe("");
    expect(to("archives")).toBe("");
  });

  it("prepara una Missione senza crearla e torna a THE CYPHER dal dettaglio", () => {
    const html = renderToStaticMarkup(createElement(WorldMissionsView, { world, initialTitle: "Scrivere una strofa allenando: Metafora" }));
    expect(html).toContain('value="Scrivere una strofa allenando: Metafora"');
    expect(html).toContain("Aggiungi missione");
    expect(originLabel("#/mondo/cypher/missioni")).toBe("THE CYPHER · Missioni");
  });
});

describe("THE CYPHER 07.12 · Retorica", () => {
  const figures = [
    figure("climax", "Climax e anticlimax", { category: "struttura", state: "arsenale" }),
    figure("metafora", "Metafora", { definition: "Una cosa detta con il nome di un'altra.", rapExample: "il quartiere è una bocca" }),
    figure("rima-interna", "Rima interna", { category: "suono", mine: [{ id: "x", version: 1, body: "Perché no", author: "Autore", context: "", updatedAt: "" }] }),
    figure("similitudine", "Similitudine", { definition: "Paragone esplicito, a differenza della metafora.", state: "approfondire" }),
  ];
  const keys = (filters: Partial<typeof noFilters>) => filterFigures(figures, { ...noFilters, ...filters }).map((entry) => entry.key);

  it("cerca in nomi, definizioni ed esempi, senza badare agli accenti, con i nomi per primi", () => {
    expect(categories.map((entry) => entry.label)).toEqual(["Significato", "Suono", "Metrica", "Struttura", "Rap", "Narrativa", "Stile"]);
    expect(keys({ q: "METAFORA" })).toEqual(["metafora", "similitudine"]);
    expect(keys({ q: "quartiere bocca" })).toEqual(["metafora"]);
    expect(keys({ q: "perche" })).toEqual(["rima-interna"]);
    expect(keys({ q: "autore assente" })).toEqual([]);
  });

  it("combina categoria e stato personale", () => {
    expect(keys({ state: "arsenale" })).toEqual(["climax"]);
    expect(keys({ category: "suono" })).toEqual(["rima-interna"]);
    expect(keys({ category: "suono", state: "arsenale" })).toEqual([]);
    expect(keys({})).toHaveLength(4);
  });

  it("collega le altre figure citate, anche al plurale, mai sé stessa né parti di parola", () => {
    const text = "A differenza della similitudine, la metafora non dichiara; vedi le rime interne e l'anticlimax, non i metaforai.";
    const segments = linkFigures(text, figures, "metafora");
    expect(segments.map((entry) => entry.text).join("")).toBe(text);
    expect(segments.filter((entry) => entry.key).map((entry) => [entry.text, entry.key])).toEqual([["similitudine", "similitudine"], ["rime interne", "rima-interna"], ["anticlimax", "climax"]]);
    expect(linkFigures("testo", [], "x")).toEqual([{ text: "testo" }]);
    expect(linkFigures("usa C++ (slang) qui", [figure("mia-1", "C++ (slang)", { source: "personale" })], "x").some((entry) => entry.key === "mia-1")).toBe(true);
  });

  it("propone il tipo di barra adatto alla figura", () => {
    expect([ideaTypeFor({ key: "metafora" }), ideaTypeFor({ key: "doppio-senso" }), ideaTypeFor({ key: "anafora" })]).toEqual(["metafora", "punchline", "verso"]);
  });
});

describe("THE CYPHER 07.12 · Taccuino", () => {
  it("nomina e riordina le sezioni senza perdere versi", () => {
    const start = [section("a", ["uno"]), section("b", ["due"], { kind: "ritornello" }), section("c", ["tre"], { label: "Finale" })];
    expect(start.map((entry) => sectionName(start, entry.id))).toEqual(["Strofa 1", "Ritornello", "Finale"]);
    expect(moveSection(start, "c", -1).map((entry) => entry.id)).toEqual(["a", "c", "b"]);
    expect(moveSection(start, "a", -1)).toBe(start);
    const copied = duplicateSection(start, "c");
    expect(copied).toHaveLength(4);
    expect(copied[3]).toMatchObject({ label: "Finale (copia)", lines: ["tre"] });
    expect(new Set(addSection(copied).map((entry) => entry.id)).size).toBe(5);
  });

  it("sposta un verso riempiendo la riga vuota finale", () => {
    const start = [section("a", ["uno"]), section("b", ["due", ""])];
    expect(moveLine(start, "a", 0, "b").map((entry) => entry.lines)).toEqual([[""], ["due", "uno"]]);
    expect(moveLine(start, "a", 9, "b")).toBe(start);
    expect(moveLine(start, "a", 0, "a")).toBe(start);
  });

  it("ricava la scheda di una barra da un solo campo e legge quelle storiche", () => {
    expect(barPayload("  prima riga\nseconda \n", "quartina", "notte, , città")).toEqual({ title: "prima riga", body: "prima riga\nseconda", tags: ["notte", "città"], details: { type: "quartina" } });
    expect(barPayload("x", "", "").details.type).toBeNull();
    expect(barText({ title: "Solo titolo", body: "" })).toBe("Solo titolo");
    expect(barHeading({ title: "Immagine", body: "la luna nel secchio" })).toBe("Immagine");
    expect(barHeading({ title: "la luna", body: "la luna nel secchio" })).toBe("");
    expect([barTypeLabel({ details: { type: "punchline" } }), barTypeLabel({ details: { type: "rima" } }), barTypeLabel({ details: {} })]).toEqual(["Punchline", "Rima", ""]);
    expect([formatLabel("EP"), formatLabel("concept project"), formatLabel(null)]).toEqual(["EP", "Concept project", ""]);
  });

  it("invia solo ciò che cambia, mai tempo e base, mai un titolo vuoto", () => {
    const text: CypherText = {
      id: "t", title: "Notte", form: "rap", concept: "", theme: "", genre: "", mood: "", pointOfView: "", bpm: 92, beatRef: "base", projectId: null, sections: [section("a", ["uno"])],
      notes: "", overrides: { stress: { ancora: "àncora" } }, origin: "user", version: 3, archivedAt: null, createdAt: "", updatedAt: "",
    };
    const draft = pick(text);
    expect(draft).not.toHaveProperty("bpm");
    expect(draft).not.toHaveProperty("beatRef");
    expect(draft).not.toHaveProperty("overrides"); // le correzioni della vecchia analisi restano dove sono
    expect(changes(draft, text)).toEqual({});
    expect(changes({ ...draft, title: "Notte " }, text)).toEqual({});
    expect(changes({ ...draft, title: " " }, text)).toEqual({});
    const sections = [section("a", ["uno", "due "])];
    expect(changes({ ...draft, sections }, text)).toEqual({ sections });
  });

  it("riconosce la concentrazione anche dai vecchi collegamenti", () => {
    expect(["focus", "free", "write", null].map(isFocus)).toEqual([true, true, false, false]);
  });
});
