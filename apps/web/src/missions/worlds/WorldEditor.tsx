import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { discardDraft, leaveEditor, saveDraft, useDraftForm } from "../draftGuard";
import { changedFields, describeChangedFields } from "../conflict";
import { RequestError } from "../missionClient";
import { principles } from "../../cosmic/principles";
import { sectors } from "../../cosmic/sectors";
import { notifyWorldDataChanged, worldRequest } from "./worldData";

export type WorldCollection = "goals" | "projects" | "topics" | "resources" | "records" | "milestones";

type OptionalText = string | null;
type OptionalNumber = number | null;

export interface WorldItem {
  id: string;
  title: string;
  description?: OptionalText;
  notes?: OptionalText;
  archivedAt?: OptionalText;
  updatedAt?: string;
  kind?: string;
  status?: string;
  horizon?: OptionalText;
  startDate?: OptionalText;
  targetDate?: OptionalText;
  date?: OptionalText;
  url?: OptionalText;
  parentId?: OptionalText;
  goalId?: OptionalText;
  projectId?: OptionalText;
  topicId?: OptionalText;
  recordId?: OptionalText;
  principleKey?: OptionalText;
  subject?: OptionalText;
  text?: OptionalText;
  musicalKey?: OptionalText;
  genre?: OptionalText;
  daw?: OptionalText;
  bpm?: OptionalNumber;
  progress?: OptionalNumber;
  durationMinutes?: OptionalNumber;
  actualMinutes?: OptionalNumber;
  completed?: boolean;
  areaIds?: readonly string[];
  goalIds?: readonly string[];
  taskIds?: readonly string[];
}

export interface WorldRecordKind {
  id: string;
  label: string;
  fields: readonly string[];
}

interface WorldEditorProps {
  areaId: string;
  collection: WorldCollection;
  item?: WorldItem;
  recordKind?: WorldRecordKind;
  defaultGoalId?: string;
  defaultProjectId?: string;
  goals: readonly WorldItem[];
  projects: readonly WorldItem[];
  topics: readonly WorldItem[];
  records: readonly WorldItem[];
  tasks: readonly { id: string; title: string }[];
  onClose: () => void;
  onSaved: () => void;
}

const collectionLabels: Record<WorldCollection, string> = {
  goals: "obiettivo", projects: "progetto", topics: "argomento", resources: "risorsa", records: "contenuto", milestones: "traguardo",
};

const statuses = [
  { id: "PLANNED", title: "Pianificato" },
  { id: "ACTIVE", title: "Attivo" },
  { id: "PAUSED", title: "Sospeso" },
  { id: "COMPLETED", title: "Completato" },
];

const horizons = [
  { id: "SHORT", title: "Breve termine" },
  { id: "MEDIUM", title: "Medio termine" },
  { id: "LONG", title: "Lungo termine" },
];

type Option = { id: string; title: string; archivedAt?: OptionalText };

function ChoiceList({ label, name, options, selected = [] }: {
  label: string;
  name: string;
  options: readonly Option[];
  selected?: readonly string[];
}) {
  return (
    <details className="world-editor__choices">
      <summary>{label}{selected.length ? ` (${selected.length} collegati)` : ""}</summary>
      <fieldset aria-label={label}>
        {options.length ? options.map((option) => (
          <label key={option.id}>
            <input type="checkbox" name={name} value={option.id} defaultChecked={selected.includes(option.id)} />
            <span>{option.title}{option.archivedAt ? " (archiviato)" : ""}</span>
          </label>
        )) : <p>Nessun elemento da collegare.</p>}
      </fieldset>
    </details>
  );
}

function Relation({ name, label, options, selected }: {
  name: string;
  label: string;
  options: readonly Option[];
  selected?: OptionalText;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={selected ?? ""}>
        <option value="">Nessuno</option>
        {options.map((option) => (
          <option value={option.id} key={option.id}>{option.title}{option.archivedAt ? " (archiviato)" : ""}</option>
        ))}
      </select>
    </label>
  );
}

function Field({ label, name, value, type = "text", min, max }: {
  label: string;
  name: string;
  value?: string | number | null;
  type?: "text" | "number" | "date" | "url";
  min?: number;
  max?: number;
}) {
  return (
    <label>
      {label}
      <input type={type} name={name} defaultValue={value ?? ""} min={min} max={max} maxLength={type === "url" ? 2048 : 240} />
    </label>
  );
}

