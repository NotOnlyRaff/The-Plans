import type { WorldManifest } from "../registry";

/** Sprint 07 · THE CYPHER manifest: tiny on purpose; the world, its dictionaries and its audio tools load only when opened. */
export const manifest: WorldManifest = {
  id: "cypher",
  areaId: "rap",
  title: "THE CYPHER",
  codename: "THE CYPHER",
  tagline: "Words. Flow. Identity.",
  accent: "#b0507a",
  sections: [
    { path: "", label: "Microfono" },
    { path: "studio", label: "Panoramica" },
    { path: "pen", label: "The Pen" },
    { path: "lexicon", label: "Lexicon" },
    { path: "rhetoric", label: "Rhetoric" },
    { path: "flow", label: "Flow" },
    { path: "freestyle", label: "Freestyle" },
    { path: "archives", label: "Archives" },
    { path: "mic", label: "The Mic" },
    { path: "artist", label: "Artist" },
    { path: "journal", label: "Journal" },
  ],
  load: () => import("./CypherWorld"),
};
