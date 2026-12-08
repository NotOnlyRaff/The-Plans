import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { AcademyProfile } from "@the-plan/contracts/world-academy";
import { CoverOrnament } from "./Ornaments";

/**
 * Sprint 07 · THE ACADEMY living book. CSS 3D only (no WebGL): two boards in leather, a page block whose thickness grows
 * with the knowledge really written, one animated leaf per page turn. The leaf carries a static copy of the page that is
 * leaving (the real text turns over), so the content components are never rendered twice. Reduced motion and the light
 * mode skip every 3D effect; a phone shows one page at a time.
 */
export type MotionMode = "full" | "reduced" | "light";

interface BookProps {
  open: boolean;
  onOpen: () => void;
  profile?: AcademyProfile;
  leaves: number;
  index: number;
  total: number;
  turnKey: string;
  heads: [string, string];
  folios: readonly [string, string];
  left: ReactNode;
  right: ReactNode;
  prevHref: string | null;
  nextHref: string | null;
  marks?: ReactNode;
  gutter?: ReactNode;
  /** The new spread is still loading: keep the copy of the old pages and turn only when it is ready. */
  pending?: boolean;
  motion: MotionMode;
  single: boolean;
}

const TURN_MS = 760;

export function Book(props: BookProps) {
  const { open, motion, single } = props;
  // The cover swings open only when the owner opens it (never on a reload of an inner page).
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const id = window.setTimeout(() => setOpening(false), 1250);
    return () => window.clearTimeout(id);
  }, [opening]);
  const phase = !open ? "closed" : opening && motion === "full" ? "opening" : "open";
  const handleOpen = () => { if (motion === "full") setOpening(true); props.onOpen(); };

  // Page block: leaves already read on the left, the rest on the right (at least a few sheets each side once open).
  const ratio = props.total > 1 ? props.index / (props.total - 1) : 0;
  const thickness = Math.max(6, Math.min(30, Math.round(props.leaves * 0.14)));
  const leftEdge = Math.max(2, Math.round(thickness * ratio));
  const rightEdge = Math.max(2, thickness - leftEdge);
  const style = { "--edge-left": `${leftEdge}px`, "--edge-right": `${rightEdge}px` } as CSSProperties;

  return (
    <div className="book-stage" data-motion={motion} data-single={single ? "true" : undefined}>
      <div className="book" data-phase={phase} style={style}>
        <div className="book__board book__board--back" aria-hidden="true" />
        <Cover profile={props.profile} onOpen={handleOpen} phase={phase} />
        {phase !== "closed" && <Spread {...props} />}
      </div>
    </div>
  );
}

function Cover({ profile, onOpen, phase }: { profile?: AcademyProfile; onOpen: () => void; phase: string }) {
  const closed = phase === "closed";
  return (
    <div className="book__cover" aria-hidden={closed ? undefined : "true"}>
      <div className="book__cover-face book__cover-face--front">
        <CoverOrnament />
        <div className="cover__title">
          <span className="cover__over">The Book of Knowledge</span>
          <h1 className="cover__name" id={closed ? "page-title" : undefined} tabIndex={closed ? -1 : undefined}>THE ACADEMY</h1>
          <span className="cover__rule" aria-hidden="true">❦</span>
          {profile?.displayName && <span className="cover__owner">{profile.displayName}</span>}
          {profile?.degreeCourse && <span className="cover__course">{profile.degreeCourse}</span>}
        </div>
      </div>
      <div className="book__cover-face book__cover-face--inside" aria-hidden="true"><div className="endpaper" /></div>
      {closed && <button type="button" className="cover__open" onClick={onOpen} autoFocus>Apri il libro</button>}
    </div>
  );
}

