import type { WorldManifest } from "../registry";

export const manifest: WorldManifest = {
  id: "break",
  areaId: "musica",
  title: "THE BREAK",
  codename: "THE BREAK",
  tagline: "Warm Analog Listening Room.",
  accent: "#dfb860",
  sections: [
    { path: "", label: "Giradischi" },
    { path: "biblioteca", label: "Biblioteca" },
    { path: "missioni", label: "Missioni" },
  ],
  load: () => import("./BreakWorld"),
};
