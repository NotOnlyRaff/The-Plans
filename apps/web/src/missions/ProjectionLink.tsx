import { projectionHref } from "./navigationContext";

/**
 * Sprint 03.4.4 · an extra way to open a mission: as a projection of the Command Center, keeping this page as the
 * place to come back to when the projection is closed. The usual link to the mission page stays next to it.
 */
export function ProjectionLink({ id, title }: { id: string; title: string }) {
  return <a className="projection-link" href={projectionHref(id)} aria-label={`Apri ${title} come proiezione olografica`} title="Apri come proiezione olografica">
    <span aria-hidden="true">◈</span>
  </a>;
}
