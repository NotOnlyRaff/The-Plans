import type { WorldManifest } from "../registry";

export const manifest: WorldManifest = {
  id: "break",
  areaId: "musica",
  title: "THE BREAK",
  codename: "Roots. Rhythm. Soul.",
  tagline: "Cultura prima della tecnica.",
  accent: "#b28a54",
  sections: [
    { path: "", label: "Giradischi" }, { path: "dashboard", label: "Dashboard" }, { path: "school", label: "School" },
    { path: "roots", label: "Roots" }, { path: "crates", label: "Crates" }, { path: "theory", label: "Theory" },
    { path: "studio", label: "Studio" }, { path: "lab", label: "Lab" }, { path: "workshop", label: "Workshop" },
  ],
  load: () => import("./BreakWorld"),
};
