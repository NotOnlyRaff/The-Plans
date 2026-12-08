import type { WorldManifest } from "../registry";

/** Sprint 07.F · THE MIND manifest: intentionally tiny; the Mind Palace and all 8 rooms load lazily when opened. */
export const manifest: WorldManifest = {
  id: "mind",
  areaId: "lavoro-mentale",
  title: "THE MIND",
  codename: "THE MIND",
  tagline: "Clarity. Balance. Awareness.",
  accent: "#9bb8ff",
  sections: [
    { path: "", label: "Mind Palace" },
    { path: "observatory", label: "Observatory" },
    { path: "mirror", label: "Mirror" },
    { path: "journal", label: "Journal" },
    { path: "universe", label: "Thought Space" },
    { path: "philosophy", label: "Philosophy" },
    { path: "memory", label: "Memory Palace" },
    { path: "quiet", label: "Quiet Room" },
    { path: "connection", label: "Connection" },
  ],
  load: () => import("./MindWorld"),
};
