import type { WorldManifest } from "../registry";
// Palette tokens only: they must also reach the shared Missioni view, which never loads the world's own module.
import "./body-shell.css";

/** Sprint 07 / 07.15 · THE BODY manifest: tiny on purpose, the world is loaded only when opened. */
export const manifest: WorldManifest = {
  id: "body",
  areaId: "allenamento-fisico",
  title: "THE BODY",
  codename: "THE BODY",
  tagline: "Know your body. Train with purpose. Recover with patience.",
  accent: "#61dcbc",
  sections: [
    { path: "", label: "Corpo 3D" },
    { path: "esercizi", label: "Esercizi" },
    { path: "schede", label: "Schede" },
    { path: "recupero", label: "Recupero" },
    { path: "missioni", label: "Missioni" },
  ],
  load: () => import("./BodyWorld"),
};