function InputRow({ children }: { children: ReactNode }) {
  return <div className="world-editor__row">{children}</div>;
}

function RecordFields({ kind, item }: { kind?: WorldRecordKind; item?: WorldItem }) {
  const fields = new Set(kind?.fields);
  return (
    <>
      <InputRow>
        {fields.has("subject") && <Field label="Materia, tema o riferimento" name="subject" value={item?.subject} />}
        {fields.has("date") && <Field label="Data" name="date" type="date" value={item?.date} />}
        {fields.has("progress") && <Field label="Avanzamento (%)" name="progress" type="number" min={0} max={100} value={item?.progress} />}
      </InputRow>
      <InputRow>
        {fields.has("durationMinutes") && <Field label="Durata programmata (minuti)" name="durationMinutes" type="number" min={1} value={item?.durationMinutes} />}
        {fields.has("actualMinutes") && <Field label="Durata effettiva (minuti)" name="actualMinutes" type="number" min={1} value={item?.actualMinutes} />}
        {fields.has("principleKey") && (
          <Relation name="principleKey" label="Principio di riferimento" selected={item?.principleKey} options={principles.map(({ id, number, title }) => ({ id, title: `${number}. ${title}` }))} />
        )}
      </InputRow>
      {fields.has("text") && <label>Testo<textarea name="text" rows={6} defaultValue={item?.text ?? ""} maxLength={30000} /></label>}
    </>
  );
}

const numericFields = new Set(["bpm", "durationMinutes", "actualMinutes", "progress"]);
const nullableFields = new Set([
  "description", "notes", "horizon", "startDate", "targetDate", "date", "url", "parentId", "projectId", "goalId", "topicId", "recordId",
  "principleKey", "subject", "text", "musicalKey", "genre", "daw",
]);

function editorPayload(form: HTMLFormElement, props: WorldEditorProps) {
  const fields = new FormData(form);
  const data: Record<string, unknown> = {};
  const listKeys = props.collection === "projects" ? ["areaIds", "goalIds"]
    : props.collection === "goals" ? ["areaIds"]
    : props.collection === "records" || props.collection === "resources" ? ["taskIds"] : [];
  for (const [name, rawValue] of fields) {
    if (typeof rawValue !== "string" || listKeys.includes(name)) continue;
    const value = rawValue.trim();
    if (numericFields.has(name)) data[name] = value ? Number(value) : null;
    else if (nullableFields.has(name)) data[name] = value || null;
    else if (value) data[name] = value;
  }
  for (const name of listKeys) {
    const checked = fields.getAll(name);
    // A linked task may belong to another sector or still be loading.
    const unavailable = name === "taskIds" ? props.item?.taskIds?.filter((id) =>
      !props.tasks.some((option) => option.id === id)) ?? [] : [];
    data[name] = [...checked, ...unavailable];
  }
  if (props.collection === "milestones") data.completed = fields.has("completed");
  if (props.collection === "records" && props.recordKind && !props.item) data.kind = props.recordKind.id;
  return data;
}

const worldConflictFields = Object.fromEntries(([
  ["Titolo", "title"], ["Descrizione", "description"], ["Note", "notes"], ["Stato", "status"], ["Orizzonte", "horizon"],
  ["Data di inizio", "startDate"], ["Data obiettivo", "targetDate"], ["Data", "date"], ["Link esterno", "url"],
  ["Argomento superiore", "parentId"], ["Obiettivo", "goalId"], ["Progetto", "projectId"], ["Argomento", "topicId"],
  ["Contenuto collegato", "recordId"], ["BPM", "bpm"], ["Tonalità", "musicalKey"], ["Genere", "genre"], ["DAW", "daw"],
  ["Progresso", "progress"], ["Durata", "durationMinutes"], ["Completato", "completed"], ["Archiviato", "archivedAt"],
  ["Aree collegate", "areaIds"], ["Obiettivi collegati", "goalIds"], ["Task collegati", "taskIds"],
] as const).map(([label, key]) => [label, (value: WorldItem) => Array.isArray(value[key]) ? [...value[key]].sort() : value[key]]));

