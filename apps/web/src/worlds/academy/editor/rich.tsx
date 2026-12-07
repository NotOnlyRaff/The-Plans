import { useEffect, useState } from "react";

/**
 * Sprint 07 · lazy chunks of the knowledge editor: KaTeX (formulas) and highlight.js core with a few grammars (code).
 * Each is downloaded only the first time a page really contains a formula or a code block; until then the source is shown.
 * KaTeX runs with `trust: false` (no \href, \url, \includegraphics or HTML extensions); highlight.js escapes its input.
 */
type Katex = typeof import("katex").default;
type Hljs = typeof import("highlight.js/lib/core").default;

let katexLoad: Promise<Katex> | null = null;
let hljsLoad: Promise<Hljs> | null = null;
let katexReady: Katex | null = null;
let hljsReady: Hljs | null = null;

export function loadKatex() {
  katexLoad ??= Promise.all([import("katex"), import("katex/dist/katex.min.css")]).then(([module]) => (katexReady = module.default));
  return katexLoad;
}

export function loadHighlight() {
  hljsLoad ??= Promise.all([
    import("highlight.js/lib/core"), import("highlight.js/lib/languages/c"), import("highlight.js/lib/languages/cpp"), import("highlight.js/lib/languages/java"),
    import("highlight.js/lib/languages/python"), import("highlight.js/lib/languages/javascript"), import("highlight.js/lib/languages/typescript"),
    import("highlight.js/lib/languages/sql"), import("highlight.js/lib/languages/bash"), import("highlight.js/lib/languages/json"), import("highlight.js/lib/languages/haskell"),
  ]).then(([core, c, cpp, java, python, javascript, typescript, sql, bash, json, haskell]) => {
    const h = core.default;
    for (const [name, lang] of [["c", c], ["cpp", cpp], ["java", java], ["python", python], ["javascript", javascript], ["typescript", typescript], ["sql", sql], ["bash", bash], ["json", json], ["haskell", haskell]] as const) {
      h.registerLanguage(name, lang.default);
    }
    return (hljsReady = h);
  });
  return hljsLoad;
}

function useLoaded<T>(load: () => Promise<T>, ready: T | null, needed: boolean) {
  const [value, setValue] = useState<T | null>(ready);
  useEffect(() => {
    if (!needed || value) return;
    let active = true;
    void load().then((v) => { if (active) setValue(v); }, () => undefined);
    return () => { active = false; };
  }, [needed, value, load]);
  return value;
}

export function Tex({ tex, display = false }: { tex: string; display?: boolean }) {
  const katex = useLoaded(loadKatex, katexReady, true);
  if (!katex) return <code className={display ? "tex-source tex-source--block" : "tex-source"}>{tex}</code>;
  const html = katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: "ignore", maxSize: 40, maxExpand: 400, output: "htmlAndMathml" });
  const Tag = display ? "div" : "span";
  // KaTeX output (trust disabled) is generated markup, not the user's HTML.
  return <Tag className={display ? "tex tex--block" : "tex"} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Code({ code, language }: { code: string; language: string }) {
  const known = language !== "plain" && language !== "pseudocode";
  const hljs = useLoaded(loadHighlight, hljsReady, known);
  const label = language === "plain" ? "testo" : language;
  if (!known || !hljs || !hljs.getLanguage(language)) return <pre className="code" data-lang={label}><code>{code}</code></pre>;
  const html = hljs.highlight(code, { language, ignoreIllegals: true }).value;
  // highlight.js escapes the source and only adds <span class="hljs-…">.
  return <pre className="code" data-lang={label}><code className={`hljs language-${language}`} dangerouslySetInnerHTML={{ __html: html }} /></pre>;
}
