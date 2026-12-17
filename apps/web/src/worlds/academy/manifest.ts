import "./navigation.css";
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
    { path: "", label: "Libro", aliases: ["carriera", "archivio"] },
    { path: "materie", label: "Materie", aliases: ["indice", "segnalibri", "capitolo", "pagina", "argomento", "studio", "cerca"] },
    { path: "agenda", label: "Agenda", aliases: ["planner", "orario", "esami", "sessione"] },
    { path: "missioni", label: "Missioni" },
  ],
  missionTopic: (id) => ({ endpoint: `/world/academy/topics/${id}`, href: `#/mondo/academy/argomento/${id}` }),
  load: () => import("./AcademyWorld"),
};
