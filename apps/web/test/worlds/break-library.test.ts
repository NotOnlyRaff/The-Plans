import { describe, expect, it } from "vitest";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";
import { originLabel } from "../../src/missions/navigationContext";
import {
  buildCollections,
  glossaryLetter,
  mergeBooks,
  mergeGlossary,
  mergeListening,
  monogramFromTitle,
  normalizeBookStatus,
  normalizeListeningStatus,
} from "../../src/worlds/break/libraryModel";

function makeItem(overrides: Partial<BreakItem> & { id: string; kind: BreakItem["kind"]; title: string }): BreakItem {
  return {
    body: "",
    date: null,
    state: "",
    data: {},
    projectId: null,
    goalId: null,
    taskId: null,
    resourceId: null,
    version: 1,
    archivedAt: null,
    createdAt: "2026-12-17T00:00:00.000Z",
    updatedAt: "2026-12-17T00:00:00.000Z",
    ...overrides,
  };
}

const sampleCatalog: BreakLegacyCatalog = {
  source: "THE_BREAK_v1.2.html",
  disciplines: [],
  modules: [],
  periods: [],
  resources: [
    { id: "r0", type: "Libri", title: "Can't Stop Won't Stop", author: "Jeff Chang · Italiano", description: "Storia hip-hop", url: "https://example.com/csws", image: "" },
    { id: "r4", type: "Video", title: "Quick Mix Theory", author: "Grandmaster Flash", description: "Video", url: "", image: "" },
  ],
  albums: [{ id: "a0", title: "Illmatic", artist: "Nas", year: 1994, description: "Boom bap" }],
  assignments: [{ id: "l0", title: "N.Y. State of Mind", artist: "Nas", year: 1994, description: "Ascolto guidato" }],
  workflow: [],
  glossary: [
    { id: "g0", category: "Ritmo", term: "Groove", definition: "Senso ritmico e micro-timing." },
    { id: "g1", category: "Armonia", term: "Accordo", definition: "Insieme di note simultanee." },
  ],
  routes: [],
};

describe("THE BREAK · Biblioteca (Libri, Ascolti, Glossario) e navigazione Missioni", () => {
  it("ordina le raccolte libri ed esclude quelle archiviate", () => {
    const collections = buildCollections([
      makeItem({ id: "c-piano", kind: "collection", title: "Piano", data: { position: 1 } }),
      makeItem({ id: "c-rap", kind: "collection", title: "Rap", data: { position: 0 } }),
      makeItem({ id: "c-old", kind: "collection", title: "Archiviata", archivedAt: "2026-12-16T00:00:00.000Z", data: { position: 2 } }),
    ]);
    expect(collections.map((c) => c.name)).toEqual(["Rap", "Piano"]);
  });

  it("gestisce libri multi-raccolta con stato unico e deduplica le voci del catalogo", () => {
    const personal = [
      makeItem({
        id: "b1",
        kind: "library",
        title: "Can't Stop Won't Stop",
        state: "Letto",
        data: { author: "Jeff Chang", catalogId: "r0", collectionIds: ["c-rap", "c-piano", "c-deleted"] },
      }),
      makeItem({
        id: "b2",
        kind: "library",
        title: "How to Rap",
        state: "Da leggere",
        data: { author: "Paul Edwards", collectionIds: ["c-rap"] },
      }),
    ];
    const merged = mergeBooks(personal, sampleCatalog, [], new Set(["c-rap", "c-piano"]));
    expect(merged).toHaveLength(2);
    const csws = merged.find((b) => b.key === "b1");
    expect(csws?.status).toBe("Letto");
    expect(csws?.collectionIds).toEqual(["c-rap", "c-piano"]);
    expect(monogramFromTitle("How to Rap")).toBe("HT");
    expect(normalizeBookStatus("Consultata")).toBe("Letto");
    expect(normalizeBookStatus("Da consultare")).toBe("Da leggere");
  });

  it("unisce Album e Brani in Ascolti preservando il catalogo senza duplicati", () => {
    const releases = [
      makeItem({ id: "rel-1", kind: "release", title: "Illmatic", state: "Ascoltato", data: { artist: "Nas", year: 1994, catalogId: "a0", itemType: "album" } }),
    ];
    const listenings = [
      makeItem({ id: "lis-1", kind: "listening", title: "Shook Ones, Pt. II", state: "Da ascoltare", data: { artist: "Mobb Deep", album: "The Infamous", itemType: "track" } }),
    ];
    const items = mergeListening(releases, listenings, sampleCatalog, []);
    expect(items).toHaveLength(3);
    expect(items.find((i) => i.title === "Illmatic")?.status).toBe("Ascoltato");
    expect(items.find((i) => i.title === "Shook Ones, Pt. II")).toMatchObject({ itemType: "track", album: "The Infamous" });
    expect(normalizeListeningStatus("Preferito")).toBe("Ascoltato");
  });

  it("unisce voci di catalogo e personali nel Glossario con indice alfabetico", () => {
    const personal = [
      makeItem({ id: "gl-1", kind: "glossary", title: "Boom Bap", body: "Stile ritmico classico.", data: { category: "Stile", example: "Illmatic" } }),
    ];
    const entries = mergeGlossary(personal, sampleCatalog);
    expect(entries.map((e) => e.term)).toEqual(["Accordo", "Boom Bap", "Groove"]);
    expect(entries.find((e) => e.term === "Boom Bap")?.source).toBe("personal");
    expect(glossaryLetter("Àccordo")).toBe("A");
    expect(glossaryLetter("808")).toBe("#");
  });

  it("restituisce etichette di ritorno leggibili per le rotte Missioni dei 6 mondi", () => {
    expect(originLabel("#/mondo/break/missioni")).toBe("THE BREAK · Missioni");
    expect(originLabel("#/mondo/body/missioni")).toBe("THE BODY · Missioni");
    expect(originLabel("#/mondo/academy/missioni")).toBe("THE ACADEMY · Missioni");
    expect(originLabel("#/mondo/cypher/missioni")).toBe("THE CYPHER · Missioni");
  });
});
