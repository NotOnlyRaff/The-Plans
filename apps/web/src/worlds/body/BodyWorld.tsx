import { useCallback } from "react";
import type { WorldProps } from "../registry";
import { worldHref } from "../registry";
import { AnatomyExplorer } from "./rooms/AnatomyExplorer";
import { ExerciseAtlas, ExerciseCard } from "./rooms/ExerciseAtlas";
import { History } from "./rooms/History";
import { LiveWorkout } from "./rooms/LiveWorkout";
import { NotionImport } from "./rooms/NotionImport";
import { Portal } from "./portal/Portal";
import { Recovery } from "./rooms/Recovery";
import { WorkoutArchitect } from "./rooms/WorkoutArchitect";
import "./body.css";

/** Sprint 07 · THE BODY router (`#/mondo/body/<sezione>/<id>?query`). Loaded on demand; the 3D model is a further lazy chunk. */
export default function BodyWorld({ path, query }: WorldProps) {
  const navigate = useCallback((to: string, params?: Record<string, string | undefined>) => { window.location.hash = worldHref("body", to, params); }, []);
  const [section = "", id = null] = path.split("/") as [string?, string?];
  let view;
  switch (section) {
    case "anatomia":
      view = (
        <>
          <h1 id="page-title" tabIndex={-1} className="sr-only">Anatomia</h1>
          <AnatomyExplorer key={query.get("modo") ?? ""} selectedId={query.get("s")} initialMode={query.get("modo")} onSelect={(s) => navigate("anatomia", { s: s ?? undefined, modo: query.get("modo") ?? undefined })} />
        </>
      );
      break;
    case "esercizi": view = id ? <ExerciseCard key={id} id={id} /> : <ExerciseAtlas query={query} navigate={navigate} />; break;
    case "schede": view = id === "importa" ? <NotionImport /> : <WorkoutArchitect key={id ?? "list"} id={id} navigate={navigate} />; break;
    case "allenamento": view = id ? <LiveWorkout key={id} id={id} navigate={navigate} /> : <p className="empty">Scegli un allenamento dallo storico o dal portale.</p>; break;
    case "recupero": view = <Recovery key={id ?? "list"} id={id} query={query} navigate={navigate} />; break;
    case "storico": view = <History query={query} navigate={navigate} />; break;
    default: view = <Portal navigate={navigate} />;
  }
  return <main className="body-world" data-section={section || "portale"}>{view}</main>;
}
