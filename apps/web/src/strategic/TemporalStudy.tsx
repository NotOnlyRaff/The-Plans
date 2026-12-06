
import { useState } from "react";
import type { TimeAnalysis, TimeChange, TimeConstraint, TimeEffect, TimeHypotheses, TimeMetrics, TimeSnapshot } from "../../../../packages/contracts/strategic-time.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategic.js";
import { missionRequest, useMissionData } from "../missions/missionClient";
import { localValue, romeInstant } from "../temporal/dates";

export interface StudyDraft extends TimeHypotheses {
  reuse?: { id: string; version: number };
  fingerprint?: string;
}
export const newStudy = (): StudyDraft => ({
  mode: "macro", grouping: "week", selection: { calendar: true, preferences: true, recurrences: true, seasonId: null },
  changes: [], allocations: [], constraints: [],
});
const effects: Record<TimeEffect, string> = { busy: "Impegno", rest: "Riposo protetto", available: "Disponibilità", unavailable: "Indisponibilità", info: "Informativo" };
const categories = ["Lavoro", "Studio", "Personale", "Allenamento", "Routine", "Sonno", "Riposo", "Spostamenti", "Preparazione", "Famiglia e sociale", "Imprevisti"];
const constraints = { "min-rest": "Riposo minimo (min)", "min-free": "Margine libero minimo (min)", "max-category": "Tempo massimo per categoria (min)", "min-frequency": "Sessioni minime per categoria" } as const;

