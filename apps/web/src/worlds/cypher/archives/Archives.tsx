import { useMemo, useState } from "react";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import type { WorldResource } from "@the-plan/contracts";
import { analyzeText } from "../lang/analyze";
import { base, formatDate, href, mutate, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, Tags, useAction } from "../ui";
import { RecordForm, type Field } from "../RecordForm";

const artistFields: Field[] = [
  { key: "role", label: "Ruolo", type: "text", placeholder: "rapper, poeta, autore…" }, { key: "period", label: "Periodo", type: "text" }, { key: "movement", label: "Movimento", type: "text" },
  { key: "techniques", label: "Tecniche", type: "list" }, { key: "influences", label: "Influenze", type: "list" }, { key: "themes", label: "Temi", type: "list" }, { key: "links", label: "Collegamenti", type: "list" },
];
const workFields: Field[] = [
  { key: "author", label: "Autore", type: "text" }, { key: "year", label: "Anno", type: "text" },
  { key: "type", label: "Tipo", type: "text", options: ["libro", "poesia", "saggio", "intervista", "documentario", "corso", "archivio", "articolo", "album", "brano", "altro"] },
  { key: "url", label: "Indirizzo", type: "url" },
  { key: "license", label: "Licenza", type: "text", options: ["pubblico dominio", "licenza aperta", "autorizzato", "uso personale", "solo riferimento"] },
  { key: "context", label: "Contesto", type: "long" },
];
const analysisFields: Field[] = [
  { key: "author", label: "Autore", type: "text" }, { key: "source", label: "Fonte", type: "text" }, { key: "theme", label: "Tema", type: "text" }, { key: "register", label: "Registro", type: "text" },
  { key: "textOrigin", label: "Origine dell'estratto", type: "text", options: ["originale", "autorizzato", "inserito dall'utente", "pubblico dominio"], hint: "Brevi estratti: i testi protetti restano fuori dagli archivi condivisi." },
  { key: "excerpt", label: "Estratto analizzato", type: "long", placeholder: "Poche righe, solo se ne hai il diritto" },
  { key: "context", label: "Contesto", type: "long" }, { key: "structure", label: "Struttura", type: "long" }, { key: "rhymes", label: "Rime", type: "long" }, { key: "metre", label: "Metrica e flow", type: "long" },
  { key: "figures", label: "Figure retoriche", type: "long" }, { key: "imagery", label: "Immaginario", type: "long" }, { key: "storytelling", label: "Narrazione", type: "long" }, { key: "interpretations", label: "Interpretazioni", type: "long" },
];

const tabs = [["", "Atlante"], ["opere", "Opere"], ["analisi", "Analisi"], ["confronto", "Confronto"], ["biblioteca", "Biblioteca"]] as const;

/** 07.E.8 · THE ARCHIVES: atlante di artisti e opere, analisi, confronti e biblioteca (risorse canoniche dell'area rap). */
export default function Archives({ rest }: { rest: string[] }) {
  const [tab = "", id] = rest;
  const known = tabs.some(([t]) => t === tab);
  return <>
    <nav className="cy-tabs" aria-label="The Archives">{tabs.map(([t, label]) => <a key={t} href={href(t ? `archives/${t}` : "archives")} aria-current={(known ? tab : "") === t ? "page" : undefined}>{label}</a>)}</nav>
    {tab === "opere" ? <Collection kind="work" id={id} title="Opere" intro="Libri, poesie, album, interviste e documentari di riferimento, con licenza dichiarata." fields={workFields} path="archives/opere" />
      : tab === "analisi" ? <Collection kind="analysis" id={id} title="Analisi" intro="Le tue analisi di testi altrui o tuoi: struttura, rime, figure, interpretazioni." fields={analysisFields} path="archives/analisi" engine />
        : tab === "confronto" ? <Compare />
          : tab === "biblioteca" ? <Library />
            : <Collection kind="artist" id={known ? id : tab} title="Atlante" intro="Artisti, poeti e autori che studi: tecniche, influenze, temi. Schede scritte da te." fields={artistFields} path="archives" />}
  </>;
}

