import type { WorldManifest } from "../registry";

/** Sprint 07 · THE BODY manifest: tiny on purpose, the world is loaded only when opened. */
export const manifest: WorldManifest = {
  id: "body",
  areaId: "allenamento-fisico",
  title: "THE BODY",
  codename: "THE BODY",
  tagline: "Know your body. Train with purpose. Recover with patience.",
  accent: "#61dcbc",
  sections: [
    { path: "", label: "Portale" },
    { path: "anatomia", label: "Anatomia" },
    { path: "esercizi", label: "Esercizi" },
    { path: "schede", label: "Schede" },
    { path: "recupero", label: "Recupero" },
    { path: "storico", label: "Storico" },
  ],
  load: () => import("./BodyWorld"),
};
