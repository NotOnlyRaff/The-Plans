import { useState } from "react";
import type { CypherRecord, CypherRecordKind } from "@the-plan/contracts/world-cypher";
import { base, mutate } from "./api";
import { Feedback, splitList, useAction } from "./ui";

export type Field = { key: string; label: string; type: "text" | "long" | "list" | "url" | "bool"; options?: readonly string[]; placeholder?: string; hint?: string };

type Values = { title: string; body: string; tags: string; details: Record<string, string | boolean> };

function toValues(record: CypherRecord | null, fields: Field[]): Values {
  const details: Record<string, string | boolean> = {};
  for (const f of fields) {
    const v = record?.details[f.key];
    details[f.key] = f.type === "bool" ? v === true : Array.isArray(v) ? v.join(", ") : v == null ? "" : String(v);
  }
  return { title: record?.title ?? "", body: record?.body ?? "", tags: record?.tags.join(", ") ?? "", details };
}

/**
 * Modulo unico per le schede di THE CYPHER (diario, atlante, analisi, identità…): crea o modifica con la versione attesa.
 * I campi sono quelli ammessi dall'API per il tipo di scheda; nessun campo libero finisce nel database.
 */
export function RecordForm({ kind, record, fields, extra, titleLabel = "Titolo", bodyLabel = "Testo", bodyRows = 6, onSaved, submit = "Salva" }: {
  kind: CypherRecordKind; record: CypherRecord | null; fields: Field[]; extra?: Record<string, unknown>; titleLabel?: string; bodyLabel?: string | null; bodyRows?: number;
  onSaved: (record: CypherRecord) => void; submit?: string;
}) {
  const [values, setValues] = useState<Values>(() => toValues(record, fields));
  const action = useAction();
  // nuova versione dal server: il modulo si riallinea (aggiornamento durante il render, senza effetto)
  const stamp = `${record?.id ?? ""}:${record?.version ?? 0}`;
  const [seen, setSeen] = useState(stamp);
  if (seen !== stamp) { setSeen(stamp); setValues(toValues(record, fields)); }
  const set = (key: string, value: string | boolean) => setValues({ ...values, details: { ...values.details, [key]: value } });
  async function save() {
    const details: Record<string, unknown> = {};
    for (const f of fields) {
      const v = values.details[f.key];
      details[f.key] = f.type === "bool" ? v === true : f.type === "list" ? splitList(String(v ?? "")) : String(v ?? "").trim() || null;
    }
    const payload = { title: values.title.trim(), body: values.body, tags: splitList(values.tags), details, ...extra };
    const saved = await action.run(() => (record
      ? mutate<CypherRecord>(`${base}/record/${record.id}`, "PATCH", { expectedVersion: record.version, ...payload })
      : mutate<CypherRecord>(`${base}/records/${kind}`, "POST", payload)), "Salvato.");
    if (saved) { onSaved(saved); if (!record) setValues(toValues(null, fields)); }
  }
  return <form className="cy-form" onSubmit={(e) => { e.preventDefault(); if (values.title.trim()) void save(); }}>
    <label>{titleLabel}<input value={values.title} onChange={(e) => setValues({ ...values, title: e.target.value })} maxLength={200} required /></label>
    <div className="cy-form__row">{fields.filter((f) => f.type !== "long").map((f) => <label key={f.key}>{f.label}
      {f.options ? <select value={String(values.details[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)}><option value="">—</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
        : f.type === "bool" ? <input type="checkbox" checked={values.details[f.key] === true} onChange={(e) => set(f.key, e.target.checked)} />
          : <input type={f.type === "url" ? "url" : "text"} value={String(values.details[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder ?? (f.type === "list" ? "separati da virgole" : "")} />}
      {f.hint && <small className="cy-note">{f.hint}</small>}</label>)}</div>
    {fields.filter((f) => f.type === "long").map((f) => <label key={f.key}>{f.label}<textarea rows={3} value={String(values.details[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} /></label>)}
    {bodyLabel && <label>{bodyLabel}<textarea rows={bodyRows} value={values.body} onChange={(e) => setValues({ ...values, body: e.target.value })} /></label>}
    <label>Etichette<input value={values.tags} onChange={(e) => setValues({ ...values, tags: e.target.value })} placeholder="separate da virgole" /></label>
    <div><button type="submit" className="cy-primary" disabled={action.busy}>{submit}</button></div>
    <Feedback error={action.error} done={action.done} />
  </form>;
}