function Spread(props: BookProps) {
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const turnRef = useRef<HTMLDivElement>(null);
  const last = useRef({ key: props.turnKey, index: props.index });
  const snapshot = useRef<{ left: HTMLElement | null; right: HTMLElement | null } | null>(null);

  // The copy of the leaving pages is taken when the address changes, before React renders the new spread. A fragment
  // navigation fires popstate first (links, keyboard, back/forward), then hashchange; the app's route listener may render
  // synchronously during hashchange, so popstate is the reliable moment. hashchange stays as a fallback.
  useEffect(() => {
    const take = () => { snapshot.current = { left: copyPage(leftRef.current), right: copyPage(rightRef.current) }; };
    const events = ["popstate", "hashchange", "academy:before-turn"] as const;
    for (const type of events) window.addEventListener(type, take, true);
    return () => { for (const type of events) window.removeEventListener(type, take, true); };
  }, []);

  useLayoutEffect(() => {
    if (props.pending) return;
    const before = last.current;
    last.current = { key: props.turnKey, index: props.index };
    const shot = snapshot.current;
    snapshot.current = null;
    if (before.key === props.turnKey || !turnRef.current || !shot) return;
    const direction = props.index > before.index ? "forward" : props.index < before.index ? "backward" : null;
    if (!direction) return;
    if (props.motion !== "full") { fade(turnRef.current, props.motion); return; }
    // The new pages are already in the DOM (layout effect, before paint): the back of the turning leaf carries the new page.
    const fresh = { left: copyPage(leftRef.current), right: copyPage(rightRef.current) };
    return playTurn(turnRef.current, direction, shot, fresh, props.single);
  }, [props.turnKey, props.index, props.motion, props.single, props.pending]);

  // Keyboard: arrows and PageUp/PageDown turn the page when focus is not in a field.
  const { prevHref, nextHref } = props;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true'], iframe, .no-turn")) return;
      const back = event.key === "ArrowLeft" || event.key === "PageUp";
      const forward = event.key === "ArrowRight" || event.key === "PageDown";
      const href = back ? prevHref : forward ? nextHref : null;
      if (!href) return;
      event.preventDefault();
      window.location.hash = href;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prevHref, nextHref]);

  return (
    <div className="book__spread">
      <div className="book__board book__board--front-inside" aria-hidden="true" />
      <div className="book__block book__block--left" aria-hidden="true"><span className="book__edge" /></div>
      <div className="book__block book__block--right" aria-hidden="true"><span className="book__edge" /></div>
      {props.single ? (
        <section className="page page--single" aria-label={`Pagine ${props.folios[0]}–${props.folios[1]}`}>
          <header className="page__head" aria-hidden="true">{props.heads[0]}</header>
          <div className="page__sheet" ref={leftRef}>{props.left}{props.right}</div>
          <footer className="page__foot">
            {props.prevHref ? <a className="page__turn page__turn--prev" href={props.prevHref} aria-label="Pagina precedente">‹</a> : <span />}
            <span className="page__folio">{props.folios[0]}–{props.folios[1]}</span>
            {props.nextHref ? <a className="page__turn page__turn--next" href={props.nextHref} aria-label="Pagina successiva">›</a> : <span />}
          </footer>
        </section>
      ) : (
        <>
          <section className="page page--left" aria-label={`Pagina ${props.folios[0]}`}>
            <header className="page__head" aria-hidden="true">{props.heads[0]}</header>
            <div className="page__sheet" ref={leftRef}>{props.left}</div>
            <footer className="page__foot">
              {props.prevHref && <a className="page__turn page__turn--prev" href={props.prevHref} aria-label="Pagina precedente">‹</a>}
              <span className="page__folio">{props.folios[0]}</span>
            </footer>
          </section>
          <section className="page page--right" aria-label={`Pagina ${props.folios[1]}`}>
            <header className="page__head" aria-hidden="true">{props.heads[1]}</header>
            <div className="page__sheet" ref={rightRef}>{props.right}</div>
            <footer className="page__foot">
              <span className="page__folio">{props.folios[1]}</span>
              {props.nextHref && <a className="page__turn page__turn--next" href={props.nextHref} aria-label="Pagina successiva">›</a>}
            </footer>
          </section>
        </>
      )}
      <div className="book__gutter" aria-hidden="true" />
      {props.gutter}
      {props.marks}
      <div className="book__turn" ref={turnRef} aria-hidden="true" />
    </div>
  );
}

/** Static, inert copy of a page for the turning leaf (no ids, no frames, scroll position kept). */
function copyPage(sheet: HTMLElement | null) {
  const page = sheet?.closest(".page") as HTMLElement | null;
  if (!page || !sheet) return null;
  const copy = page.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  copy.querySelectorAll("iframe, video, audio, canvas").forEach((el) => el.replaceWith(Object.assign(document.createElement("div"), { className: "page__frame-ghost" })));
  const copiedSheet = copy.querySelector(".page__sheet") as HTMLElement | null;
  if (copiedSheet && sheet.scrollTop) copiedSheet.style.setProperty("--scroll", `-${sheet.scrollTop}px`);
  copy.classList.add("page--copy");
  copy.setAttribute("inert", "");
  return copy;
}

function face(className: string, content?: HTMLElement | null) {
  const el = document.createElement("div");
  el.className = className;
  if (content) el.append(content);
  const shade = document.createElement("span");
  shade.className = "leaf__shade";
  el.append(shade);
  return el;
}

/**
 * One leaf turns around the spine. Forward: the old right page lifts, and its back is the new left page; the old left page
 * stays visible underneath until the leaf lands on it. Backward: the mirror image. On a phone the single page turns away.
 */
type Pages = { left: HTMLElement | null; right: HTMLElement | null };
function playTurn(layer: HTMLElement, direction: "forward" | "backward", shot: Pages, fresh: Pages, single: boolean) {
  layer.replaceChildren();
  const leaf = document.createElement("div");
  leaf.className = `leaf leaf--${direction}${single ? " leaf--single" : ""}`;
  if (single) {
    leaf.append(face("leaf__face leaf__face--front", shot.left));
  } else {
    const forward = direction === "forward";
    leaf.append(face("leaf__face leaf__face--front", forward ? shot.right : shot.left));
    leaf.append(face("leaf__face leaf__face--back", forward ? fresh.left : fresh.right));
    const under = forward ? shot.left : shot.right;
    if (under) {
      const holder = document.createElement("div");
      holder.className = `leaf-under leaf-under--${forward ? "left" : "right"}`;
      holder.append(under);
      layer.append(holder);
    }
  }
  layer.append(leaf);
  layer.dataset.turning = "true";
  const done = window.setTimeout(() => { layer.replaceChildren(); delete layer.dataset.turning; }, TURN_MS + 40);
  return () => { window.clearTimeout(done); layer.replaceChildren(); delete layer.dataset.turning; };
}

function fade(layer: HTMLElement, motion: MotionMode) {
  if (motion === "light") return;
  layer.closest(".book__spread")?.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
}
