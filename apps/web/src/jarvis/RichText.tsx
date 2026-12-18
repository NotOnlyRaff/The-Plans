import { Fragment, memo } from "react";

/**
 * Sprint 08 · resa sicura delle risposte: solo testo, blocchi di codice delimitati da ``` e link http(s).
 * Nessun HTML del modello entra nel DOM (niente dangerouslySetInnerHTML): ogni parte diventa un elemento React con testo.
 * Un blocco di codice non ancora chiuso durante lo streaming resta codice fino alla fine del testo.
 */
export type RichBlock =
  | { kind: "text"; text: string }
  | { kind: "code"; language: string; code: string };

export type RichInline = { kind: "text"; text: string } | { kind: "link"; href: string; text: string };

export function parseBlocks(source: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  const lines = source.split("\n");
  let text: string[] = [];
  let code: { language: string; lines: string[] } | null = null;
  const pushText = () => {
    const joined = text.join("\n");
    if (joined.trim()) blocks.push({ kind: "text", text: joined.replace(/^\n+|\n+$/gu, "") });
    text = [];
  };
  for (const line of lines) {
    const fence = /^\s*```\s*([\w+#.-]*)\s*$/u.exec(line);
    if (code) {
      if (fence && !fence[1]) { blocks.push({ kind: "code", language: code.language, code: code.lines.join("\n") }); code = null; }
      else code.lines.push(line);
    } else if (fence) {
      pushText();
      code = { language: fence[1] ?? "", lines: [] };
    } else text.push(line);
  }
  if (code) blocks.push({ kind: "code", language: code.language, code: code.lines.join("\n") });
  else pushText();
  return blocks;
}

const urlPattern = /\bhttps?:\/\/[^\s<>"'`]+/giu;

/** La punteggiatura finale resta testo; una parentesi chiusa resta nel link solo se ne bilancia una aperta. */
function trimUrl(value: string) {
  let end = value.length;
  const count = (text: string, char: string) => text.split(char).length - 1;
  while (end > 0) {
    const char = value[end - 1]!;
    const head = value.slice(0, end);
    if (".,;:!?]}»'\"".includes(char) || (char === ")" && count(head, ")") > count(head, "("))) end--;
    else break;
  }
  return value.slice(0, end);
}

function isWebUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "http:" || url.protocol === "https:"; } catch { return false; }
}

/** Riconosce solo URL http(s) assoluti; la punteggiatura finale resta testo. Ogni altro schema (javascript:, data:) è testo. */
export function parseInline(text: string): RichInline[] {
  const parts: RichInline[] = [];
  let last = 0;
  for (const match of text.matchAll(urlPattern)) {
    const href = trimUrl(match[0]);
    if (!isWebUrl(href)) continue;
    if (match.index > last) parts.push({ kind: "text", text: text.slice(last, match.index) });
    parts.push({ kind: "link", href, text: href });
    last = match.index + href.length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}

function Inline({ text }: { text: string }) {
  return <>{parseInline(text).map((part, index) => part.kind === "link"
    ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a>
    : <Fragment key={index}>{part.text}</Fragment>)}</>;
}

export const RichText = memo(function RichText({ text }: { text: string }) {
  return <div className="jv-rich">
    {parseBlocks(text).map((block, index) => block.kind === "code"
      ? <pre key={index} className="jv-rich__code" tabIndex={0} aria-label={block.language ? `Codice ${block.language}` : "Codice"}><code>{block.code}</code></pre>
      : block.text.split(/\n{2,}/u).map((paragraph, part) => <p key={`${index}-${part}`}><Inline text={paragraph} /></p>))}
  </div>;
});
