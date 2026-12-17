import type { CypherTextSummary } from "@the-plan/contracts/world-cypher";
import { formatDate, formLabels, href, linesLabel } from "../api";

/** Pages side by side: title, the first two verses, and one quiet line of context. */
export function TextList({ items, projectTitle }: { items: CypherTextSummary[]; projectTitle?: (id: string) => string | undefined }) {
  return <ul className="cy-texts">{items.map((text) => <li key={text.id}><a href={href(`pen/${text.id}`)}>
    <strong>{text.title}</strong>
    <span className="cy-texts__excerpt">{text.excerpt || "Pagina ancora vuota"}</span>
    <span className="cy-meta">{[text.projectId && projectTitle?.(text.projectId), formLabels[text.form], linesLabel(text.lines), formatDate(text.updatedAt)].filter(Boolean).join(" · ")}</span>
  </a></li>)}</ul>;
}
