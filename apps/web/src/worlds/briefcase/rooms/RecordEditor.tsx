import { useRef, useState } from "react";
import type { BriefcaseInput, BriefcaseRecord, BriefcaseRevision } from "@the-plan/contracts/world-briefcase";
import { leaveEditor, useDraftForm } from "../../../missions/draftGuard";
import { mutateMission, useMissionData } from "../../../missions/missionClient";
import { base, forms, type DetailField, type EditableKind } from "../config";
import { message } from "./records";

/** A choice never drops a value written before the list existed. */
function Choice({ name, value, options, placeholder }: { name: string; value: string; options: readonly string[]; placeholder?: string }) {
  return <select name={name} defaultValue={value}>
    {placeholder !== undefined && <option value="">{placeholder}</option>}
    {value && !options.includes(value) && <option>{value}</option>}
    {options.map((option) => <option key={option}>{option}</option>)}
  </select>;
}

function Detail({ field, value }: { field: DetailField; value: string }) {
  const name = `detail-${field.name}`;
  if (field.type === "long") return <label className="bc-wide">{field.label}<textarea name={name} rows={3} defaultValue={value} maxLength={2000} /></label>;
  return <label>{field.label}{typeof field.type === "object"
    ? <Choice name={name} value={value} options={field.type} placeholder="Non indicato" />
    : <input name={name} type={field.type ?? "text"} defaultValue={value} maxLength={2000} placeholder={field.type === "url" ? "https://…" : undefined} />}</label>;
}

export function RecordEditor({ kind, initial: opened, fixed, fixedTitle, defaultExperienceId, experiences = [], onDone }: {
  kind: EditableKind; initial?: BriefcaseRecord; fixed?: Partial<BriefcaseInput>; fixedTitle?: string;
  defaultExperienceId?: string; experiences?: readonly BriefcaseRecord[]; onDone: () => void;
}) {
  const [initial] = useState(opened);
  const saved = useRef(initial);
  const form = forms[kind];
  const visible = (field: DetailField) => !field.legacy || Boolean(initial?.details[field.name]);
  const fields = form.fields.filter(visible);
  const more = (form.more ?? []).filter(visible);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const draft = useDraftForm(async (element, leaving) => {
    const data = new FormData(element);
    const value = (name: string) => String(data.get(name) ?? "");
    const input: BriefcaseInput = {
      title: fixedTitle ?? value("title"),
      ...(form.body && { body: value("body") }),
      ...(form.states && { state: value("state") }),
      ...(form.date && { date: value("date") || null }),
      ...(form.experience && { experienceId: value("experienceId") || null }),
      // The API replaces the details as a whole: start from the stored ones so that no field outside this form is lost.
      details: { ...initial?.details, ...Object.fromEntries([...fields, ...more].map(({ name }) => [name, value(`detail-${name}`)])) },
      ...fixed,
    };
    setError("");
    try {
      saved.current = saved.current
        ? await mutateMission<BriefcaseRecord>(`${base}/record/${saved.current.id}`, "PATCH", { ...input, expectedVersion: saved.current.version })
        : await mutateMission<BriefcaseRecord>(`${base}/records/${kind}`, "POST", input);
      if (!leaving) onDone();
      return true;
    } catch (reason) {
      setError(message(reason, "Salvataggio non riuscito."));
      return false;
    }
  });

  async function archive() {
    const record = saved.current!;
    setBusy(true);
    setError("");
    try {
      await mutateMission(`${base}/record/${record.id}`, "PATCH", { expectedVersion: record.version, archived: !record.archivedAt });
      onDone();
    } catch (reason) { setError(message(reason)); setBusy(false); }
  }

  const experienceId = (initial ? initial.experienceId : defaultExperienceId) ?? "";
  return <>
    <form {...draft} className="bc-form" aria-label={initial ? form.edit : form.add}>
      {form.title && <label className="bc-wide">{form.title}<input name="title" defaultValue={initial?.title} maxLength={160} required data-autofocus /></label>}
      {form.experience && <label className="bc-wide">Esperienza<select name="experienceId" defaultValue={experienceId} required={form.experience === "required"}>
        <option value="">{form.experience === "required" ? "Scegli un’esperienza" : "Nessuna in particolare"}</option>
        {experienceId && !experiences.some((row) => row.id === experienceId) && <option value={experienceId}>Esperienza collegata</option>}
        {experiences.map((row) => <option key={row.id} value={row.id}>{[row.title, row.details.company].filter(Boolean).join(" · ")}</option>)}
      </select></label>}
      {form.states && <label className="bc-wide">Stato<Choice name="state" value={initial ? initial.state : form.states[0]!} options={form.states}
        placeholder={initial && !initial.state ? "Non indicato" : undefined} /></label>}
      {form.date && <label>{form.date}<input name="date" type="date" defaultValue={initial?.date ?? ""} /></label>}
      {fields.map((field) => <Detail key={field.name} field={field} value={initial?.details[field.name] ?? ""} />)}
      {form.body && <label className="bc-wide">{form.body}<textarea name="body" defaultValue={initial?.body} rows={4} maxLength={20000} /></label>}
      {more.length > 0 && <details className="bc-wide bc-more"><summary>Altri dettagli</summary>
        <div className="bc-form">{more.map((field) => <Detail key={field.name} field={field} value={initial?.details[field.name] ?? ""} />)}</div></details>}
      {error && <p className="bc-wide" role="alert">{error}</p>}
      <div className="bc-wide bc-form__actions">
        <button type="submit" className="bc-btn bc-btn--gold" disabled={busy}>Salva</button>
        <button type="button" className="bc-btn" onClick={() => void leaveEditor(onDone)}>Annulla</button>
        {initial && kind !== "project-profile" && <button type="button" className="bc-btn bc-btn--quiet" disabled={busy} onClick={() => void leaveEditor(() => void archive())}>
          {initial.archivedAt ? "Ripristina" : "Archivia"}</button>}
      </div>
    </form>
    {initial && initial.version > 1 && <History id={initial.id} />}
  </>;
}

function History({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const log = useMissionData<BriefcaseRevision[]>(open ? `${base}/record/${id}/history` : null);
  return <details className="bc-more" onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Versioni precedenti</summary>
    {log.loading && <p className="bc-note" role="status">Caricamento…</p>}{log.error && <p role="alert">{log.error}</p>}
    <ul className="bc-plain">{log.data?.map(({ version, savedAt, snapshot }) => <li key={version}>
      <small>Versione {version}, {new Date(savedAt).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}</small>
      <strong>{snapshot.title}</strong>{snapshot.body && <p className="bc-prose">{snapshot.body}</p>}</li>)}</ul>
  </details>;
}