/** Keeps only what the user changed, so saving over a newer version cannot revert fields changed elsewhere. */
function keepUserChanges(payload: Record<string, unknown>, opened: WorldItem) {
  const comparable = (value: unknown) => JSON.stringify(Array.isArray(value) ? [...value].sort() : value ?? null);
  for (const key of Object.keys(payload)) {
    if (comparable(payload[key]) === comparable((opened as unknown as Record<string, unknown>)[key])) delete payload[key];
  }
}

export function WorldEditor(props: WorldEditorProps) {
  const { areaId, collection, item, recordKind, goals, projects, topics, records, tasks } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState<{ latest: WorldItem; fields: string[] }>();
  // The version the editor was opened with; it moves only when the user chooses to save over a newer one.
  const opened = useRef(item);
  const expectedUpdatedAt = useRef(item?.updatedAt);
  const formElement = useRef<HTMLFormElement | null>(null);
  const conflictPanel = useRef<HTMLElement>(null);
  useEffect(() => { if (conflict) conflictPanel.current?.scrollIntoView({ block: "nearest" }); }, [conflict]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    props.onClose();
  }

  const draft = useDraftForm(async (form) => {
    setSaving(true);
    setError("");
    try {
      const base = `/api/worlds/${areaId}/${collection}`;
      const payload = editorPayload(form, props);
      if (opened.current && expectedUpdatedAt.current !== opened.current.updatedAt) keepUserChanges(payload, opened.current);
      if (item && expectedUpdatedAt.current) payload.expectedUpdatedAt = expectedUpdatedAt.current;
      try {
        await worldRequest(item ? `${base}/${item.id}` : base, item ? "PATCH" : "POST", payload);
      } catch (reason) {
        if (!item || !(reason instanceof RequestError) || reason.status !== 409) throw reason;
        const latest = await worldRequest<WorldItem>(`${base}/${item.id}`).catch(() => undefined);
        if (!latest || latest.updatedAt === expectedUpdatedAt.current) throw reason;
        setConflict({ latest, fields: changedFields(opened.current ?? item, latest, worldConflictFields) });
        throw new Error("Salvataggio rifiutato: il contenuto è stato modificato altrove. Le tue modifiche sono ancora nel modulo, non salvate.", { cause: reason });
      }
      setConflict(undefined);
      notifyWorldDataChanged();
      props.onSaved();
      close();
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
      return false;
    } finally {
      setSaving(false);
    }
  });

  // Stable: a new ref callback on each render would detach the form and drop its draft.
  const attachDraft = draft.ref;
  const attachForm = useCallback((element: HTMLFormElement | null) => { attachDraft(element); formElement.current = element; }, [attachDraft]);

  function overwrite(latest: WorldItem) {
    expectedUpdatedAt.current = latest.updatedAt;
    setConflict(undefined);
    void saveDraft(formElement.current);
  }

  function discardAndClose() {
    discardDraft(formElement.current);
    notifyWorldDataChanged();
    close();
  }

  function requestClose() {
    if (!saving && dialog.current) void leaveEditor(close, dialog.current);
  }

  const title = recordKind?.label ?? collectionLabels[collection];
  const connective = item ? "Modifica" : "Crea";
  const pickGoals = goals.filter((option) => !option.archivedAt || item?.goalIds?.includes(option.id) || item?.goalId === option.id);
  const pickProjects = projects.filter((option) => !option.archivedAt || item?.projectId === option.id);
  const pickTopics = topics.filter((option) => option.id !== item?.id && (!option.archivedAt || item?.parentId === option.id || item?.topicId === option.id));
  const pickRecords = records.filter((option) => !option.archivedAt || item?.recordId === option.id);

  return (
    <dialog
      className="world-editor"
      ref={dialog}
      aria-labelledby="world-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
    >
      <form className="world-editor__form" {...draft} ref={attachForm}>
        <header className="world-editor__head">
          <h2 id="world-editor-title">{connective} {title}</h2>
          <button type="button" className="hud-button" onClick={requestClose} disabled={saving}>Chiudi</button>
        </header>
        <label>Titolo<input name="title" required maxLength={180} defaultValue={item?.title ?? ""} /></label>
        <label>Descrizione<textarea name="description" rows={2} defaultValue={item?.description ?? ""} maxLength={4000} /></label>
        {(collection === "goals" || collection === "projects" || collection === "records") && (
          <Relation name="status" label="Stato" options={statuses} selected={item?.status ?? "ACTIVE"} />
        )}
        {collection === "goals" && (
          <InputRow>
            <Field label="Data obiettivo" name="targetDate" type="date" value={item?.targetDate} />
            <Relation name="horizon" label="Orizzonte" options={horizons} selected={item?.horizon} />
          </InputRow>
        )}
        {collection === "projects" && (
          <>
            <InputRow>
              <Field label="Data di inizio" name="startDate" type="date" value={item?.startDate} />
              <Field label="Data obiettivo" name="targetDate" type="date" value={item?.targetDate} />
            </InputRow>
            {(areaId === "musica" || item?.areaIds?.includes("musica")) && (
              <>
                <InputRow>
                  <Field label="BPM" name="bpm" type="number" min={1} max={999} value={item?.bpm} />
                  <Field label="Tonalità" name="musicalKey" value={item?.musicalKey} />
                </InputRow>
                <InputRow>
                  <Field label="Genere" name="genre" value={item?.genre} />
                  <Field label="DAW" name="daw" value={item?.daw} />
                </InputRow>
              </>
            )}
            <ChoiceList label="Obiettivi collegati" name="goalIds" options={pickGoals} selected={item?.goalIds} />
          </>
        )}
        {(collection === "projects" || collection === "goals") && (
          <ChoiceList label="Aree collegate" name="areaIds" options={sectors} selected={item?.areaIds ?? [areaId]} />
        )}
        {collection === "topics" && <Relation name="parentId" label="Argomento superiore" options={pickTopics} selected={item?.parentId} />}
        {collection === "records" && <RecordFields kind={recordKind} item={item} />}
        {collection === "resources" && (
          <>
            <Field label="Link esterno" name="url" type="url" value={item?.url} />
            <Relation label="Contenuto collegato" name="recordId" options={pickRecords} selected={item?.recordId} />
          </>
        )}
        {collection === "milestones" && (
          <>
            <Field label="Data obiettivo" name="targetDate" type="date" value={item?.targetDate} />
            <label className="world-editor__checkbox"><input type="checkbox" name="completed" defaultChecked={item?.completed} /> Completato</label>
          </>
        )}
        {(collection === "records" || collection === "resources") && (
          <>
            <InputRow>
              <Relation label="Argomento" name="topicId" options={pickTopics} selected={item?.topicId} />
              <Relation label="Obiettivo" name="goalId" options={pickGoals} selected={item?.goalId} />
            </InputRow>
            <ChoiceList label="Task collegati" name="taskIds" options={tasks} selected={item?.taskIds} />
          </>
        )}
        {(collection === "topics" || collection === "records" || collection === "resources" || collection === "milestones") && (
          <Relation label="Progetto" name="projectId" options={pickProjects} selected={item?.projectId ?? props.defaultProjectId} />
        )}
        {collection === "milestones" && <Relation label="Obiettivo" name="goalId" options={pickGoals} selected={item?.goalId ?? props.defaultGoalId} />}
        <label>Note<textarea name="notes" rows={3} defaultValue={item?.notes ?? ""} maxLength={16000} /></label>
        <footer className="world-editor__footer">
          {error && <p role="alert">{error}</p>}
          {conflict && <section ref={conflictPanel} className="world-editor__conflict" role="group" aria-labelledby="world-conflict-title">
            <h3 id="world-conflict-title">Il contenuto è cambiato mentre lo modificavi</h3>
            <p>Un'altra scheda o un'altra vista ha salvato una versione più recente. Il salvataggio è stato rifiutato per non sovrascriverla senza chiedertelo; le tue modifiche sono ancora qui. {describeChangedFields(conflict.fields)}</p>
            <p>Salvando sopra la nuova versione vengono inviati solo i campi che hai modificato tu: dove avete cambiato lo stesso campo vale il tuo valore, gli altri cambiamenti fatti altrove restano.</p>
            <div>
              <button type="button" className="world-action" disabled={saving} onClick={() => overwrite(conflict.latest)}>Salva le mie modifiche sopra la nuova versione</button>
              <button type="button" className="hud-button" disabled={saving} onClick={discardAndClose}>Scarta le mie modifiche e chiudi</button>
              <button type="button" className="hud-button" disabled={saving} onClick={() => setConflict(undefined)}>Continua a modificare</button>
            </div>
          </section>}
          <button type="submit" className="world-action" disabled={saving}>{saving ? "Salvataggio…" : "Salva"}</button>
        </footer>
      </form>
    </dialog>
  );
}
