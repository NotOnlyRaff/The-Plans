import { lazy } from "react";
import { href } from "../api";
import "./lexicon.css";

const Dictionary = lazy(() => import("./Dictionary"));
const RhymeExplorer = lazy(() => import("./RhymeExplorer"));
const Semantic = lazy(() => import("./Semantic"));
const Collections = lazy(() => import("./Collections"));

const tabs = [["", "Dizionario personale"], ["rime", "Rhyme Explorer"], ["campi", "Esplora per significato"], ["raccolte", "Raccolte"]] as const;

/** 07.E.4 · THE LEXICON: dizionario personale, esplorazione delle rime e del significato, raccolte. */
export default function Lexicon({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [tab = "", id] = rest;
  const known = tabs.some(([t]) => t === tab);
  return <>
    <nav className="cy-tabs" aria-label="The Lexicon">{tabs.map(([t, label]) => <a key={t} href={href(t ? `lexicon/${t}` : "lexicon")} aria-current={(known ? tab : "") === t ? "page" : undefined}>{label}</a>)}</nav>
    {tab === "rime" ? <RhymeExplorer query={query} />
      : tab === "campi" ? <Semantic query={query} />
        : tab === "raccolte" ? <Collections id={id} />
          : <Dictionary id={known ? undefined : tab} query={query} />}
  </>;
}
