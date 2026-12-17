import type { WorldManifest } from "../registry";

/** Sprint 07 / 07.12 · THE CYPHER manifest: tiny on purpose; the world loads only when opened. Four destinations, no more. */
export const manifest: WorldManifest = {
  id: "cypher",
  areaId: "rap",
  title: "THE CYPHER",
  codename: "THE CYPHER",
  tagline: "Words. Flow. Identity.",
  accent: "#d884aa",
  sections: [
    { path: "", label: "Studio" },
    { path: "pen", label: "Taccuino" },
    { path: "rhetoric", label: "Retorica" },
    { path: "missioni", label: "Missioni" },
  ],
  load: () => import("./CypherWorld"),
};
