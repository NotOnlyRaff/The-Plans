import type { CSSProperties } from "react";
import type { AcademySubject } from "@the-plan/contracts/world-academy";
import { worldHref } from "../../registry";
import { materialLabel, subjectKindLabel } from "../api";
import { chapterPath } from "./locations";

/**
 * Sprint 07 · THE ACADEMY bookmarks. Three physical materials, each where it would really sit in a book:
 * fabric ribbons hang from the tail of the page block (dovetail end), ivory card inserts stand out of the head,
 * stitched leather tabs stick out of the fore-edge. Chapters already passed sit on the left stack, the others on the right.
 * Every marker is a real link with the full name for screen readers and as a tooltip; the index lists them all.
 */
type Marked = Pick<AcademySubject, "id" | "title" | "kind" | "symbol" | "color"> & { bookmark: NonNullable<AcademySubject["bookmark"]> };

const maxPerRail = 9;

export function Bookmarks({ left, right, current }: { left: Marked[]; right: Marked[]; current: string | null }) {
  const rails = (side: "left" | "right", list: Marked[]) => (["card", "ribbon", "leather"] as const).map((material) => {
    const items = list.filter((s) => s.bookmark.material === material).slice(0, maxPerRail);
    if (!items.length) return null;
    return (
      <ul key={`${side}-${material}`} className={`marks marks--${material} marks--${side}`} aria-label={`${materialLabel[material]}, ${side === "left" ? "capitoli precedenti" : "capitoli successivi"}`}>
        {items.map((s, index) => <Bookmark key={s.id} subject={s} index={index} current={s.id === current} />)}
      </ul>
    );
  });
  return (
    <nav className="book__marks" aria-label="Segnalibri dei capitoli">
      {rails("left", left)}
      {rails("right", right)}
    </nav>
  );
}

export function Bookmark({ subject, index, current, standalone = false }: { subject: Marked; index: number; current?: boolean; standalone?: boolean }) {
  const b = subject.bookmark;
  const style = { "--mark": b.color || subject.color, "--i": index } as CSSProperties;
  return (
    <li className={`mark mark--${b.material}${current ? " mark--current" : ""}`} style={style}>
      <a href={worldHref("academy", chapterPath(subject.id))} aria-label={`${subjectKindLabel[subject.kind] ?? "Capitolo"}: ${subject.title}`} aria-current={current ? "page" : undefined} data-tip={subject.title} tabIndex={standalone ? undefined : 0}>
        <span className="mark__body" aria-hidden="true">
          {subject.symbol && b.material !== "ribbon" && <span className="mark__symbol">{subject.symbol}</span>}
          <span className="mark__label">{b.label}</span>
        </span>
      </a>
    </li>
  );
}

/** A bookmark drawn on its own (index, bookmark manager), same materials. */
export function BookmarkSwatch({ subject }: { subject: Marked }) {
  return <ul className="marks marks--swatch" aria-hidden="true"><Bookmark subject={subject} index={0} standalone /></ul>;
}

/** The ribbon of the current chapter lies in the gutter of the open spread and hangs out of the tail, like a real book. */
export function GutterRibbon({ color, label }: { color: string; label: string }) {
  return <span className="gutter-ribbon" style={{ "--mark": color } as CSSProperties} title={`Segnalibro: ${label}`} aria-hidden="true" />;
}
