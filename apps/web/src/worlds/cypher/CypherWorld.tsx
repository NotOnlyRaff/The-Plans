import { lazy, Suspense, useEffect, type ComponentType } from "react";
import type { WorldProps } from "../registry";
import { rememberLocation } from "./api";
import { Portal } from "./portal/Portal";
import "./cypher.css";

/**
 * Sprint 07 · THE CYPHER. Il portale è leggero; ogni modulo è un chunk separato, caricato solo quando viene aperto:
 * dizionari, motore linguistico, editor e strumenti audio non entrano mai nel bundle principale né nel portale.
 */
const sections: Record<string, ComponentType<{ rest: string[]; query: URLSearchParams }>> = {
  studio: lazy(() => import("./Dashboard")),
  pen: lazy(() => import("./pen/Pen")),
  lexicon: lazy(() => import("./lexicon/Lexicon")),
  rhetoric: lazy(() => import("./rhetoric/Rhetoric")),
  flow: lazy(() => import("./flow/Flow")),
  freestyle: lazy(() => import("./freestyle/Freestyle")),
  archives: lazy(() => import("./archives/Archives")),
  mic: lazy(() => import("./mic/Mic")),
  artist: lazy(() => import("./artist/Artist")),
  journal: lazy(() => import("./journal/Journal")),
};

export default function CypherWorld({ path, query }: WorldProps) {
  const [section = "", ...rest] = path.split("/");
  useEffect(() => { if (section) rememberLocation(path); }, [path, section]);
  if (!section) return <Portal />;
  const View = sections[section];
  if (!View) return <main className="cypher"><h1 id="page-title" tabIndex={-1}>Sezione non disponibile</h1><a href="#/mondo/cypher">Torna al microfono</a></main>;
  return (
    <main className="cypher" data-section={section}>
      <Suspense fallback={<p className="cy-state" role="status">Apertura del modulo…</p>}>
        <View rest={rest} query={query} />
      </Suspense>
    </main>
  );
}
