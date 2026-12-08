import type { WorldManifest } from "../registry";

export const manifest: WorldManifest = {
  id: "briefcase",
  areaId: "lavoro",
  title: "THE BRIEFCASE",
  codename: "The Architect",
  tagline: "Build your own future.",
  accent: "#d6ac72",
  sections: [
    { path: "", label: "Valigetta" }, { path: "career", label: "Career Center" },
    { path: "projects", label: "Project Workshop" }, { path: "skills", label: "Competenze" },
    { path: "knowledge", label: "Knowledge Base" }, { path: "toolkit", label: "Toolkit" },
    { path: "opportunities", label: "Opportunità" }, { path: "portfolio", label: "Portfolio" },
    { path: "enterprise", label: "Idee" },
  ],
  load: () => import("./BriefcaseWorld"),
};
