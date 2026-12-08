import type { WorldManifest } from "../registry";

/** Sprint 07 · THE ACADEMY manifest: tiny on purpose, the Book of Knowledge is loaded only when opened. */
export const manifest: WorldManifest = {
  id: "academy",
  areaId: "universita",
  title: "THE ACADEMY",
  codename: "THE ACADEMY",
  tagline: "The Book of Knowledge",
  accent: "#b39a6a",
  sections: [
    { path: "", label: "Il libro" },
    { path: "indice", label: "Indice" },
    { path: "planner", label: "Study Planner" },
    { path: "orario", label: "Orario" },
    { path: "esami", label: "Esami" },
    { path: "carriera", label: "Carriera" },
    { path: "archivio", label: "Archivio" },
  ],
  load: () => import("./AcademyWorld"),
};