function Collection({ kind, id, title, intro, fields, path, engine = false }: { kind: "artist" | "work" | "analysis"; id?: string; title: string; intro: string; fields: Field[]; path: string; engine?: boolean }) {
  const [reload, setReload] = useState(0);
  const [q, setQ] = useState("");
  const list = useRecords(kind, `limit=100${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}&r=${reload}`);
  const one = useData<CypherRecord>(id ? `${base}/record/${id}?r=${reload}` : null);
  if (id) return <State loading={one.loading} error={one.error}>{one.data && <>
    <Heading title={one.data.title} intro={`Aggiornata il ${formatDate(one.data.updatedAt)}`}><a href={href(path)}>← {title}</a></Heading>
    <div className="cy-grid">
      <Panel title="Scheda"><RecordForm kind={kind} record={one.data} fields={fields} bodyLabel="Appunti" onSaved={() => setReload((n) => n + 1)} /></Panel>
      {engine && typeof one.data.details.excerpt === "string" && one.data.details.excerpt.trim() && <EngineSummary title="Analisi automatica dell'estratto" text={one.data.details.excerpt} />}
    </div>
  </>}</State>;
  return <>
    <Heading title={title} intro={intro} />
    <Panel title="Nuova scheda"><RecordForm kind={kind} record={null} fields={fields.filter((f) => f.type !== "long").slice(0, 6)} bodyLabel="Appunti" bodyRows={3} onSaved={() => setReload((n) => n + 1)} submit="Aggiungi" /></Panel>
    <Panel><label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label></Panel>
    <State loading={list.loading} error={list.error} empty={list.data?.items.length === 0 ? "Nessuna scheda." : false}>
      <ul className="cy-cards cy-cards--compact">{list.data?.items.map((r) => <li key={r.id}><a href={href(`${path}/${r.id}`)}><strong>{r.title}</strong>
        <span>{[r.details.author, r.details.role, r.details.period, r.details.type, r.details.year].filter(Boolean).map(String).join(" · ")}</span></a><Tags items={r.tags} /></li>)}</ul>
    </State>
  </>;
}

/** Riassunto del motore deterministico: schema, sillabe medie, famiglie. Stime dichiarate come tali. */
function EngineSummary({ title, text }: { title: string; text: string }) {
  const result = useMemo(() => {
    const lines = text.split(/\r?\n/u);
    const a = analyzeText([{ id: "x", lines }]);
    const counted = a.lines.filter((l) => l.tokens.length);
    const avg = counted.length ? counted.reduce((s, l) => s + (l.metric ?? 0), 0) / counted.length : 0;
    return { analysis: a, lines: counted.length, avg, doubts: counted.filter((l) => l.doubts).length };
  }, [text]);
  return <Panel title={title}>
    <dl className="cy-stats">
      <div><dt>Righe</dt><dd>{result.lines}</dd></div>
      <div><dt>Sillabe metriche medie</dt><dd>{result.avg.toFixed(1)}</dd></div>
      <div><dt>Schema</dt><dd>{result.analysis.schemes[0]?.letters || "—"}</dd></div>
      <div><dt>Famiglie di rima</dt><dd>{result.analysis.families.length}</dd></div>
    </dl>
    {result.doubts > 0 && <p className="cy-note">≈ {result.doubts} righe con accenti o sillabazione stimati.</p>}
    <ul className="cy-rows">{result.analysis.families.slice(0, 8).map((f) => <li key={f.id}><span>{f.kind} <code>{f.label}</code></span><span>{[...new Set(f.members.map((m) => m.word))].join(", ")}</span></li>)}</ul>
  </Panel>;
}

