import type { WorldManifest } from "../registry";
// Palette tokens only: they must also reach the shared Missioni view, which never loads the world's own module.
import "./briefcase-shell.css";

export const manifest: WorldManifest = {
  id: "briefcase",
  areaId: "lavoro",
  title: "THE BRIEFCASE",
  codename: "THE BRIEFCASE",
  tagline: "Build your own future.",
  accent: "#e6b983",
  sections: [
    { path: "", label: "Valigetta" },
    { path: "projects", label: "Progetti" },
    { path: "career", label: "Carriera & Finanze" },
    { path: "missioni", label: "Missioni" },
  ],
  load: () => import("./BriefcaseWorld"),
};
