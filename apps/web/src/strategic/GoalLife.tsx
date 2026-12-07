import { useState, type FormEvent } from "react";
import type { GoalRelationKind, HorizonData, HorizonEntity } from "../../../../packages/contracts/strategic.js";
import type { RelationIssue, StrategicEvent } from "../../../../packages/contracts/strategic-life.js";
import { announceMissionChange, missionRequest, useMissionData } from "../missions/missionClient";
import { GoalIndicators } from "./Indicators";
import { dateTime, directedRelations, goalActions, goalStates, message, relationLabels } from "./lifeLabels";

interface RelationRow { from: string; to: string; kind: GoalRelationKind; note: string; updatedAt: string; fromTitle: string; toTitle: string; obsolete: boolean }
const kinds = Object.keys(relationLabels) as GoalRelationKind[];

/** Lifecycle, history, relations and indicators of one goal. The three Horizon views share this one panel. */
export function GoalLife({ item, goals, select, archived }: { item: HorizonEntity; goals: HorizonEntity[]; select: (entity: HorizonEntity) => void; archived: boolean }) {
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [direction, setDirection] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const isArchived = item.status === "ARCHIVED";
  async function change(path: string, method: "POST" | "PATCH", fields: object) {
    setError("");
    try {
      await missionRequest(path, { method, body: JSON.stringify({ ...fields, revision: item.revision, reason, direction }) });
      setReason(""); setDirection(false);
      announceMissionChange();
    } catch (failure) { setError(message(failure)); }
  }
  const fields = (status: string) => ({ title: item.title, targetDate: item.targetDate, horizon: item.horizon, status, areaIds: item.areaIds });
  return <>
    {error && <p role="alert">{error}</p>}
    <fieldset className="strat-lifecycle"><legend>Percorso dell’obiettivo</legend>
      <label>Motivo (facoltativo)<input value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} /></label>
      <label className="strat-check"><input type="checkbox" checked={direction} onChange={(event) => setDirection(event.target.checked)} /> È un cambio di direzione, non un fallimento</label>
      <div className="strat-actions">
        {!isArchived && item.status !== "PAUSED" && item.status !== "COMPLETED" && <button type="button" onClick={() => void change(`/strategic/goals/${item.id}`, "PATCH", fields("PAUSED"))}>Sospendi</button>}
        {!isArchived && (item.status === "PAUSED" || item.status === "COMPLETED") && <button type="button" onClick={() => void change(`/strategic/goals/${item.id}`, "PATCH", fields("ACTIVE"))}>Riattiva</button>}
        {!isArchived && item.status !== "COMPLETED" && <button type="button" onClick={() => void change(`/strategic/goals/${item.id}`, "PATCH", fields("COMPLETED"))}>Segna come raggiunto</button>}
        {isArchived
          ? <button type="button" onClick={() => void change(`/strategic/goals/${item.id}/restore`, "POST", {})}>Ripristina</button>
          : <button type="button" onClick={() => void change(`/strategic/goals/${item.id}/archive`, "POST", {})}>Archivia</button>}
        <button type="button" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>Storico</button>
      </div>
    </fieldset>
    {showHistory && <GoalHistory goalId={item.id} />}
    <GoalVision goalId={item.id} />
    {!isArchived && <Relations item={item} goals={goals} select={select} />}
    {archived && isArchived && <p>Un obiettivo archiviato conserva relazioni, indicatori e storico. Ripristinalo per modificarli.</p>}
    <GoalIndicators key={item.id} goalId={item.id} readOnly={isArchived} />
  </>;
}

/** Vision items (values, directions, aspirations…) that orient this goal: they live in the Vision records and are only referenced here. */
function GoalVision({ goalId }: { goalId: string }) {
  const vision = useMissionData<{ items: { id: string; title: string; status: string; data: { category: string } }[] }>(`/strategic/goals/${goalId}/vision`);
  if (!vision.data?.items.length) return null;
  return <section aria-label="Visione collegata"><h4>Orientato da</h4>
    <ul className="strat-list">{vision.data.items.map((row) => <li key={row.id}>{row.title} <small>· {visionCategoryLabels[row.data.category] ?? row.data.category}{row.status === "paused" ? " · sospesa" : ""}</small></li>)}</ul>
  </section>;
}
const visionCategoryLabels: Record<string, string> = { vision: "Visione", value: "Valore", principle: "Principio", aspiration: "Aspirazione", direction: "Direzione", priority: "Priorità", constraint: "Vincolo" };

