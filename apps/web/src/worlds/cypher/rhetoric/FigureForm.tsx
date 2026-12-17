import { useState } from "react";
import type { CypherFigure, CypherRecord } from "@the-plan/contracts/world-cypher";
import { base, mutate } from "../api";
import { Drawer, Feedback, useAction } from "../ui";
import { categories, type Category } from "./atlas";

const longFields = [
  { key: "rapExample", label: "Esempio nel rap", placeholder: "Una barra che la mostra in azione" },
  { key: "poetryExample", label: "Esempio in poesia o scrittura", placeholder: "Un verso, una frase" },
  { key: "howItWorks", label: "Come funziona e che effetto fa", placeholder: "Cosa succede a chi ascolta" },
  { key: "differences", label: "Da non confondere con", placeholder: "Cita altre figure: diventeranno collegamenti" },
  { key: "pitfalls", label: "Trappole da evitare", placeholder: "Quando smette di funzionare" },
] as const;

/** A personal figure or technique: name and definition are enough, the rest can grow over time. */
export function FigureForm({ figure, onClose, onSaved }: { figure: CypherFigure | null; onClose: () => void; onSaved: (key: string) => void }) {
  const [start] = useState(() => ({
    name: figure?.name ?? "", definition: figure?.definition ?? "", category: figure?.category ?? "rap" as Category, rapExample: figure?.rapExample ?? "",
    poetryExample: figure?.poetryExample ?? "", howItWorks: figure?.howItWorks ?? "", differences: figure?.differences ?? "", pitfalls: figure?.pitfalls ?? "",
  }));
  const [draft, setDraft] = useState(start);
  const action = useAction();
  const dirty = JSON.stringify(start) !== JSON.stringify(draft);
  async function save() {
    const { name, definition, category, ...rest } = draft;
    const details = { type: "figura", category, ...Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, value.trim() || null])) };
    const payload = { title: name.trim(), body: definition.trim(), details };
    const record = await action.run(() => (figure?.record
      ? mutate<CypherRecord>(`${base}/record/${figure.record.id}`, "PATCH", { expectedVersion: figure.record.version, ...payload })
      : mutate<CypherRecord>(`${base}/records/technique-note`, "POST", payload)));
    if (record) onSaved(`mia-${record.id}`);
  }
  return <Drawer eyebrow="Il tuo atlante" title={figure ? "Modifica figura" : "Nuova figura o tecnica"} dirty={dirty} onClose={onClose}>
    <form className="cy-form" onSubmit={(event) => { event.preventDefault(); if (draft.name.trim() && draft.definition.trim()) void save(); }}>
      <label>Nome<input autoFocus value={draft.name} maxLength={200} required onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <label>Categoria<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as Category })}>{categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select></label>
      <label>Definizione<textarea rows={3} value={draft.definition} required maxLength={8000} onChange={(event) => setDraft({ ...draft, definition: event.target.value })} placeholder="In una frase, con parole tue" /></label>
      {longFields.map((field) => <label key={field.key}>{field.label}<textarea rows={2} value={draft[field.key]} maxLength={8000} placeholder={field.placeholder} onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} /></label>)}
      <Feedback error={action.error} />
      <div className="cy-actions cy-drawer__foot"><button type="submit" className="cy-primary" disabled={action.busy || !draft.name.trim() || !draft.definition.trim()}>{figure ? "Salva modifiche" : "Aggiungi all'atlante"}</button></div>
    </form>
  </Drawer>;
}
