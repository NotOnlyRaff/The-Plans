import { lazy, useEffect, useRef, useState } from "react";
import type { CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formatDate, href, mutate, useData } from "../api";
import { Heading, Panel, State, errorText } from "../ui";
import { Editor } from "./Editor";
import { IdeaBank } from "./IdeaBank";
import "./pen.css";

const Import = lazy(() => import("./Import"));

/** 07.E.3 · THE PEN: archivio dei testi, Idea Bank ed editor. */
export default function Pen({ rest, query }: { rest: string[]; query: URLSearchParams }) {
  const [id = ""] = rest;
  if (id === "new") return <NewText />;
  if (id === "import") return <Import />;
  if (id) return <Editor key={id} id={id} query={query} />;
  if (query.get("mode") === "ideas") return <><PenTabs current="ideas" /><IdeaBank /></>;
  return <><PenTabs current="texts" /><TextArchive archived={query.get("archived") === "true"} /></>;
}

function PenTabs({ current }: { current: "texts" | "ideas" }) {
  return <nav className="cy-tabs" aria-label="The Pen">
    <a href={href("pen")} aria-current={current === "texts" ? "page" : undefined}>Testi</a>
    <a href={href("pen", { mode: "ideas" })} aria-current={current === "ideas" ? "page" : undefined}>Idea Bank</a>
  </nav>;
}

/** Per iniziare basta aprire una pagina: il testo viene creato e l'editor si apre in scrittura libera. */
function NewText() {
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate<CypherText>(`${base}/texts`, "POST", {}).then((text) => { window.location.replace(href(`pen/${text.id}`, { mode: "free" })); }, (reason: unknown) => setError(errorText(reason)));
  }, []);
  return error ? <p className="cy-error" role="alert">{error}</p> : <p className="cy-state" role="status">Apertura di una pagina nuova…</p>;
}

function TextArchive({ archived }: { archived: boolean }) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState("");
  const params = new URLSearchParams({ limit: "60", ...(search ? { q: search } : {}), ...(form ? { form } : {}), ...(archived ? { archived: "true" } : {}) });
  const { data, loading, error } = useData<WorldPage<CypherTextSummary>>(`${base}/texts?${params}`);
  return <>
    <Heading title="The Pen" intro="Testi rap, poesie, spoken word, monologhi e testi liberi. Nessuna struttura imposta: apri una pagina e scrivi.">
      <a className="cy-button" href={href("pen/new")}>Apri una pagina</a>
      <a href={href("pen/import")}>Importa</a>
      <a href={href("pen", archived ? {} : { archived: "true" })}>{archived ? "Testi attivi" : "Archivio"}</a>
    </Heading>
    <Panel>
      <form className="cy-form__row" role="search" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
        <label>Cerca nei testi<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="titolo, tema, un verso…" /></label>
        <label>Forma<select value={form} onChange={(e) => setForm(e.target.value)}>
          <option value="">Tutte</option><option value="rap">Rap</option><option value="poesia">Poesia</option><option value="spoken-word">Spoken word</option>
          <option value="monologo">Monologo</option><option value="canzone">Canzone</option><option value="libero">Libero</option></select></label>
        <div style={{ alignSelf: "end" }}><button type="submit">Cerca</button></div>
      </form>
    </Panel>
    <State loading={loading} error={error} empty={data?.items.length === 0 ? (search ? "Nessun testo corrisponde alla ricerca." : archived ? "L'archivio è vuoto." : "Nessun testo ancora. Apri una pagina per iniziare.") : false}>
      <ul className="cy-texts">
        {data?.items.map((t) => <li key={t.id}><a href={href(`pen/${t.id}`)}>
          <strong>{t.title}</strong>
          <span className="cy-texts__excerpt">{t.excerpt || "Pagina vuota"}</span>
          <span className="cy-meta">{t.form} · {t.lines} righe · {formatDate(t.updatedAt)}</span>
        </a></li>)}
      </ul>
      {data && data.total > data.items.length && <p className="cy-note">Mostrati {data.items.length} testi su {data.total}: affina la ricerca.</p>}
    </State>
  </>;
}