/** Confronto: due analisi (o un'analisi e un tuo testo) affiancate, con le stesse misure del motore. */
function Compare() {
  const analyses = useRecords("analysis", "limit=100");
  const texts = useData<{ items: { id: string; title: string }[] }>(`${base}/texts?limit=60`);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const left = useData<CypherRecord>(a ? `${base}/record/${a}` : null);
  const right = useData<{ title: string; sections: { lines: string[] }[] } & Partial<CypherRecord>>(b ? (b.startsWith("t:") ? `${base}/texts/${b.slice(2)}` : `${base}/record/${b}`) : null);
  const textOf = (r: (Partial<CypherRecord> & { sections?: { lines: string[] }[] }) | undefined) => r?.sections ? r.sections.flatMap((s) => s.lines).join("\n") : String(r?.details?.excerpt ?? "");
  return <>
    <Heading title="Confronto" intro="Stesse misure su due testi: utile per studiare una tecnica, non per stilare classifiche." />
    <Panel><div className="cy-form__row">
      <label>Analisi A<select value={a} onChange={(e) => setA(e.target.value)}><option value="">—</option>{analyses.data?.items.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      <label>B<select value={b} onChange={(e) => setB(e.target.value)}><option value="">—</option>
        <optgroup label="Analisi">{analyses.data?.items.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</optgroup>
        <optgroup label="I tuoi testi">{texts.data?.items.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.title}</option>)}</optgroup></select></label>
    </div></Panel>
    <div className="cy-grid">
      {left.data && (textOf(left.data).trim() ? <EngineSummary title={left.data.title} text={textOf(left.data)} /> : <Panel title={left.data.title}><p className="cy-state">Questa analisi non ha un estratto.</p></Panel>)}
      {right.data && (textOf(right.data).trim() ? <EngineSummary title={right.data.title ?? ""} text={textOf(right.data)} /> : <Panel title={right.data.title}><p className="cy-state">Nessun testo da misurare.</p></Panel>)}
    </div>
  </>;
}

/** Biblioteca: le risorse canoniche dell'area rap (stessa tabella usata dal resto di THE PLAN). */
function Library() {
  const [reload, setReload] = useState(0);
  const { data, loading, error } = useData<WorldResource[]>(`/worlds/rap/resources?r=${reload}`);
  const [form, setForm] = useState({ title: "", url: "", description: "" });
  const action = useAction();
  return <>
    <Heading title="Biblioteca" intro="Libri, articoli, corsi e archivi di riferimento. Sono le risorse dell'area Rap, condivise con il resto di THE PLAN." />
    <Panel title="Nuova risorsa">
      <form className="cy-form" onSubmit={(e) => { e.preventDefault(); if (form.title.trim()) void action.run(async () => {
        await mutate("/worlds/rap/resources", "POST", { title: form.title.trim(), ...(form.url.trim() ? { url: form.url.trim() } : {}), ...(form.description.trim() ? { description: form.description.trim() } : {}) });
        setForm({ title: "", url: "", description: "" }); setReload((n) => n + 1);
      }, "Risorsa aggiunta."); }}>
        <div className="cy-form__row">
          <label>Titolo<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
          <label>Indirizzo<input type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></label>
        </div>
        <label>Descrizione<textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <div><button type="submit" disabled={action.busy}>Aggiungi</button></div>
        <Feedback error={action.error} done={action.done} />
      </form>
    </Panel>
    <State loading={loading} error={error} empty={data?.filter((r) => !r.archivedAt).length === 0 ? "Nessuna risorsa nell'area Rap." : false}>
      <ul className="cy-rows">{data?.filter((r) => !r.archivedAt).map((r) => <li key={r.id}><span><strong>{r.title}</strong>{r.description && <><br />{r.description}</>}</span>
        <span>{r.url && /^https?:\/\//u.test(r.url) ? <a href={r.url} target="_blank" rel="noopener noreferrer">Apri ↗</a> : ""}</span></li>)}</ul>
    </State>
  </>;
}
