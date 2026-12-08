import { useState } from "react";
import type { CypherRecord, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, formatDate, href, mutate, useData, useRecords } from "../api";
import { Feedback, Heading, Panel, State, Tags, splitList, useAction } from "../ui";

const ideaTypes = ["frase", "verso", "rima", "punchline", "metafora", "immagine", "concetto", "titolo", "tema", "frammento"] as const;

/** Idea Bank: frammenti non ancora collocati. Un'idea inserita in un testo resta una sola scheda, con i collegamenti. */
export function IdeaBank() {
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [archived, setArchived] = useState(false);
  const [reload, setReload] = useState(0);
  const query = new URLSearchParams({ limit: "100", ...(q ? { q } : {}), ...(type ? { type } : {}), ...(archived ? { archived: "true" } : {}), r: String(reload) });
  const { data, loading, error } = useRecords("idea", query.toString());
  return <>
    <Heading title="Idea Bank" intro="Frasi, versi, rime, punchline, immagini e concetti in attesa del testo giusto." />
    <NewIdea onSaved={() => setReload((n) => n + 1)} />
    <Panel>
      <div className="cy-form__row">
        <label>Cerca<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label>Tipo<select value={type} onChange={(e) => setType(e.target.value)}><option value="">Tutti</option>{ideaTypes.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label style={{ alignSelf: "end", display: "flex", gap: ".4rem", alignItems: "center" }}><input type="checkbox" checked={archived} onChange={() => setArchived(!archived)} />Archiviate</label>
      </div>
    </Panel>
    <State loading={loading} error={error} empty={data?.items.length === 0 ? "Nessuna idea qui." : false}>
      <ul className="cy-cards">{data?.items.map((idea) => <IdeaCard key={idea.id} idea={idea} onChanged={() => setReload((n) => n + 1)} />)}</ul>
    </State>
  </>;
}

function NewIdea({ onSaved }: { onSaved: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [type, setType] = useState<string>("frammento");
  const [tags, setTags] = useState("");
  const action = useAction();
  return <Panel title="Nuova idea">
    <form className="cy-form" onSubmit={(e) => {
      e.preventDefault();
      if (!title.trim()) return;
      void action.run(async () => {
        await mutate(`${base}/records/idea`, "POST", { title: title.trim(), body: body.trim() || title.trim(), tags: splitList(tags), details: { type } });
        setTitle(""); setBody(""); setTags(""); onSaved();
      }, "Idea salvata.");
    }}>
      <div className="cy-form__row">
        <label>Titolo o frase<input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Tipo<select value={type} onChange={(e) => setType(e.target.value)}>{ideaTypes.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Etichette<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="separate da virgole" /></label>
      </div>
      <label>Testo (una riga per verso)<textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      <div><button type="submit" className="cy-primary" disabled={action.busy}>Salva l'idea</button></div>
      <Feedback error={action.error} done={action.done} />
    </form>
  </Panel>;
}

function IdeaCard({ idea, onChanged }: { idea: CypherRecord; onChanged: () => void }) {
  const [target, setTarget] = useState("");
  const texts = useData<WorldPage<CypherTextSummary>>(`${base}/texts?limit=40`);
  const action = useAction();
  async function insert(again = false) {
    await action.run(async () => {
      await mutate(`${base}/ideas/${idea.id}/insert`, "POST", { textId: target, again });
      onChanged();
    }, "Idea inserita nel testo.");
  }
  const usedHere = idea.usedIn?.some((u) => u.textId === target);
  return <li className="cy-panel">
    <div className="cy-panel__head"><h2>{idea.title}</h2><span className="cy-badge">{String(idea.details.type ?? "idea")}</span></div>
    {idea.body && idea.body !== idea.title && <p className="cy-idea__body">{idea.body}</p>}
    <Tags items={idea.tags} />
    <p className="cy-meta">{formatDate(idea.updatedAt)}{idea.state === "usata" ? " · usata" : ""}</p>
    {idea.usedIn && idea.usedIn.length > 0 && <p className="cy-meta">In: {idea.usedIn.map((u, i) => <span key={u.textId}>{i > 0 && ", "}<a href={href(`pen/${u.textId}`)}>{u.title}</a></span>)}</p>}
    <div className="cy-actions">
      <label className="sr-only" htmlFor={`t-${idea.id}`}>Testo di destinazione</label>
      <select id={`t-${idea.id}`} value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Inserisci in un testo…</option>{texts.data?.items.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
      <button type="button" disabled={!target || action.busy} onClick={() => void (usedHere ? (window.confirm("L'idea è già in questo testo. Inserirla di nuovo?") && insert(true)) : insert())}>Inserisci</button>
      <button type="button" onClick={() => void action.run(async () => { await mutate(`${base}/record/${idea.id}`, "PATCH", { expectedVersion: idea.version, archived: !idea.archivedAt }); onChanged(); })}>{idea.archivedAt ? "Ripristina" : "Archivia"}</button>
    </div>
    <Feedback error={action.error} done={action.done} />
  </li>;
}
