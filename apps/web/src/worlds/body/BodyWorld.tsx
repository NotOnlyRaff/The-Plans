import { useCallback, useEffect } from "react";
import type { WorldProps } from "../registry";
import { worldHref } from "../registry";
import { ExerciseAtlas } from "./exercises/ExerciseAtlas";
import { ExerciseCard } from "./exercises/ExerciseCard";
import { NewExercise } from "./exercises/ExerciseForm";
import { BodyHome } from "./home/BodyHome";
import { LiveWorkout } from "./rooms/LiveWorkout";
import { NotionImport } from "./rooms/NotionImport";
import { Recovery } from "./rooms/Recovery";
import { WorkoutArchitect } from "./rooms/WorkoutArchitect";
import "./body.css";

/** Addresses of the first version: each one still opens, on the page that took its place. */
function currentAddress(section: string, query: URLSearchParams) {
  if (section === "anatomia") return worldHref("body", "", { s: query.get("s") ?? undefined, modo: query.get("modo") ?? undefined });
  if (section === "storico") return worldHref("body", "schede", { vista: "storico", esercizio: query.get("esercizio") ?? undefined });
  return null;
}

/** Sprint 07 / 07.15 · THE BODY router (`#/mondo/body/<sezione>/<id>?query`). Loaded on demand; the 3D model is a further lazy chunk. */
export default function BodyWorld({ path, query }: WorldProps) {
  const navigate = useCallback((to: string, params?: Record<string, string | undefined>) => { window.location.hash = worldHref("body", to, params); }, []);
  const [section = "", id = null] = path.split("/") as [string?, string?];
  const moved = currentAddress(section, query);
  useEffect(() => { if (moved) window.location.replace(moved); }, [moved]);
  let view;
  switch (section) {
    case "esercizi":
      view = id === "nuovo" ? <NewExercise group={query.get("gruppo")} onSaved={(saved) => navigate(`esercizi/${saved}`)} />
        : id ? <ExerciseCard key={id} id={id} /> : <ExerciseAtlas query={query} navigate={navigate} />;
      break;
    case "schede": view = id === "importa" ? <NotionImport /> : <WorkoutArchitect key={id ?? "list"} id={id} query={query} navigate={navigate} />; break;
    case "allenamento": view = id ? <LiveWorkout key={id} id={id} navigate={navigate} /> : <p className="empty">Scegli un allenamento da <a href={worldHref("body", "schede")}>Schede</a>.</p>; break;
    case "recupero": view = <Recovery key={id ?? "list"} id={id} query={query} navigate={navigate} />; break;
    case "storico": view = null; break;
    default: view = <BodyHome focus={query.get("s")} mode={query.get("modo")} navigate={navigate} />;
  }
  return <main className="body-world" data-section={section || "corpo"}>{view}</main>;
}
