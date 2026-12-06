
import { useState } from "react";
import type { ImpactAnalysis, ImpactChange, ImpactHypotheses, ImpactSnapshot } from "../../../../packages/contracts/strategic-impact.js";
import { missionRequest } from "../missions/missionClient";
import { DateField, itemsOf, optionsOf, SelectField, TextField } from "./decisionFields";

export type ImpactDraft = ImpactHypotheses & { fingerprint?: string; reuse?: { id: string; version: number } };
const changes = { introduce: "Introduci entità", suspend: "Sospendi", reschedule: "Cambia data", priority: "Cambia priorità",
  resource: "Varia risorsa", relate: "Aggiungi relazione", unrelate: "Rimuovi relazione nella simulazione" };
const kinds = { goal: "Obiettivo", project: "Progetto", milestone: "Traguardo", task: "Missione" };
const relations = { dependency: "Dipendenza", synergy: "Sinergia", conflict: "Conflitto", "shared-resource": "Risorsa condivisa", consequence: "Conseguenza" };

export function ImpactStudy({ draft, set, snapshot, setSnapshot, timeCount, economyCount }: {
  draft: ImpactDraft; set: (draft: ImpactDraft) => void; snapshot?: ImpactSnapshot; setSnapshot: (snapshot: ImpactSnapshot) => void;
  timeCount: number; economyCount: number;
}) {
  const [kind, setKind] = useState<ImpactChange["kind"]>("suspend");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function capture() {
    setError(""); setBusy(true);
    try {
      const current = await missionRequest<ImpactSnapshot>("/strategic/impact/snapshot");
      setSnapshot(current); set({ ...draft, reuse: undefined, fingerprint: current.fingerprint });
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }
  const candidates = [
    ...(snapshot?.nodes ?? []).map((node) => [node.id, `${kinds[node.kind]} · ${node.title}`] as const),
    ...draft.changes.flatMap((entry) => entry.kind === "introduce" ? [[entry.id, `Ipotesi · ${entry.title || "Senza titolo"}`] as const] : []),
  ];
  function add() {
    const id = candidates[0]?.[0] ?? "";
    const change: ImpactChange = kind === "introduce" ? { kind, id: crypto.randomUUID(), entityKind: "goal", title: "", targetDate: null }
      : kind === "relate" || kind === "unrelate" ? { kind, from: id, to: candidates[1]?.[0] ?? "", relation: "dependency", detail: "" }
      : kind === "reschedule" ? { kind, id, targetDate: null } : kind === "suspend" ? { kind, id } : { kind, id, value: "" };
    set({ ...draft, changes: [...draft.changes, change] });
  }
  return <section className="strat-wide decision-flow">
    <div className="strat-actions"><button type="button" disabled={busy} onClick={() => void capture()}>{snapshot ? "Aggiorna fotografia strategica" : "Importa fotografia strategica"}</button>
      {snapshot && <small>{snapshot.nodes.length} entità · {snapshot.partial ? "perimetro parziale" : "fonti acquisite"}</small>}</div>
    {error && <p role="alert">{error}</p>}
    {draft.changes.map((change, index) => {
      const revise = (next: ImpactChange) => set({ ...draft, changes: draft.changes.map((entry, pos) => pos === index ? next : entry) });
      function entityOptions(id: string) { return !id || candidates.some(([candidate]) => candidate === id) ? candidates : [[id, "Riferimento fuori fotografia"] as const, ...candidates]; }
      return <fieldset key={index} className="decision-item">
        <legend>{index + 1}. {changes[change.kind]}</legend>
        {change.kind === "introduce" ? <>
          <TextField label="Titolo dell’ipotesi" value={change.title} set={(title) => revise({ ...change, title })} />
          <SelectField label="Tipo di entità" value={change.entityKind} options={optionsOf(kinds)} set={(entityKind) => revise({ ...change, entityKind })} />
        </> : "relation" in change ? <>
          <SelectField label="Origine" value={change.from} options={entityOptions(change.from)} empty="Scegli" set={(from) => revise({ ...change, from })} />
          <SelectField label="Destinazione" value={change.to} options={entityOptions(change.to)} empty="Scegli" set={(to) => revise({ ...change, to })} />
          <SelectField label="Relazione" value={change.relation} options={optionsOf(relations)} set={(relation) => revise({ ...change, relation })} />
          <TextField label={change.kind === "relate" ? "Evidenza o ipotesi" : "Dettaglio della relazione, facoltativo"} value={change.detail} set={(detail) => revise({ ...change, detail })} />
        </> : <SelectField label="Entità interessata" value={change.id} options={entityOptions(change.id)} empty="Scegli" set={(id) => revise({ ...change, id })} />}
        {(change.kind === "introduce" || change.kind === "reschedule") && <DateField label="Data ipotetica" value={change.targetDate} set={(targetDate) => revise({ ...change, targetDate })} />}
        {(change.kind === "priority" || change.kind === "resource") && <TextField label={change.kind === "resource" ? "Risorsa necessaria o liberata" : "Priorità ipotetica"} value={change.value} set={(value) => revise({ ...change, value })} />}
        <button type="button" onClick={() => set({ ...draft, changes: draft.changes.filter((_, pos) => pos !== index),
          links: draft.links.filter((link) => link.strategyChange !== index).map((link) => ({ ...link, strategyChange: link.strategyChange > index ? link.strategyChange - 1 : link.strategyChange })) })}>Rimuovi ipotesi</button>
      </fieldset>;
    })}
    <div className="strat-actions">
      <SelectField label="Tipo di modifica" value={kind} options={optionsOf(changes)} set={setKind} />
      <button type="button" disabled={draft.changes.length >= 60 || kind !== "introduce" && !candidates.length || (kind === "relate" || kind === "unrelate") && candidates.length < 2}
        onClick={add}>Aggiungi modifica strategica</button>
    </div>
    {(draft.links.length > 0 || draft.changes.length > 0 && (timeCount > 0 || economyCount > 0)) && <details>
      <summary>Collegamenti espliciti con Tempo ed Economia</summary>
      {draft.links.map((link, index) => {
        const revise = (patch: Partial<typeof link>) => set({ ...draft, links: draft.links.map((entry, pos) => pos === index ? { ...entry, ...patch } : entry) });
        return <fieldset key={index} className="decision-item">
          <legend>Collegamento {index + 1}</legend>
          <SelectField label="Dimensione di origine" value={link.from} options={[["time", "Tempo"], ["economy", "Economia"]]} set={(from) => revise({ from, change: 0 })} />
          <SelectField label="Modifica di origine" value={String(link.change)} options={itemsOf(Array.from({ length: link.from === "time" ? timeCount : economyCount }, (_, pos) => ({
            id: String(pos), title: `Modifica ${pos + 1}`,
          })))} set={(value) => revise({ change: Number(value) })} />
          <SelectField label="Modifica strategica collegata" value={String(link.strategyChange)} options={draft.changes.map((entry, pos) => [String(pos), `${pos + 1}. ${changes[entry.kind]}`])}
            set={(value) => revise({ strategyChange: Number(value) })} />
          <TextField label="Perché sono collegate" value={link.explanation} set={(explanation) => revise({ explanation })} />
          <button type="button" onClick={() => set({ ...draft, links: draft.links.filter((_, pos) => pos !== index) })}>Rimuovi collegamento</button>
        </fieldset>;
      })}
      <button type="button" disabled={!draft.changes.length || timeCount + economyCount === 0 || draft.links.length >= 60}
        onClick={() => set({ ...draft, links: [...draft.links, { from: timeCount ? "time" : "economy", change: 0, strategyChange: 0, explanation: "" }] })}>Collega modifica</button>
    </details>}
  </section>;
}

export function ImpactOutcome({ data }: { data: ImpactAnalysis }) {
  const [selected, setSelected] = useState("");
  const nodes = new Map([...data.snapshot.nodes, ...data.direct.map((item) => item.entity)].map((item) => [item.id, item]));
  const directIds = new Set(data.direct.map(({ entity }) => entity.id));
  const affected = new Set([...directIds, ...data.indirect.map(({ entity }) => entity.id)]);
  const visible = selected ? data.edges.filter((edge) => edge.from === selected || edge.to === selected)
    : data.edges.filter((edge) => affected.has(edge.from) || affected.has(edge.to));
  return <section className="decision-flow">
    <h4>Impatto strategico</h4>
    <p>Entità modificate: {data.direct.length} · Entità a valle: {data.indirect.length}</p>
    {data.direct.length > 0 && <ul>{data.direct.map(({ entity, changes: updates }) => <li key={entity.id}>
      <strong>{entity.title}</strong> · {updates.map((update) => update.kind === "resource" || update.kind === "priority"
        ? `${changes[update.kind]}: ${update.value}` : changes[update.kind]).join(" · ")}
      {entity.targetDate && ` · ${entity.targetDate}`}
      {entity.revision && <> · <a href={entity.kind === "task" ? `#/task/${entity.id}` : `#/strategy?entity=${entity.id}`}>Apri entità originale</a></>}
    </li>)}</ul>}
    {data.indirect.length > 0 && <ul>{data.indirect.map((item) => <li key={item.entity.id}>
      {item.pathTruncated && "… → "}{item.path.map((id) => nodes.get(id)?.title ?? "Entità non disponibile").join(" → ")}
      {item.suspendedPrerequisite && " · prerequisito sospeso"}{item.delayedPrerequisite && " · possibile incompatibilità di data"}
    </li>)}</ul>}
    {data.input.links.length > 0 && <ul>{data.input.links.map((link, index) => <li key={index}>
      {link.from === "time" ? "Tempo" : "Economia"} {link.change + 1} → Strategia {link.strategyChange + 1} · {link.explanation}
    </li>)}</ul>}
    <details><summary>Esplora relazioni e origine</summary>
      <SelectField label="Entità da esplorare" value={selected} empty="Entità interessate" options={itemsOf([...nodes.values()])} set={setSelected} />
      {visible.slice(0, 100).map((edge, index) => <p key={index}>{nodes.get(edge.from)?.title} → {nodes.get(edge.to)?.title} ·
        {" "}{edge.kind === "membership" ? "Appartenenza" : relations[edge.kind]} · {edge.source === "canonical" ? "Fonte del piano" : "Ipotesi"} {edge.detail && ` · ${edge.detail}`}</p>)}
      {!visible.length && <p>Nessuna relazione nel perimetro scelto.</p>}
      {visible.length > 100 && <p>Prime 100 relazioni. Seleziona un’entità per restringere la vista.</p>}
    </details>
    {data.warnings.length > 0 && <ul>{data.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
  </section>;
}
