import { useCallback, useEffect, useRef, useState } from "react";
import type { TaskDetail, TaskInput, TaskPriority, TaskStatus, TaskSummary } from "@the-plan/contracts";
import { Check, Trash2, X } from "lucide-react";
import { changedFields } from "../../missions/conflict";
import { ConflictPanel } from "../../missions/ConflictPanel";
import { discardDraft, useDraftForm } from "../../missions/draftGuard";
import { descendantIdsOf, MISSION_PRIORITY_LABELS, MISSION_STATUS_LABELS, progressOf } from "../../missions/missionHierarchy";
import { missionRequest, mutateMission, RequestError, useMissionData, usePagedMissions } from "../../missions/missionClient";
import { MissionRecurrencePanel } from "../../missions/MissionRecurrencePanel";
import { SavingsGoal } from "../../savings/SavingsGoal";
import { LinkedBodyProgram } from "../../worlds/body/LinkedProgram";
import { MissionStepsList } from "../../missions/MissionStepsList";
import { formatCivilDate } from "../../missions/recurrencePreview";
import { buildMissionPatchPayload, normalizeWebLink, formatLinkLabel } from "../../worlds/shell/WorldMissionSheet";
import { romeDate, clock } from "../../temporal/dates";
import { sectors } from "../sectors";
import "./dossier.css";

interface Props {
  taskId: string;
  occurrence?: { key: string; tick: number };
  onTitle: (id: string, title: string) => void;
  onOpenMission: (id: string) => void;
  onDismiss: () => void;
}

export function MissionProjection(props: Props) {
  const { data, error } = useMissionData<TaskDetail>("/tasks/" + props.taskId);
  const [base, freeze] = useState<TaskDetail>();
  const [saved, setSaved] = useState(false);
  const { onTitle } = props;
  useEffect(() => { if (data) onTitle(data.id, data.title); }, [data, onTitle]);
  if (!data) return <p role={error ? "alert" : "status"}>{error ?? "Apertura dossier…"}</p>;
  const task = base ?? data;
  return <Editor {...props} key={task.version} task={task} current={data} dirty={!!base} saved={saved}
    mark={() => { freeze(task); setSaved(false); }} reset={ok => { freeze(undefined); setSaved(ok); }} />;
}

function draftPatch(form: HTMLFormElement, task: TaskDetail, version: number) {
  const data = new FormData(form);
  const value = (key: string) => String(data.get(key) ?? "").trim();
  const links = value("links").split(/\r?\n/).filter(Boolean).map(url => {
    const link = normalizeWebLink(url);
    if (!link) throw Error("Controlla i link e inserisci un indirizzo web per riga.");
    return link;
  });
  const areaId = value("areaId") || null;
  const patch = buildMissionPatchPayload({
    title: value("title"), description: String(data.get("description")), notes: String(data.get("notes")),
    status: value("status") as TaskStatus, priority: value("priority") as TaskPriority, parentId: value("parentId"),
    dueOn: value("dueOn"), scheduledOn: value("scheduledOn"), estimatedMinutes: value("minutes"),
    links, tags: value("tags").split(",").map(t => t.trim()).filter(Boolean),
    otherAreaIds: data.getAll("other").map(String).filter(id => id !== areaId), overrideReason: value("reason"),
  }, task, areaId ?? "", version);
  if (!patch.title) throw Error("Scrivi il titolo della missione.");
  patch.areaId = areaId;
  // A timed value displayed as a civil day must survive an unrelated edit.
  if (task.dueAt && value("dueOn") === romeDate(new Date(task.dueAt))) { delete patch.dueAt; delete patch.dueOn; }
  else if (task.dueAt && !value("dueOn")) patch.dueAt = null;
  if (task.startsAt && value("scheduledOn") === romeDate(new Date(task.startsAt))) {
    delete patch.scheduledOn; delete patch.startsAt; delete patch.endsAt;
  } else if (task.startsAt && !value("scheduledOn")) { patch.startsAt = null; patch.endsAt = null; }
  for (const key of Object.keys(patch) as (keyof TaskInput)[]) {
    if (key !== "version" && key in task && JSON.stringify(patch[key]) === JSON.stringify(task[key as keyof TaskDetail])) delete patch[key];
  }
  return patch;
}

