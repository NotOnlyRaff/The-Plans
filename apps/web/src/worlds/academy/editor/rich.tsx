import { useEffect, useState } from "react";

/**
 * Sprint 07 · lazy chunks of the knowledge editor: KaTeX (formulas) and highlight.js core plus one grammar per language used (code).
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

/** One grammar per chunk: a page with a C block downloads the highlight.js core and the C grammar, nothing else. */
const grammars = {
  c: () => import("highlight.js/lib/languages/c"),
  cpp: () => import("highlight.js/lib/languages/cpp"),
  java: () => import("highlight.js/lib/languages/java"),
  python: () => import("highlight.js/lib/languages/python"),
  javascript: () => import("highlight.js/lib/languages/javascript"),
  typescript: () => import("highlight.js/lib/languages/typescript"),
  sql: () => import("highlight.js/lib/languages/sql"),
  bash: () => import("highlight.js/lib/languages/bash"),
  json: () => import("highlight.js/lib/languages/json"),
  haskell: () => import("highlight.js/lib/languages/haskell"),
} as const;
const grammarLoads = new Map<string, Promise<Hljs>>();

const highlightable = (language: string): language is keyof typeof grammars => Object.hasOwn(grammars, language);

export function loadHighlight(language: string) {
  if (!highlightable(language)) return Promise.reject(new Error(`Linguaggio senza evidenziazione: ${language}`));
  hljsLoad ??= import("highlight.js/lib/core").then((core) => (hljsReady = core.default));
  let load = grammarLoads.get(language);
  if (!load) {
    load = Promise.all([hljsLoad, grammars[language]()]).then(([h, grammar]) => {
      if (!h.getLanguage(language)) h.registerLanguage(language, grammar.default);
      return h;
    });
    grammarLoads.set(language, load);
  }
  return load;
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
  const known = highlightable(language);
  const ready = known && hljsReady?.getLanguage(language) ? hljsReady : null;
  const [, setLoaded] = useState(0);
  useEffect(() => {
    if (!known || ready) return;
    let active = true;
    void loadHighlight(language).then(() => { if (active) setLoaded((n) => n + 1); }, () => undefined);
    return () => { active = false; };
  }, [known, ready, language]);
  const label = language === "plain" ? "testo" : language;
  if (!ready) return <pre className="code" data-lang={label}><code>{code}</code></pre>;
  const html = ready.highlight(code, { language, ignoreIllegals: true }).value;
  // highlight.js escapes the source and only adds <span class="hljs-…">.
  return <pre className="code" data-lang={label}><code className={`hljs language-${language}`} dangerouslySetInnerHTML={{ __html: html }} /></pre>;
}
