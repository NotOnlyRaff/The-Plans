import type { CypherSection } from "@the-plan/contracts/world-cypher";

/**
 * Sprint 07.12 · where a personal comment goes when its verse is edited, moved or removed.
 * A verse has no identity of its own: its address is `<section id>:<position>`. At every save the old and the new structure
 * are compared, and a comment follows its verse only when the destination is certain. When it is not, the comment is
 * detached (it keeps its words and the original quotation): it never slides silently onto another verse.
 */
type Sections = Pick<CypherSection, "id" | "lines">[];
type Match = { exact: Map<number, number>; gaps: { old: number[]; next: number[] }[] };

export function lineAt(sections: Sections, lineId: string | null): string | null {
  if (!lineId) return null;
  const cut = lineId.lastIndexOf(":");
  return sections.find((section) => section.id === lineId.slice(0, cut))?.lines[Number(lineId.slice(cut + 1))]?.trim() ?? null;
}

/** Alignment of two lists of verses (LCS), leaning towards the earliest or the latest of the equivalent solutions. */
function align(before: string[], after: string[], latest: boolean): Map<number, number> {
  const a = latest ? [...before].reverse() : before;
  const b = latest ? [...after].reverse() : after;
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) {
    table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  }
  const pairs = new Map<number, number>();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { pairs.set(latest ? a.length - 1 - i : i, latest ? b.length - 1 - j : j); i += 1; j += 1; }
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  return pairs;
}

/** Only the pairs on which both alignments agree are certain: among identical verses (a chorus) there may be no telling. */
function compare(before: string[], after: string[]): Match {
  const first = align(before, after, false);
  const last = align(before, after, true);
  const exact = new Map([...first].filter(([from, to]) => last.get(from) === to));
  const gaps: Match["gaps"] = [];
  let i = 0;
  let j = 0;
  for (const [from, to] of [...first, [before.length, after.length] as const]) {
    const old = before.slice(i, from).map((_, index) => i + index);
    const next = after.slice(j, to).map((_, index) => j + index);
    if (old.length || next.length) gaps.push({ old, next });
    i = from + 1;
    j = to + 1;
  }
  return { exact, gaps };
}

/** From 0 to 1: how much two verses look like versions of the same one. */
export function similarity(a: string, b: string) {
  const [x, y] = [a, b].map((value) => value.toLocaleLowerCase("it-IT").replace(/\s+/gu, " ").trim()) as [string, string];
  if (!x || !y) return 0;
  if (x === y) return 1;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  if (short.length >= 8 && (long.startsWith(short) || long.endsWith(short))) return 0.9; // a verse being continued
  const pairs = (value: string) => Array.from({ length: value.length - 1 }, (_, index) => value.slice(index, index + 2));
  const rest = pairs(y);
  const total = x.length + y.length - 2;
  let common = 0;
  for (const pair of pairs(x)) { const at = rest.indexOf(pair); if (at >= 0) { common += 1; rest.splice(at, 1); } }
  return total > 0 ? (2 * common) / total : 0;
}
const SAME_VERSE = 0.6;

export interface Anchor { lineId: string | null; lastLine: string }

/**
 * New place of each anchor, in the same order: the same verse wherever it was moved, the verse it has become, or `null`
 * (detached). A detached anchor comes back only when its verse reappears word for word, and only once.
 */
export function followAnchors(before: Sections, after: Sections, anchors: Anchor[]): Anchor[] {
  const clean = (section: Sections[number] | undefined) => section?.lines.map((line) => line.trim()) ?? [];
  const places = (sections: Sections, text: string) => sections.flatMap((section) => clean(section).flatMap((line, index) => (line === text ? [`${section.id}:${index}`] : [])));
  return anchors.map((anchor) => {
    const text = anchor.lastLine.trim();
    const lost = { lineId: null, lastLine: anchor.lastLine };
    if (!text) return lost;
    const was = places(before, text);
    const now = places(after, text);
    if (anchor.lineId === null) return !was.length && now.length === 1 ? { lineId: now[0]!, lastLine: text } : lost;
    if (!was.includes(anchor.lineId)) return lost; // it was already pointing at something else
    if (was.length === 1 && now.length === 1) return { lineId: now[0]!, lastLine: text };
    const cut = anchor.lineId.lastIndexOf(":");
    const id = anchor.lineId.slice(0, cut);
    const index = Number(anchor.lineId.slice(cut + 1));
    const old = clean(before.find((section) => section.id === id));
    const next = clean(after.find((section) => section.id === id));
    const { exact, gaps } = compare(old, next);
    const stayed = exact.get(index);
    if (stayed !== undefined) return { lineId: `${id}:${stayed}`, lastLine: text };
    // rewritten in place: one new verse looks like it, and no other old verse claims that same one
    const gap = gaps.find((entry) => entry.old.includes(index));
    const alike = gap?.next.filter((to) => similarity(text, next[to]!) >= SAME_VERSE) ?? [];
    const rivals = alike.length === 1 ? gap!.old.filter((from) => similarity(old[from]!, next[alike[0]!]!) >= SAME_VERSE) : [];
    return rivals.length === 1 ? { lineId: `${id}:${alike[0]!}`, lastLine: next[alike[0]!]! } : lost;
  });
}
