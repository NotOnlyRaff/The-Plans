import type { CypherTextSummary } from "@the-plan/contracts/world-cypher";
import { formatDate, formLabels, href, linesLabel } from "../api";
import { Menu } from "../ui";

/** Pages side by side: title, the first two verses, one quiet line of context and, in the Taccuino, the menu of the page. */
export function TextList({ items, projectTitle, onArchive, onRestore }: {
  items: CypherTextSummary[]; projectTitle?: (id: string) => string | undefined; onArchive?: (text: CypherTextSummary) => void; onRestore?: (text: CypherTextSummary) => void;
}) {
  return <ul className="cy-texts">{items.map((text) => <li key={text.id}>
    <a href={href(`pen/${text.id}`)}>
      <strong>{text.title}</strong>
      <span className="cy-texts__excerpt">{text.excerpt || "Pagina ancora vuota"}</span>
      <span className="cy-meta">{[text.projectId && projectTitle?.(text.projectId), formLabels[text.form], linesLabel(text.lines), formatDate(text.updatedAt)].filter(Boolean).join(" · ")}</span>
    </a>
    {onArchive && !text.archivedAt && <Menu label={`Azioni su ${text.title}`} className="cy-texts__menu" items={[
      { label: "Apri", onSelect: () => { window.location.hash = href(`pen/${text.id}`); } },
      { label: "Archivia pagina…", hint: "Si può ripristinare", onSelect: () => onArchive(text) },
    ]}><span aria-hidden="true">⋯</span></Menu>}
    {onRestore && text.archivedAt && <button type="button" className="cy-texts__restore" aria-label={`Ripristina ${text.title}`} onClick={() => onRestore(text)}>Ripristina</button>}
  </li>)}</ul>;
}