function GoalHistory({ goalId }: { goalId: string }) {
  const history = useMissionData<StrategicEvent[]>(`/strategic/goals/${goalId}/history`);
  return <section aria-label="Storico dell’obiettivo">
    {history.error && <p role="alert">{history.error}</p>}
    {history.data && !history.data.length && <p>Nessuna variazione registrata.</p>}
    <ol className="strat-history">{history.data?.map((event) => {
      const detail = event.detail as { reason?: string; before?: { title?: string; status?: string; targetDate?: string | null; horizon?: string | null }; after?: { title?: string; status?: string; targetDate?: string | null; horizon?: string | null }; kind?: string; note?: string; to?: string };
      const rel = event.subjectKind === "relation";
      return <li key={event.id}><time dateTime={event.createdAt}>{dateTime(event.createdAt)}</time>{" "}
        <strong>{rel ? `Relazione ${relationLabels[detail.kind as GoalRelationKind] ?? ""} · ${event.action === "created" ? "creata" : event.action === "removed" ? "rimossa" : "modificata"}` : goalActions[event.action] ?? event.action}</strong>
        {!rel && detail.before && detail.after && (detail.before.status !== detail.after.status || detail.before.targetDate !== detail.after.targetDate || (detail.before.horizon ?? null) !== (detail.after.horizon ?? null) || detail.before.title !== detail.after.title) &&
          <span> · {detail.before.status !== detail.after.status ? `${goalStates[detail.before.status ?? ""] ?? detail.before.status} → ${goalStates[detail.after.status ?? ""] ?? detail.after.status}` : ""}
            {detail.before.targetDate !== detail.after.targetDate ? ` data ${detail.before.targetDate ?? "senza data"} → ${detail.after.targetDate ?? "senza data"}` : ""}
            {(detail.before.horizon ?? null) !== (detail.after.horizon ?? null) ? ` periodo ${detail.before.horizon ?? "nessuno"} → ${detail.after.horizon ?? "nessuno"}` : ""}
            {detail.before.title !== detail.after.title ? ` titolo «${detail.before.title}» → «${detail.after.title}»` : ""}</span>}
        {rel && detail.note ? <span> · {detail.note}</span> : null}
        {detail.reason ? <small>Motivo: {detail.reason}</small> : null}
      </li>;
    })}</ol>
  </section>;
}

