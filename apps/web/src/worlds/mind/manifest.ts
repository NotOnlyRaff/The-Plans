import type { WorldManifest } from "../registry";

/** Sprint 07.13 · THE MIND manifest: 4 contemplative pillars (Sanctuary, Observatory, Quiet Room, Missioni). */
export const manifest: WorldManifest = {
  id: "mind",
  areaId: "lavoro-mentale",
  title: "THE MIND",
  codename: "THE MIND",
  tagline: "Clarity. Balance. Awareness.",
  accent: "#9bb8ff",
  sections: [
    { path: "", label: "Sanctuary" },
    { path: "observatory", label: "Observatory" },
    { path: "quiet", label: "Quiet Room" },
    { path: "missioni", label: "Missioni" },
  ],
  load: () => import("./MindWorld"),
};