function Editor({ occurrence, task, current, dirty, saved, mark, reset, onOpenMission, onDismiss }: Props & {
  task: TaskDetail; current: TaskDetail; dirty: boolean; saved: boolean; mark: () => void; reset: (saved: boolean) => void;
}) {
  const path = "/tasks/" + task.id;
  const [error,setError] = useState("");
  const [conflict,setConflict] = useState<TaskDetail>();
  const [reason,setReason] = useState(false);
  const [busy,setBusy] = useState(false);
  const [trash,setTrash] = useState(false);
  const [advanced,setAdvanced] = useState(false);
  const [done,setDone] = useState(task.status === "COMPLETED");
  const [dueVal,setDueVal] = useState(task.dueOn ?? (task.dueAt ? romeDate(new Date(task.dueAt)) : ""));
  const [schedVal,setSchedVal] = useState(task.scheduledOn ?? (task.startsAt ? romeDate(new Date(task.startsAt)) : ""));
  const form = useRef<HTMLFormElement>(null);
  const override = useRef<number | undefined>(undefined);
  const parent = useMissionData<TaskSummary>(task.parentId ? "/tasks/" + task.parentId : null);
  const candidates = usePagedMissions<TaskSummary>(advanced ? "/tasks?order=manual" : null);
  const exclude = descendantIdsOf(task.id, candidates.data ?? []);
  const progress = progressOf(current);
  const draft = useDraftForm(async el => {
    if (conflict && !override.current) return false;
    try {
      setError("");
      const patch = draftPatch(el,task,override.current ?? task.version);
      override.current = undefined;
      await mutateMission(path,"PATCH",patch);
      reset(true);
      return true;
    } catch (e) {
      if (e instanceof RequestError && e.details.code === "VERSION") {
        setConflict(await missionRequest<TaskDetail>(path).catch(() => undefined));
      }
      if (e instanceof RequestError && e.details.code === "OPEN_DEPENDENCIES") {
        setReason(true);
        setConflict(undefined);
        requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>("[name=reason]")?.focus());
      }
      setError(e instanceof Error ? e.message : "Salvataggio non riuscito.");
      return false;
    }
  });
  async function action(run: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await run(); } catch (e) { setError(e instanceof Error ? e.message : "Operazione non riuscita."); }
    finally { setBusy(false); }
  }
  function remove(scope: "only" | "branch") {
    void action(async () => {
      await mutateMission(path+"?scope="+scope,"DELETE");
      discardDraft(form.current);
      onDismiss();
    });
  }
  function clearDate(name: "dueOn" | "scheduledOn") {
    if (name === "dueOn") setDueVal("");
    else setSchedVal("");
    const field = form.current?.elements.namedItem(name) as HTMLInputElement | null;
    if (field) {
      field.value = "";
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const timed = (at: string | null) => at ? " · " + clock(at) : "";
  const attach = draft.ref;
  const bind = useCallback((el: HTMLFormElement | null) => {form.current=el;attach(el);}, [attach]);
  return <form className="cc-form dossier" ref={bind} onSubmit={draft.onSubmit}
    onChange={event => { if (event.target.getAttribute("name")) {mark(); draft.onChange();} }}>
    <div className="dos-info">
      {task.parentId && <button type="button" onClick={() => onOpenMission(task.parentId!)}>↑ {parent.data?.title ?? "Missione padre"}</button>}
      <span role="status">{dirty ? "Modifiche non salvate" : saved ? "Salvato" : "Dossier"}</span>
      {progress && <span>{progress.label}</span>}
    </div>
    <div className="dos-title">
      <button type="button" aria-pressed={done} aria-label={done?"Riapri":"Completa"} onClick={() => {
        const field = form.current!.elements.namedItem("status") as HTMLSelectElement;
        field.value=done?"TODO":"COMPLETED"; field.dispatchEvent(new Event("change",{bubbles:true}));
      }}>{done && <Check size={18}/>}</button>
      <input name="title" defaultValue={task.title} required maxLength={200} aria-label="Titolo" />
    </div>
    <div className="dos-fields">
      <label>Stato<select name="status" defaultValue={task.status} onChange={e=>setDone(e.target.value==="COMPLETED")}>
        {Object.entries(MISSION_STATUS_LABELS).filter(([id])=>id!=="CANCELLED" || task.status===id).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Priorità<select name="priority" defaultValue={task.priority}>{Object.entries(MISSION_PRIORITY_LABELS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Mondo<select name="areaId" defaultValue={task.areaId ?? ""}><option value="">Senza area</option>{sectors.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <label>Pianificata per{timed(task.startsAt)}
        <span className="dos-date-wrap">
          <input name="scheduledOn" type="date" value={schedVal} onChange={(e) => setSchedVal(e.target.value)} />
          {schedVal && <button type="button" className="dos-clear-date" aria-label="Rimuovi data pianificata" title="Rimuovi data pianificata" onClick={() => clearDate("scheduledOn")}><X size={14} /></button>}
        </span>
      </label>
      <label>Scadenza{timed(task.dueAt)}
        <span className="dos-date-wrap">
          <input name="dueOn" type="date" value={dueVal} onChange={(e) => setDueVal(e.target.value)} />
          {dueVal && <button type="button" className="dos-clear-date" aria-label="Rimuovi scadenza" title="Rimuovi scadenza" onClick={() => clearDate("dueOn")}><X size={14} /></button>}
        </span>
      </label>
    </div>
    {current.completedAt && <small>Data di completamento · {formatCivilDate(romeDate(new Date(current.completedAt)), { weekday: "short", year: true })}</small>}
    {(task.startsAt || task.dueAt) && <small>Modificando la data rimuovi il relativo orario. Per cambiare l’ora usa l’editor completo.</small>}
    {current.nextScheduledDate && !current.hasRecurrence && <small>Prossimo blocco in calendario · {current.nextScheduledDate}</small>}
    <LinkedBodyProgram taskId={current.id} areaId={current.areaId} />
    <SavingsGoal taskId={current.id} status={current.status} onComplete={() => {
      const field = form.current!.elements.namedItem("status") as HTMLSelectElement;
      field.value = "COMPLETED"; field.dispatchEvent(new Event("change", { bubbles: true }));
      form.current!.requestSubmit();
    }} />
    <MissionRecurrencePanel task={current} occurrence={occurrence} />
    <MissionStepsList task={current} areaId={task.areaId} recurring={Boolean(current.hasRecurrence)} onOpenMission={onOpenMission} />
    <label>Descrizione<textarea name="description" rows={3} defaultValue={task.description}/></label>
    <label>Appunti<textarea name="notes" rows={3} defaultValue={task.notes}/></label>
    <label>Link · uno per riga<textarea name="links" rows={2} defaultValue={task.links.join("\n")}/></label>
    {task.links.map(url=><a key={url} href={url} target="_blank" rel="noreferrer">{formatLinkLabel(url)}</a>)}
    {task.resources.length>0 && <section><h3>Risorse</h3>{task.resources.map(r=><p key={r.id}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.title}</a>:r.title}</p>)}</section>}
    <label>Etichette · separate da virgole<input name="tags" defaultValue={task.tags.join(", ")}/></label>
    <details onToggle={e=>{if(e.currentTarget.open)setAdvanced(true);}}><summary>Opzioni avanzate</summary>
      <label>Missione padre<select name="parentId" defaultValue={task.parentId ?? ""}><option value="">Nessuna</option>
        {task.parentId && <option value={task.parentId}>{parent.data?.title ?? "Padre attuale"}</option>}
        {candidates.data?.filter(t=>t.id!==task.parentId && !exclude.has(t.id) && t.status!=="CANCELLED").map(t=><option key={t.id} value={t.id}>{t.title}</option>)}
      </select></label>
      {candidates.error && <p role="alert">{candidates.error}</p>}
      <label>Durata stimata · minuti<input type="number" min="1" name="minutes" defaultValue={task.estimatedMinutes ?? ""}/></label>
      <fieldset><legend>Altre aree</legend>{sectors.map(s=><label key={s.id}><input type="checkbox" value={s.id} name="other" defaultChecked={task.otherAreaIds.includes(s.id)}/>{s.title}</label>)}</fieldset>
    </details>
    <a href={"#/task/"+task.id}>Editor completo · risorse, dipendenze e ricorrenze ↗</a>
    {reason && <label>Motivazione per completare con dipendenze aperte<input required name="reason"/></label>}
    {conflict && <ConflictPanel title={"Versione "+conflict.version+" salvata altrove"} busy={busy}
      fields={changedFields(task, conflict, {
        Titolo:t=>t.title, Descrizione:t=>t.description, Appunti:t=>t.notes, Stato:t=>t.status, Priorità:t=>t.priority,
        Mondo:t=>[t.areaId,...t.otherAreaIds], Padre:t=>t.parentId, Scadenza:t=>[t.dueOn,t.dueAt],
        Pianificazione:t=>[t.scheduledOn,t.startsAt,t.endsAt], Durata:t=>t.estimatedMinutes, Etichette:t=>t.tags, Link:t=>t.links
      })}
      overwriteLabel="Applica le mie modifiche"
      onOverwrite={()=>{override.current=conflict.version;form.current?.requestSubmit();override.current=undefined;}}
      onDiscard={()=>{discardDraft(form.current);reset(false);window.dispatchEvent(new Event("the-plan:data-change"));}}
      onContinue={()=>{setConflict(undefined);setError("");}}>
      <p>La tua bozza è conservata. Titolo salvato · {conflict.title}</p>
    </ConflictPanel>}
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" disabled={busy} onClick={()=>setTrash(!trash)}><Trash2 size={15}/> Cestino</button>
      <button type="submit" className="cc-action" disabled={busy || !!conflict}>Salva</button></footer>
    {trash && <section>Che cosa vuoi spostare nel Cestino?
      <button type="button" disabled={busy} onClick={()=>remove("only")}>Solo questa missione</button>
      {!!current.children.length && <button type="button" disabled={busy} onClick={()=>remove("branch")}>Intero ramo</button>}
      <button type="button" onClick={()=>setTrash(false)}>Annulla</button>
    </section>}
  </form>;
}