function Relations({ item, goals, select }: { item: HorizonEntity; goals: HorizonEntity[]; select: (entity: HorizonEntity) => void }) {
  const list = useMissionData<{ items: RelationRow[]; hasMore: boolean }>(`/strategic/relations?goalId=${item.id}`);
  const check = useMissionData<{ issues: RelationIssue[] }>(`/strategic/relations/check`);
  const [editing, setEditing] = useState<RelationRow>();
  const [removing, setRemoving] = useState<string>();
  const [error, setError] = useState("");
  const keyOf = (row: Pick<RelationRow, "from" | "to" | "kind">) => `${row.from}:${row.to}:${row.kind}`;
  const issues = check.data?.issues.filter((issue) => issue.from === item.id || issue.to === item.id) ?? [];
  async function run(action: () => Promise<unknown>) {
    setError("");
    try { await action(); setEditing(undefined); setRemoving(undefined); announceMissionChange(); }
    catch (failure) { setError(message(failure)); }
  }
  function submitNew(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget, data = new FormData(form);
    void run(async () => {
      await missionRequest("/strategic/relations", { method: "POST", body: JSON.stringify({ from: item.id, to: data.get("to"), kind: data.get("kind"), note: data.get("note") }) });
      form.reset();
    });
  }
  function submitEdit(event: FormEvent<HTMLFormElement>, row: RelationRow) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(() => missionRequest("/strategic/relations", { method: "PATCH", body: JSON.stringify({ from: row.from, to: row.to, kind: row.kind,
      expectedUpdatedAt: row.updatedAt, newKind: data.get("kind"), note: data.get("note"), reverse: data.get("reverse") === "on" }) }));
  }
  return <section aria-label="Relazioni strategiche" className="strat-relations">
    <h4>Relazioni</h4>
    {(error || list.error) && <p role="alert">{error || list.error}</p>}
    {!!issues.length && <ul className="strat-issues" aria-label="Controlli di coerenza">{issues.map((issue) => <li key={issue.code + issue.from + issue.to + issue.kind}>⚠ {issue.message}</li>)}</ul>}
    <ul className="strat-list">{list.data?.items.map((row) => {
      const otherId = row.from === item.id ? row.to : row.from;
      const other = goals.find((entry) => entry.id === otherId);
      const otherTitle = row.from === item.id ? row.toTitle : row.fromTitle;
      const direction = directedRelations.has(row.kind) ? (row.from === item.id ? "verso" : "da") : "con";
      return <li key={keyOf(row)}>
        <span>{relationLabels[row.kind]} {direction} {other ? <button type="button" onClick={() => select(other)}>{otherTitle}</button> : <strong>{otherTitle}</strong>}{row.obsolete ? " · riferimento obsoleto (obiettivo archiviato)" : ""}</span>
        {row.note && <small className="strat-text">{row.note}</small>}
        {editing && keyOf(editing) === keyOf(row)
          ? <form className="strat-form" onSubmit={(event) => submitEdit(event, row)}>
            <label>Tipo<select name="kind" defaultValue={row.kind}>{kinds.map((kind) => <option key={kind} value={kind}>{relationLabels[kind]}</option>)}</select></label>
            <label className="strat-wide">Nota<textarea name="note" defaultValue={row.note} maxLength={1000} /></label>
            <label className="strat-check"><input type="checkbox" name="reverse" /> Inverti la direzione</label>
            <div className="strat-actions"><button>Salva relazione</button><button type="button" onClick={() => setEditing(undefined)}>Annulla</button></div>
          </form>
          : <div className="strat-actions">
            <button type="button" onClick={() => setEditing(row)}>Modifica</button>
            {removing === keyOf(row)
              ? <><button type="button" onClick={() => void run(() => missionRequest(`/strategic/relations?from=${row.from}&to=${row.to}&kind=${row.kind}&expectedUpdatedAt=${encodeURIComponent(row.updatedAt)}`, { method: "DELETE" }))}>Conferma la rimozione</button>
                <button type="button" onClick={() => setRemoving(undefined)}>Annulla</button></>
              : <button type="button" onClick={() => setRemoving(keyOf(row))}>Rimuovi</button>}
          </div>}
      </li>;
    })}</ul>
    {list.data && !list.data.items.length && <p>Nessuna relazione. Gli obiettivi possono restare indipendenti.</p>}
    <details><summary>Collega un obiettivo</summary>
      <form className="strat-form" onSubmit={submitNew}>
        <label>Relazione<select name="kind">{kinds.map((kind) => <option key={kind} value={kind}>{relationLabels[kind]}</option>)}</select></label>
        <label>Obiettivo collegato<select name="to" required><option value="">Seleziona</option>{goals.filter((goal) => goal.id !== item.id && goal.status !== "ARCHIVED").map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}</select></label>
        <label className="strat-wide">Nota (facoltativa)<textarea name="note" maxLength={1000} placeholder="Perché sono collegati, quale risorsa condividono, quale effetto ci si aspetta" /></label>
        <p className="strat-wide"><small>Le relazioni descrivono come gli obiettivi si influenzano. Non modificano date, missioni o calendario.</small></p>
        <button>Salva relazione</button>
      </form>
    </details>
  </section>;
}
export type { HorizonData };
