import { lazy, Suspense, useEffect, type ComponentType } from "react";
import type { WorldProps } from "../registry";
import { href } from "./api";
import { Portal } from "./portal/Portal";
import { retiredRoute } from "./routes";
import "./cypher.css";

/**
 * Sprint 07 / 07.12 · THE CYPHER: Studio, Taccuino, Retorica (Missioni is the shared view of the shell).
 * The portal is light; every room is a separate chunk, loaded only when opened.
 */
const sections: Record<string, ComponentType<{ rest: string[]; query: URLSearchParams }>> = {
  pen: lazy(() => import("./pen/Pen")),
  rhetoric: lazy(() => import("./rhetoric/Rhetoric")),
};

export default function CypherWorld({ path, query }: WorldProps) {
  const [section = "", ...rest] = path.split("/");
  const moved = retiredRoute(path, query);
  useEffect(() => { if (moved !== null) window.location.replace(href(moved)); }, [moved]);
  if (moved !== null) return <p className="cypher cy-state" role="status">Questa pagina ha cambiato posto…</p>;
  const View = sections[section];
  if (!View) return <Portal />;
  return (
    <main className="cypher" data-section={section}>
      <Suspense fallback={<p className="cy-state" role="status">Apertura…</p>}>
        <View rest={rest} query={query} />
      </Suspense>
    </main>
  );
}
