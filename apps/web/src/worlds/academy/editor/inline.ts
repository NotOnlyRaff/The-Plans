/**
 * Sprint 07 · THE ACADEMY inline syntax (same as the API's `academy-blocks/1`): **bold**, *italic*, ==highlight==, `code`,
 * $tex$, [label](https://…), [[page:<uuid>|label]], [[topic:<uuid>|label]]. Parsed into a tree rendered with React elements:
 * no HTML string is ever produced from user text. `\` escapes the next character.
 */
export type Inline =
  | { t: "text"; v: string }
  | { t: "b" | "i" | "mark"; c: Inline[] }
  | { t: "code" | "math"; v: string }
  | { t: "link"; href: string; c: Inline[] }
  | { t: "ref"; kind: "page" | "topic"; id: string; label: string };

const uuid = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}";
const patterns: { re: RegExp; make: (m: RegExpExecArray) => Inline }[] = [
  { re: new RegExp(`\\[\\[(page|topic):(${uuid})\\|([^\\]\\n]{0,200})\\]\\]`, "y"), make: (m) => ({ t: "ref", kind: m[1] as "page" | "topic", id: m[2]!.toLowerCase(), label: m[3] || "collegamento" }) },
  { re: /\[([^\]\n]{1,300})\]\(([^)\s]{1,2000})\)/y, make: (m) => (safeHref(m[2]!) ? { t: "link", href: m[2]!, c: parseInline(m[1]!) } : { t: "text", v: m[0] }) },
  { re: /\*\*(?=\S)([\s\S]*?\S)\*\*/y, make: (m) => ({ t: "b", c: parseInline(m[1]!) }) },
  { re: /==(?=\S)([\s\S]*?\S)==/y, make: (m) => ({ t: "mark", c: parseInline(m[1]!) }) },
  { re: /\*(?=[^\s*])([\s\S]*?[^\s*])\*/y, make: (m) => ({ t: "i", c: parseInline(m[1]!) }) },
  { re: /`([^`\n]+)`/y, make: (m) => ({ t: "code", v: m[1]! }) },
  { re: /\$(?!\$)([^$\n]+?)\$/y, make: (m) => ({ t: "math", v: m[1]! }) },
];
const starters = new Set(["[", "*", "=", "`", "$", "\\"]);

export function safeHref(href: string) {
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol);
  } catch { return false; }
}

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const flush = () => { if (text) { out.push({ t: "text", v: text }); text = ""; } };
  for (let i = 0; i < source.length;) {
    const ch = source[i]!;
    if (ch === "\\" && i + 1 < source.length) { text += source[i + 1]; i += 2; continue; }
    let matched = false;
    if (starters.has(ch)) {
      for (const p of patterns) {
        p.re.lastIndex = i;
        const m = p.re.exec(source);
        if (m) { flush(); out.push(p.make(m)); i += m[0].length; matched = true; break; }
      }
    }
    if (!matched) { text += ch; i++; }
  }
  flush();
  return out;
}

/** Plain text of inline content (search excerpts, titles of copies). */
export function inlineText(nodes: Inline[]): string {
  return nodes.map((n) => ("v" in n ? n.v : n.t === "ref" ? n.label : inlineText(n.c))).join("");
}
