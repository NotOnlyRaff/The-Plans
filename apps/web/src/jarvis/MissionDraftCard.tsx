import { useId, useState, type CSSProperties, type Ref } from "react";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionDraftChange } from "@the-plan/contracts/proposals";
import { formatCivilDate } from "../missions/recurrencePreview";
import {
  changeMark, createLabel, draftStatusLabels, draftTree, draftWorld, editLabel, formatDueOn, formatMinutes, markLabels, missionWorldHref, priorityLabels,
  totalEstimate, type DraftEdit, type DraftNode, type DraftWorld,
} from "./missionDraft";

/**
 * Sprint 08.4 · bozza di missioni nel flusso della chat, accanto alla risposta che la introduce. Tre livelli di lettura:
 * a colpo d'occhio (stato, missione padre, mondo, risultato atteso), l'albero compatto delle sotto-missioni, i dettagli su
 * richiesta. Una sola azione primaria che dice che cosa verrà salvato; le modifiche si chiedono scrivendo nel composer.
 */
export function MissionDraftCard({ proposal, change, busy, locked, notice, onCreate, onDiscard, onEdit, onOpenMission, openRef }: {
  proposal: JarvisProposal;
  /** Differenza dall'ultima revisione, solo se riguarda la revisione mostrata. */
  change: MissionDraftChange | null;
  busy: boolean;
  /** Perché la creazione non è disponibile ora (risposta in corso, chat di un altro account). */
  locked: string | null;
  notice: string | null;
  onCreate: () => void;
  onDiscard: () => void;
  onEdit: () => void;
  onOpenMission: (taskId: string) => void;
  /** «Apri missione»: riceve il fuoco dopo una creazione dal pulsante. */
  openRef?: Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const [discarding, setDiscarding] = useState(false);
  const tree = draftTree(proposal);
  const root = tree.roots[0] ?? null;
  const single = tree.roots.length === 1 ? root : null;
  const world = draftWorld(root?.areaId ?? null);
  const assumed = tree.roots.some((node) => node.areaAssumed);
  const awaiting = proposal.status === "awaiting_confirmation";
  const applied = proposal.status === "applied";
  const closed = !awaiting && !applied;
  const created = (ref: string) => (applied ? proposal.result?.refs[ref] : undefined) ?? null;
  const rootId = (root ? created(root.ref) : null) ?? (applied ? proposal.result?.updated[0] ?? null : null);
  /** Sprint 09.4 · E2: una bozza che tocca solo missioni esistenti è una «Modifica», non una creazione. */
  const editsOnly = tree.roots.length === 0 && tree.edits.length > 0;
  const editTargets = [...new Map(tree.edits.map((edit) => [edit.targetId, edit.target])).entries()];
  const estimate = totalEstimate(tree.roots);
  const estimateText = formatMinutes(estimate.minutes);
  const scheduled = formatDueOn(root?.scheduledOn ?? null);
  const due = formatDueOn(root?.dueOn ?? null);
  const rootRecurrence = single?.recurrence ?? null;
  const items = single ? single.children : tree.roots;
  const titleId = `${id}-title`;
  const hintId = `${id}-hint`;
  const shownChange = change && change.toRevision === proposal.revision && awaiting ? change : null;
  const blocked = busy || Boolean(locked) || proposal.conflicts.length > 0;
  const style = world ? { "--draft-accent": world.accent } as CSSProperties : undefined;

  return (
    <article className="jv-draft" data-status={proposal.status} data-draft-kind={editsOnly ? "edit" : tree.edits.length ? "mixed" : "create"} aria-labelledby={titleId} aria-busy={busy || undefined} style={style}
      data-proposal-id={proposal.id} data-revision={proposal.revision}>
      <header className="jv-draft__head">
        <span className="jv-draft__state" data-status={proposal.status}><span className="sr-only">Stato: </span>{editsOnly ? editStatusLabels[proposal.status] : draftStatusLabels[proposal.status]}</span>
        {editsOnly && <span className="jv-draft__kind">Modifica</span>}
        {world ? <span className="jv-draft__world" title={world.worldTitle ?? undefined}><i aria-hidden="true" /><span className="sr-only">Mondo: </span>{world.title}{assumed && awaiting && <em> · ipotesi</em>}</span>
          : root && <span className="jv-draft__world" data-missing="true"><span className="sr-only">Mondo: </span>Nessun mondo</span>}
        {(estimateText || scheduled || due || root?.priority) && <span className="jv-draft__facts">
          {root?.priority && <span className="jv-draft__priority" data-priority={root.priority}>Priorità {priorityLabels[root.priority]}</span>}
          {estimateText && <span title="Durata stimata: non è il tempo a disposizione">{estimate.missing ? "almeno " : "stima "}{estimateText}</span>}
          {scheduled && <span>pianificata {scheduled}</span>}
          {due && <span>scadenza {due}</span>}
        </span>}
      </header>
      <h4 id={titleId} className="jv-draft__title">{single ? single.title : editsOnly && editTargets.length === 1 && editTargets[0]![1] ? `«${editTargets[0]![1]}»` : proposal.title}</h4>
      {single?.description && <p className="jv-draft__result"><span className="sr-only">Risultato atteso: </span>{single.description}</p>}
      {rootRecurrence?.preview && (
        <div className="jv-draft__recurrence" aria-label="Anteprima serie ricorrente">
          <div className="jv-draft__rec-head">
            <strong>{rootRecurrence.preview.summary}</strong>
            {rootRecurrence.preview.totalCount !== null && (
              <span className="jv-draft__rec-count">{rootRecurrence.preview.totalCount} occorrenze</span>
            )}
          </div>
          <p className="jv-draft__rec-range">
            {rootRecurrence.preview.firstDate && (
              <>Prima seduta: <strong>{formatCivilDate(rootRecurrence.preview.firstDate, { weekday: "short", year: true })}</strong></>
            )}
            {rootRecurrence.preview.lastDate && (
              <> · Ultima seduta: <strong>{formatCivilDate(rootRecurrence.preview.lastDate, { weekday: "short", year: true })}</strong></>
            )}
            {rootRecurrence.rule.endDate && (
              <> · Termine serie: {formatCivilDate(rootRecurrence.rule.endDate, { year: true })}</>
            )}
          </p>
          {rootRecurrence.preview.dates.length > 0 && (
            <div className="jv-draft__rec-dates">
              {rootRecurrence.preview.dates.slice(0, 12).map((date, idx) => (
                <span key={`${date}-${idx}`} className="jv-draft__rec-chip">
                  {formatCivilDate(date, { weekday: "short" })}
                </span>
              ))}
              {rootRecurrence.preview.truncated && <span className="jv-draft__rec-chip">…</span>}
            </div>
          )}
        </div>
      )}
      {shownChange && <p className="jv-draft__change"><strong>Aggiornata</strong> · {shownChange.summary}</p>}
      {single?.existingParent && <p className="jv-draft__note">Sarà una sotto-missione di una missione già esistente.</p>}

      {closed ? <p className="jv-draft__note">{closedText(proposal, editsOnly)}</p> : <>
        {single && single.checklist.length > 0 && <Checklist items={single.checklist} label="Checklist della missione" />}
        {tree.edits.length > 0 && tree.roots.length > 0 && <p className="jv-draft__section">Nuove missioni</p>}
        {items.length > 0
          ? <ol className="jv-draft__tree" aria-label={single ? `Sotto-missioni (${items.length})` : `Missioni (${items.length})`}>
            {items.map((node) => <DraftRow key={node.ref} node={node} parentArea={root?.areaId ?? null} change={shownChange} created={created} onOpenMission={onOpenMission} />)}
          </ol>
          : single && <p className="jv-draft__note">Missione unica, senza sotto-missioni.</p>}
        {estimate.missing > 0 && estimateText && <p className="jv-draft__note">{estimate.missing === 1 ? "Una missione è" : `${estimate.missing} missioni sono`} ancora senza stima.</p>}
        {tree.edits.length > 0 && <div className="jv-draft__edits">
          {tree.roots.length > 0 && <p className="jv-draft__section">Modifiche a missioni esistenti</p>}
          <ul>{tree.edits.map((edit) => <EditRow key={edit.key} edit={edit} showTarget={!editsOnly || editTargets.length > 1} />)}</ul>
        </div>}
      </>}

      {proposal.conflicts.map((conflict, index) => <p key={index} className="jv-ai__warning">{conflict}</p>)}
      {proposal.error && (awaiting || proposal.status === "failed") && <p className="jv-ai__alert" role={awaiting ? undefined : "alert"}>{proposal.error.message}</p>}
      {notice && <p className="jv-ai__alert" role="alert">{notice}</p>}

      {awaiting && <footer className="jv-draft__foot">
        {discarding ? <div className="jv-draft__actions" role="group" aria-label="Scartare la bozza?">
          <span className="jv-draft__ask">Scartare la bozza? Non verrà creato nulla.</span>
          <button type="button" className="jv-draft__danger" disabled={busy} onClick={() => { setDiscarding(false); onDiscard(); }}>Scarta bozza</button>
          <button type="button" onClick={() => setDiscarding(false)}>Annulla</button>
        </div> : <div className="jv-draft__actions">
          <button type="button" className="jv-draft__create" disabled={blocked} aria-describedby={hintId} onClick={onCreate}>
            {busy ? "Creazione…" : createLabel(tree)}
          </button>
          <button type="button" disabled={busy} onClick={() => setDiscarding(true)}>Scarta</button>
          <button type="button" className="jv-draft__edit" onClick={onEdit}>Modifica<span className="jv-draft__edit-more"> scrivendo</span></button>
        </div>}
        <p id={hintId} className="jv-draft__hint">
          {locked ?? (proposal.conflicts.length ? "Risolvi i conflitti indicati scrivendo a JARVIS, poi crea."
            : editsOnly ? "Nulla cambia finché non premi «Applica le modifiche». Per correggerle scrivilo a JARVIS."
            : assumed ? "Il mondo è un'ipotesi: correggilo scrivendo. Puoi anche scrivere «crea le missioni»."
            : "Chiedi modifiche scrivendo, per esempio «unisci le ultime due», oppure scrivi «crea le missioni».")}
        </p>
      </footer>}

      {applied && <footer className="jv-draft__foot">
        <p className="jv-draft__done" role="status">{appliedSummary(proposal, tree.count)}</p>
        <div className="jv-draft__actions">
          {rootId && <button ref={openRef} type="button" className="jv-draft__create" data-task-id={rootId} onClick={() => onOpenMission(rootId)}>{editsOnly ? "Apri la missione" : "Apri missione"}</button>}
          {editsOnly && editTargets.slice(1).map(([taskId, target]) => <button key={taskId} type="button" className="jv-ai__link" data-task-id={taskId} onClick={() => onOpenMission(taskId)}>Apri «{target ?? "missione"}»</button>)}
          {rootId && !editsOnly && <WorldLink world={world} taskId={rootId} />}
        </div>
      </footer>}
    </article>
  );
}

function DraftRow({ node, parentArea, change, created, onOpenMission }: {
  node: DraftNode; parentArea: string | null; change: MissionDraftChange | null; created: (ref: string) => string | null; onOpenMission: (taskId: string) => void;
}) {
  const mark = changeMark(change, node.title);
  const duration = formatMinutes(node.estimatedMinutes);
  const due = formatDueOn(node.dueOn);
  const otherWorld = node.areaId && node.areaId !== parentArea ? draftWorld(node.areaId) : null;
  const taskId = created(node.ref);
  const hasDetails = Boolean(node.description || node.checklist.length || node.after.length || node.children.length || taskId || node.priority || due || otherWorld);
  const head = <>
    <span className="jv-draft__name">{node.title}{mark && <span className="jv-draft__mark" data-mark={mark}>{markLabels[mark]}</span>}</span>
    <span className="jv-draft__meta">
      {node.priority && node.priority !== "MEDIUM" && <span className="jv-draft__priority" data-priority={node.priority}><span className="sr-only">priorità </span>{priorityLabels[node.priority]}</span>}
      {duration && <span><span className="sr-only">durata stimata </span>{duration}</span>}
      {node.checklist.length > 0 && <span title="Voci di checklist"><span aria-hidden="true">☐ </span>{node.checklist.length}<span className="sr-only"> voci di checklist</span></span>}
      {node.children.length > 0 && <span>{node.children.length} sotto</span>}
    </span>
  </>;
  return (
    <li className="jv-draft__node" data-mark={mark ?? undefined} data-task-id={taskId ?? undefined}>
      {hasDetails ? <details>
        <summary>{head}</summary>
        <div className="jv-draft__detail">
          {node.description && <p>{node.description}</p>}
          <dl>
            <div><dt>Priorità</dt><dd>{node.priority ? priorityLabels[node.priority] : "Non indicata"}</dd></div>
            <div><dt>Durata stimata</dt><dd>{duration ?? "Non stimata"}</dd></div>
            {due && <div><dt>Scadenza</dt><dd>{due}</dd></div>}
            {otherWorld && <div><dt>Mondo</dt><dd>{otherWorld.title}{node.areaAssumed ? " (ipotesi)" : ""}</dd></div>}
            {node.after.length > 0 && <div><dt>Dopo</dt><dd>{node.after.map((title) => `«${title}»`).join(", ")}</dd></div>}
          </dl>
          {node.checklist.length > 0 && <Checklist items={node.checklist} label="Checklist" />}
          {node.children.length > 0 && <ol className="jv-draft__tree" aria-label={`Sotto-missioni di ${node.title}`}>
            {node.children.map((child) => <DraftRow key={child.ref} node={child} parentArea={node.areaId ?? parentArea} change={change} created={created} onOpenMission={onOpenMission} />)}
          </ol>}
          {taskId && <button type="button" className="jv-ai__link" onClick={() => onOpenMission(taskId)}>Apri «{node.title}»</button>}
        </div>
      </details> : <div className="jv-draft__row">{head}</div>}
    </li>
  );
}

/** Sprint 09.4 · E1: una modifica con i valori attuali barrati e quelli proposti in evidenza. */
function EditRow({ edit, showTarget }: { edit: DraftEdit; showTarget: boolean }) {
  return <li className="jv-draft__edit-row" data-kind={edit.kind} data-task-id={edit.targetId}>
    {(showTarget || edit.kind !== "task") && <p className="jv-draft__edit-head"><span>{editLabel(edit)}</span>{showTarget && edit.target && <strong> «{edit.target}»</strong>}</p>}
    {edit.changes.length > 0
      ? <dl className="jv-draft__diff">{edit.changes.map((change) => <div key={change.field} data-field={change.field} data-same={change.before === change.after || undefined}>
        <dt>{change.label}</dt>
        <dd>{change.before === change.after
          ? <>{change.after ?? "nessuno"} <em>(invariato)</em></>
          : <><del><span className="sr-only">prima: </span>{change.before ?? "nessuno"}</del><span aria-hidden="true"> → </span><ins><span className="sr-only">dopo: </span>{change.after ?? "nessuno"}</ins></>}</dd>
      </div>)}</dl>
      : <p className="jv-draft__edit-text">{edit.text}</p>}
    {edit.kind === "recurrence" && <p className="jv-draft__edit-text">{edit.text.split(" · ").slice(1).join(" · ")}</p>}
  </li>;
}

function Checklist({ items, label }: { items: string[]; label: string }) {
  return <div className="jv-draft__checklist">
    <p>{label}</p>
    <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
  </div>;
}

function WorldLink({ world, taskId }: { world: DraftWorld | null; taskId: string }) {
  const href = missionWorldHref(world, taskId);
  if (!href || !world) return null;
  return <a className="jv-draft__world-link" href={href} data-task-id={taskId}>Apri in {world.title}</a>;
}

function appliedSummary(proposal: JarvisProposal, count: number) {
  const saved = proposal.result?.created.length ?? count;
  const updated = proposal.result?.updated.length ?? 0;
  const when = proposal.result?.appliedAt ? new Date(proposal.result.appliedAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" }) : null;
  if (saved === 0 && updated > 0) {
    return `Applicata: ${updated} ${updated === 1 ? "missione aggiornata" : "missioni aggiornate"}${when ? ` il ${when}` : ""}.`;
  }
  return `Creata: ${saved} ${saved === 1 ? "missione salvata" : "missioni salvate"}${when ? ` il ${when}` : ""}.`;
}

/** Sprint 09.4 · stati di una bozza di sola modifica: non si «crea» nulla. */
const editStatusLabels: Record<JarvisProposal["status"], string> = {
  draft: "Bozza", awaiting_confirmation: "Bozza", applied: "Applicata", rejected: "Scartata", expired: "Scaduta", failed: "Non applicata",
};

function closedText(proposal: JarvisProposal, editsOnly = false) {
  const nothing = editsOnly ? "non è stato modificato nulla" : "non è stato creato nulla";
  switch (proposal.status) {
    case "rejected": return `Bozza scartata: ${nothing}.`;
    case "expired": return `Bozza scaduta: ${nothing}. Se ti serve ancora, chiedi a JARVIS di riproporla.`;
    case "failed": return `Non è stato ${editsOnly ? "modificato" : "creato"} nulla.`;
    default: return "";
  }
}
