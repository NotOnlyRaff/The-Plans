import { Fragment, type ReactNode } from "react";
import type { AcademyBlock, AcademyDocument } from "@the-plan/contracts/world-academy";
import { worldHref } from "../../registry";
import { fileUrl } from "../api";
import { parseInline, type Inline } from "./inline";
import { Code, Tex } from "./rich";

/** Sprint 07 · read view of a knowledge page: React elements only, formulas and code in their lazy chunks. */
export const calloutLabel: Record<string, string> = {
  definition: "Definizione", theorem: "Teorema", proof: "Dimostrazione", example: "Esempio", question: "Domanda", remark: "Osservazione", annotation: "Annotazione", note: "Nota", warning: "Attenzione",
};

export function InlineText({ text }: { text: string }) {
  return <>{renderNodes(parseInline(text))}</>;
}

function renderNodes(nodes: Inline[]): ReactNode {
  return nodes.map((n, i) => {
    switch (n.t) {
      case "text": return <Fragment key={i}>{n.v}</Fragment>;
      case "b": return <strong key={i}>{renderNodes(n.c)}</strong>;
      case "i": return <em key={i}>{renderNodes(n.c)}</em>;
      case "mark": return <mark key={i}>{renderNodes(n.c)}</mark>;
      case "code": return <code key={i} className="inline-code">{n.v}</code>;
      case "math": return <Tex key={i} tex={n.v} />;
      case "link": return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow">{renderNodes(n.c)}</a>;
      case "ref": return <a key={i} className={`ref ref--${n.kind}`} href={worldHref("academy", `${n.kind === "page" ? "pagina" : "argomento"}/${n.id}`)}>{n.label}</a>;
    }
  });
}

export function BlockView({ block, resourceTitle }: { block: AcademyBlock; resourceTitle?: (id: string) => string | undefined }) {
  switch (block.type) {
    case "paragraph": return block.text ? <p><InlineText text={block.text} /></p> : <p className="empty-line" aria-hidden="true" />;
    case "heading": {
      const H = block.level === 1 ? "h2" : block.level === 2 ? "h3" : "h4";
      return <H className={`doc-h doc-h--${block.level}`}><InlineText text={block.text} /></H>;
    }
    case "list": {
      const L = block.ordered ? "ol" : "ul";
      return <L>{block.items.map((item, i) => <li key={i}><InlineText text={item} /></li>)}</L>;
    }
    case "checklist": return (
      <ul className="checklist">{block.items.map((item, i) => <li key={i} data-done={item.done || undefined}><span className="checkbox" aria-hidden="true">{item.done ? "✓" : ""}</span><span className="sr-only">{item.done ? "Fatto: " : "Da fare: "}</span><InlineText text={item.text} /></li>)}</ul>
    );
    case "quote": return <blockquote><p><InlineText text={block.text} /></p>{block.cite && <cite>— {block.cite}</cite>}</blockquote>;
    case "table": {
      const [head, ...rows] = block.header ? block.rows : [null, ...block.rows];
      return (
        <div className="doc-table"><table>
          {head && <thead><tr>{head.map((c, i) => <th key={i} scope="col"><InlineText text={c} /></th>)}</tr></thead>}
          <tbody>{rows.map((r, i) => r && <tr key={i}>{r.map((c, j) => <td key={j}><InlineText text={c} /></td>)}</tr>)}</tbody>
        </table></div>
      );
    }
    case "image": return (
      <figure className="doc-figure"><img src={fileUrl(block.fileId)} alt={block.alt} loading="lazy" decoding="async" />{block.caption && <figcaption><InlineText text={block.caption} /></figcaption>}</figure>
    );
    case "math": return <Tex tex={block.tex} display />;
    case "code": return <Code code={block.code} language={block.language} />;
    case "callout": return (
      <aside className={`callout callout--${block.variant}`} aria-label={calloutLabel[block.variant]}>
        <p className="callout__kind">{calloutLabel[block.variant]}{block.title && <> · <span className="callout__title"><InlineText text={block.title} /></span></>}</p>
        {block.text.split(/\n{2,}/).map((para, i) => <p key={i}><InlineText text={para} /></p>)}
      </aside>
    );
    case "attachment": return (
      <p className="attachment"><span aria-hidden="true">📎 </span><a href={worldHref("academy", `studio/risorsa/${block.resourceId}`, block.pages ? { pagine: block.pages } : undefined)}>{block.label || resourceTitle?.(block.resourceId) || "Allegato della biblioteca"}</a>{block.pages && <span className="muted"> · pp. {block.pages}</span>}</p>
    );
    case "divider": return <hr className="doc-divider" />;
  }
}

export function DocumentView({ document, resourceTitle }: { document: AcademyDocument; resourceTitle?: (id: string) => string | undefined }) {
  if (!document.blocks.length) return <p className="muted">Pagina ancora vuota.</p>;
  return <div className="doc">{document.blocks.map((b) => <BlockView key={b.id} block={b} resourceTitle={resourceTitle} />)}</div>;
}