export function TemporalStudy({ draft, setDraft, snapshot, setSnapshot, from, to, advanced }: {
  draft: StudyDraft; setDraft: (value: StudyDraft) => void; snapshot?: TimeSnapshot;
  setSnapshot: (value?: TimeSnapshot) => void; from: string; to: string; advanced: boolean;
}) {
  const seasons = useMissionData<{ items: StrategicRecord[] }>("/strategic/records?kind=season");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [changeKind, setChangeKind] = useState<TimeChange["kind"]>("add");
  const [constraintKind, setConstraintKind] = useState<TimeConstraint["kind"]>("min-rest");
  const [editor, setEditor] = useState<HTMLFieldSetElement | null>(null);
  const [rules, setRules] = useState<HTMLFieldSetElement | null>(null);
  const [totals, setTotals] = useState<HTMLFieldSetElement | null>(null);
  const activeChanges = draft.changes;
  const validSnapshot = snapshot?.from === from && snapshot.to === to ? snapshot : undefined;
  const editable = validSnapshot?.entries.filter((entry) => !entry.fixed && !entry.completed) ?? [];
  function read(box: HTMLFieldSetElement | null, name: string) {
    return box?.querySelector<HTMLInputElement | HTMLSelectElement>('[name="' + name + '"]')?.value ?? "";
  }
  function changeSources(selection: StudyDraft["selection"]) {
    setSnapshot(undefined);
    setDraft({ ...draft, selection, reuse: undefined, fingerprint: undefined });
  }
  async function load() {
    setLoading(true); setNotice("");
    try {
      const current = await missionRequest<TimeSnapshot>("/strategic/time/snapshot", {
        method: "POST", body: JSON.stringify({ from, to, selection: draft.selection }),
      });
      setSnapshot(current); setPage(0);
      setDraft({ ...draft, reuse: undefined, fingerprint: current.fingerprint });
      setNotice("Fotografia acquisita.");
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
    finally { setLoading(false); }
  }
  function addChange() {
    setNotice("");
    try {
      const value = (name: string) => read(editor, name);
      function requiredInstant(name: string) {
        const time = romeInstant(value(name));
        if (!time) throw Error("Indica inizio e fine.");
        return time;
      }
      let change: TimeChange;
      if (changeKind === "remove") {
        if (!value("target")) throw Error("Seleziona un impegno.");
        change = { kind: "remove", target: value("target") };
      } else if (changeKind === "move") {
        if (!value("target")) throw Error("Seleziona un impegno.");
        change = { kind: "move", target: value("target"), start: requiredInstant("start"), end: requiredInstant("end") };
      } else if (changeKind === "suspend") {
        if (!value("suspendTask") || !value("begin") || !value("finish")) throw Error("Indica la missione e il periodo di sospensione.");
        change = { kind: "suspend", taskId: value("suspendTask"), from: value("begin"), to: value("finish") };
      } else {
        const title = value("label").trim(), category = value("category").trim();
        if (!title || !category) throw Error("Indica nome e categoria.");
        const effect = value("effect") as TimeEffect;
        const taskId = value("frequencyTask") || null;
        if (changeKind === "add") change = { kind: "add", title, category, effect, taskId, start: requiredInstant("start"), end: requiredInstant("end") };
        else {
          const weekdays = Array.from(editor?.querySelectorAll<HTMLInputElement>('[name="weekday"]:checked') ?? []).map((input) => Number(input.value));
          if (!weekdays.length || !value("begin") || !value("finish") || !value("routineStart") || !value("routineEnd")) throw Error("Completa il periodo, gli orari e i giorni.");
          change = { kind: "routine", title, category, effect, taskId, weekdays, from: value("begin"), to: value("finish"),
            start: value("routineStart"), end: value("routineEnd") };
        }
      }
      setDraft({ ...draft, changes: [...activeChanges, change] });
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  }
  function allocation() {
    const category = read(totals, "allocationCategory").trim(), raw = read(totals, "allocationMinutes");
    const start = read(totals, "allocationFrom") || from, end = read(totals, "allocationTo") || to;
    if (!category || !raw || !/^\d+$/u.test(raw) || !start || !end) { setNotice("Indica categoria, minuti interi e periodo."); return; }
    setDraft({ ...draft, allocations: [...draft.allocations, { category, minutes: Number(raw), from: start, to: end }] });
    setNotice("");
  }
  function addConstraint() {
    const raw = read(rules, "threshold"), category = read(rules, "constraintCategory");
    if (!raw || !/^\d+$/u.test(raw) || ((constraintKind === "max-category" || constraintKind === "min-frequency") && !category)) {
      setNotice("Indica la soglia e, quando richiesta, la categoria."); return;
    }
    const constraint = { kind: constraintKind, category, threshold: Number(raw), required: read(rules, "strength") === "required", taskId: null };
    setDraft({ ...draft, constraints: [...draft.constraints, constraint] });
    setNotice("");
  }
  const formatTime = (time: string | null) => time ? localValue(time).replace("T", " ") : "—";
  return <section className="strat-wide strat-time">
    <h4>Temporal Intelligence</h4>
    <div className="strat-filters">
      <label>Analisi<select value={draft.mode} onChange={(event) => {
        const mode = event.target.value as StudyDraft["mode"];
        setDraft({ ...draft, mode, grouping: mode === "micro" ? "day" : mode === "dynamic" ? "month" : "week" });
      }}><option value="macro">Macro</option><option value="micro">Micro</option><option value="dynamic">Dinamica</option></select></label>
      <label>Raggruppa per<select value={draft.grouping} onChange={(event) => setDraft({ ...draft, grouping: event.target.value as StudyDraft["grouping"] })}>
        <option value="day">Giorno</option><option value="week">Settimana</option><option value="month">Mese</option><option value="year">Anno</option>
      </select></label>
    </div>
    <fieldset><legend>Fonti della fotografia</legend>
      {(["calendar", "preferences", "recurrences"] as const).map((key) => <label key={key}><input type="checkbox" checked={draft.selection[key]} onChange={(event) =>
        changeSources({ ...draft.selection, [key]: event.target.checked })} />{{ calendar: "Calendario", preferences: "Disponibilità e routine", recurrences: "Ricorrenze e frequenze" }[key]}</label>)}
      <label>Stagione<select value={draft.selection.seasonId ?? ""} onChange={(event) => changeSources({ ...draft.selection, seasonId: event.target.value || null })}>
        <option value="">Nessuna</option>{seasons.data?.items.filter((item) => item.status !== "archived" || item.id === draft.selection.seasonId).map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
      </select></label>
      <button type="button" disabled={!from || !to || loading} onClick={() => void load()}>{validSnapshot ? "Aggiorna fotografia" : "Importa fotografia"}</button>
    </fieldset>
    {notice && <p role="status">{notice}</p>}
    {validSnapshot && <details open={draft.mode === "micro" || undefined}><summary>Fotografia · {validSnapshot.entries.length} elementi</summary>
      <div className="strat-outcome"><table><thead><tr><th>Elemento</th><th>Inizio / data</th><th>Fine</th><th>Effetto</th></tr></thead><tbody>
        {validSnapshot.entries.slice(page * 20, page * 20 + 20).map((entry) => <tr key={entry.id}>
          <td>{entry.title}{entry.fixed ? " · protetto" : ""}{entry.completed ? " · completato" : ""}</td>
          <td>{entry.start ? formatTime(entry.start) : entry.date ?? "—"}</td><td>{formatTime(entry.end)}</td><td>{effects[entry.effect]}</td>
        </tr>)}
      </tbody></table></div>
      <div className="strat-actions"><button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Precedenti</button>
        <button type="button" disabled={(page + 1) * 20 >= validSnapshot.entries.length} onClick={() => setPage(page + 1)}>Successivi</button></div>
    </details>}
    <datalist id="strategic-time-categories">{categories.map((category) => <option value={category} key={category} />)}</datalist>
    {draft.mode !== "micro" && <fieldset ref={setTotals}><legend>Ipotesi senza orario</legend>
      <label>Categoria<input name="allocationCategory" list="strategic-time-categories" maxLength={60} /></label>
      <label>Minuti nel periodo<input name="allocationMinutes" type="number" min="0" /></label>
      {draft.mode === "dynamic" && <>
        <label>Efficace dal<input name="allocationFrom" type="date" /></label><label>Fino al<input name="allocationTo" type="date" /></label>
      </>}
      <button type="button" disabled={draft.allocations.length >= 100} onClick={allocation}>Aggiungi totale</button>
    </fieldset>}
    {(draft.mode !== "macro" || advanced) && <fieldset ref={setEditor}><legend>Modifiche simulate</legend>
      <label>Azione<select value={changeKind} onChange={(event) => setChangeKind(event.target.value as TimeChange["kind"])}>
        <option value="add">Aggiungi impegno o fascia</option><option value="move">Sposta o ridimensiona</option><option value="remove">Rimuovi dalla simulazione</option>
        <option value="routine">Programma routine o periodo protetto</option>
        <option value="suspend">Sospendi le sessioni flessibili di una missione</option>
      </select></label>
      {(changeKind === "move" || changeKind === "remove") && <label>Elemento<select name="target"><option value="">Seleziona dalla fotografia</option>
        {editable.map((entry) => <option value={entry.id} key={entry.id}>{entry.title} · {formatTime(entry.start)}{!entry.start && entry.date ? " · " + entry.date : ""}</option>)}
      </select></label>}
      {(changeKind === "add" || changeKind === "routine") && <>
        <label>Nome<input name="label" maxLength={160} /></label><label>Categoria<input name="category" list="strategic-time-categories" maxLength={60} /></label>
        <label>Effetto<select name="effect">{Object.entries(effects).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        {!!validSnapshot?.frequencies.length && <label>Frequenza collegata<select name="frequencyTask"><option value="">Nessuna</option>
          {[...new Map(validSnapshot.frequencies.map((item) => [item.taskId, item.title]))].map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>}
      </>}
      {(changeKind === "add" || changeKind === "move") &&
        <><label>Inizio (Roma)<input name="start" type="datetime-local" /></label><label>Fine (Roma)<input name="end" type="datetime-local" /></label></>}
      {changeKind === "suspend" && <label>Missione<select name="suspendTask"><option value="">Seleziona</option>
        {[...new Map(editable.flatMap((entry) => entry.taskId ? [[entry.taskId, entry.title] as const] : []))].map(([id, title]) =>
          <option value={id} key={id}>{title}</option>)}
      </select></label>}
      {(changeKind === "routine" || changeKind === "suspend") && <>
        <label>Efficace dal<input name="begin" type="date" defaultValue={from} /></label><label>Fino al<input name="finish" type="date" defaultValue={to} /></label>
      </>}
      {changeKind === "routine" && <>
        <label>Inizio<input name="routineStart" type="time" /></label><label>Fine<input name="routineEnd" type="time" /></label>
        <div className="strat-actions">{["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"].map((day, i) => <label key={day}><input name="weekday" type="checkbox" value={i + 1} defaultChecked />{day}</label>)}</div>
      </>}
      <button type="button" disabled={activeChanges.length >= 150} onClick={addChange}>Aggiungi modifica</button>
    </fieldset>}
    {advanced && <fieldset ref={setRules}><legend>Vincoli per periodo visualizzato</legend>
      <label>Vincolo<select value={constraintKind} onChange={(event) => setConstraintKind(event.target.value as TimeConstraint["kind"])}>
        {Object.entries(constraints).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Soglia<input type="number" name="threshold" min="0" /></label>
      {constraintKind !== "min-free" && <label>{constraintKind === "min-rest" ? "Categoria facoltativa (es. Sonno)" : "Categoria"}<input name="constraintCategory" list="strategic-time-categories" maxLength={60} /></label>}
      <label>Regola<select name="strength"><option value="required">Obbligatoria</option><option value="preferred">Preferenza</option></select></label>
      <button type="button" disabled={draft.constraints.length >= 30} onClick={addConstraint}>Aggiungi vincolo</button>
    </fieldset>}
    <ul className="strat-list">
      {draft.allocations.map((item, index) => <li key={"a" + index}>{item.category} · {item.minutes} min · {item.from} → {item.to}
        <button type="button" onClick={() => setDraft({ ...draft, allocations: draft.allocations.filter((_, pos) => pos !== index) })}>Rimuovi totale</button></li>)}
      {activeChanges.map((item, index) => <li key={"c" + index}>{item.kind === "remove" || item.kind === "move"
        ? (item.kind === "move" ? "Sposta " : "Rimuovi ") + (snapshot?.entries.find((entry) => entry.id === item.target)?.title ?? item.target)
        : item.kind === "suspend" ? "Sospendi " + (snapshot?.entries.find((entry) => entry.taskId === item.taskId)?.title ?? "missione") + " · " + item.from + " → " + item.to
        : item.title + (item.kind === "routine" ? " · " + item.from + " → " + item.to : "")}
        <button type="button" onClick={() => setDraft({ ...draft, changes: activeChanges.filter((_, pos) => pos !== index) })}>Annulla modifica</button></li>)}
      {draft.constraints.map((item, index) => <li key={"r" + index}>{constraints[item.kind]} · {item.threshold} · {item.category || (item.required ? "obbligatorio" : "preferenza")}
        <button type="button" onClick={() => setDraft({ ...draft, constraints: draft.constraints.filter((_, pos) => pos !== index) })}>Rimuovi vincolo</button></li>)}
    </ul>
  </section>;
}

const metrics: { key: keyof Omit<TimeMetrics, "byArea" | "byCategory">; label: string }[] = [
  { key: "capacity", label: "Durata del periodo" }, { key: "occupied", label: "Occupato" }, { key: "planned", label: "Pianificato con orario" },
  { key: "completedScheduled", label: "Completato · durata da calendario" }, { key: "protected", label: "Protetto o indisponibile" },
  { key: "declared", label: "Disponibilità dichiarata" }, { key: "free", label: "Disponibilità residua" },
  { key: "nonAllocated", label: "Tempo non allocato" }, { key: "overlap", label: "Sovrapposizioni" },
  { key: "protectedOverlap", label: "Impegni su fasce protette" }, { key: "hypotheticalMinutes", label: "Ipotesi senza orario" },
  { key: "aggregateExcess", label: "Eccesso rispetto al margine" }, { key: "unestimated", label: "Impegni senza durata/orario" },
];
const fmt = (minutes: number | null) => minutes === null ? "Sconosciuto" : new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(minutes);
export function TemporalOutcome({ data }: { data: TimeAnalysis }) {
  const [page, setPage] = useState(0);
  const [entryPage, setEntryPage] = useState(0);
  const timed = [...data.entries].sort((a, b) => (a.start ?? a.date ?? "z").localeCompare(b.start ?? b.date ?? "z"));
  return <section aria-label="Risultati temporali" className="strat-time">
    <h4>Tempo · confronto con la fotografia</h4>
    <div className="strat-outcome"><table><thead><tr><th>Misura</th><th>Origine</th><th>Simulato</th><th>Differenza</th></tr></thead><tbody>
      {metrics.map(({ key, label }) => {
        const a = data.original[key], b = data.simulated[key];
        return <tr key={key}><th scope="row">{label}{key !== "unestimated" && " (min)"}</th><td>{fmt(a)}</td><td>{fmt(b)}</td><td>{a === null || b === null ? "—" : fmt(b - a)}</td></tr>;
      })}
    </tbody></table></div>
    {data.snapshot.season && <p>Stagione · {data.snapshot.season.title} · v{data.snapshot.season.version}</p>}
    <details><summary>Andamento per periodo</summary>
      <div className="strat-outcome"><table><thead><tr><th>Periodo</th><th>Occupato orig. → sim.</th><th>Residuo sim.</th><th>Sovrapposizioni sim.</th><th>Eccesso sim.</th></tr></thead><tbody>
        {data.periods.slice(page * 20, page * 20 + 20).map((item) => <tr key={item.from}><td>{item.from} → {item.to}</td>
          <td>{fmt(item.original.occupied)} → {fmt(item.simulated.occupied)}</td><td>{fmt(item.simulated.free)}</td>
          <td>{fmt(item.simulated.overlap + item.simulated.protectedOverlap)}</td><td>{fmt(item.simulated.aggregateExcess)}</td></tr>)}
      </tbody></table></div>
      <div className="strat-actions"><button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Precedenti</button><button type="button" disabled={(page + 1) * 20 >= data.periods.length} onClick={() => setPage(page + 1)}>Successivi</button></div>
    </details>
    <details><summary>Agenda simulata</summary>
      <ul>{timed.slice(entryPage * 20, entryPage * 20 + 20).map((entry) => <li key={entry.id}>
        {entry.start ? localValue(entry.start).replace("T", " ") : entry.date ?? "Senza orario"} · {entry.title} · {effects[entry.effect]}{entry.source === "hypothesis" ? " · ipotesi" : ""}
      </li>)}</ul>
      <div className="strat-actions"><button type="button" disabled={!entryPage} onClick={() => setEntryPage(entryPage - 1)}>Precedenti</button><button type="button" disabled={(entryPage + 1) * 20 >= timed.length} onClick={() => setEntryPage(entryPage + 1)}>Successivi</button></div>
    </details>
    <details><summary>Distribuzione e frequenze</summary>
      <p>Minuti attribuiti per area principale. Le sovrapposizioni sono ripartite fra le aree o categorie presenti nello stesso intervallo.</p>
      <ul>{Object.entries(data.simulated.byArea).map(([key, value]) => <li key={key}>{key} · {fmt(value)} min</li>)}</ul>
      <ul>{Object.entries(data.simulated.byCategory).map(([key, value]) => <li key={key}>{key} · {fmt(value)} min</li>)}</ul>
      <ul>{(data.frequencyChanges ?? []).slice(0, 30).map((frequency) => <li key={frequency.taskId + frequency.windowStart}>{frequency.title} · {frequency.windowStart} · {frequency.completed}/{frequency.required} completate, {frequency.planned} → {frequency.simulatedPlanned} pianificate{frequency.partial ? " · periodo parziale" : ""}</li>)}</ul>
      {data.snapshot.frequencies.length > 30 && <p>Prime 30 frequenze della fotografia.</p>}
    </details>
    <details><summary>Conflitti ({data.conflicts.length}{data.conflictsTruncated ? "+" : ""}) e vincoli da verificare ({data.violations.length})</summary>
      <ul>{data.conflicts.map((item, index) => <li key={index}>{data.entries.find((entry) => entry.id === item.first)?.title} / {data.entries.find((entry) => entry.id === item.second)?.title} · {fmt(item.minutes)} min {item.kind === "protected" ? "in fascia protetta" : "sovrapposti"}</li>)}</ul>
      <ul>{data.violations.slice(0, 100).map((item, index) => <li key={index}>{item.from} → {item.to} · {constraints[item.constraint.kind]} · {item.constraint.required ? "Obbligatorio" : "Preferenza"} · {fmt(item.observed)} / {item.constraint.threshold}</li>)}</ul>
      {data.violations.length > 100 && <p>Prime 100 verifiche.</p>}
    </details>
    {!!data.slotChecks?.length && <details><summary>Disponibilità per le nuove collocazioni ({data.slotChecks.length}{data.slotChecksTruncated ? "+" : ""})</summary>
      <ul>{data.slotChecks.map((item) => <li key={item.id + ":" + item.day}>{item.day} · {data.entries.find((entry) => entry.id === item.id)?.title}
        {" · "}{fmt(item.minutes)} min · {item.status === "availability-unknown" ? "disponibilità sconosciuta" : "fuori dalle fasce dichiarate"}</li>)}</ul>
    </details>}
    {data.displaced.length > 0 && <p>Impegni rimossi dalla simulazione · {data.displaced.map((item) => item.title + " (" + fmt(item.minutes) + " min)").join(", ")}</p>}
    <ul>{data.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
  </section>;
}
