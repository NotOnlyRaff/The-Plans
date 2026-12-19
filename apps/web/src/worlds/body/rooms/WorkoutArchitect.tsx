import { useMemo, useState } from "react";
import type { BodyExerciseSummary, BodyPlanBlock, BodyPlanDay, BodyPlanExercise, BodyPlanPhase, BodyPlanSession, BodyPlanWeek, BodyPrescription, BodyProgram, BodyProgramInput, BodyProgramStructure, BodyProgramSummary, BodySessionSummary, BodyVersionDiff } from "@the-plan/contracts/world-body";
import { RequestError, useMissionData, versionConflict } from "../../../missions/missionClient";
import { worldHref } from "../../registry";
import { bodySend, formatDate, useBody } from "../api";
import { ExercisePicker } from "../exercises/ExercisePicker";
import { MissionLink } from "../missions";
import { History } from "./History";

type Navigate = (path: string, params?: Record<string, string | undefined>) => void;

const kindText = { single: "Allenamento singolo", weekly: "Settimana tipo", progressive: "Programma progressivo" } as const;
const statusText = { draft: "Bozza", active: "Attivo", completed: "Concluso", archived: "Archiviato" } as const;
const blockKinds: BodyPlanBlock["kind"][] = ["warmup", "main", "accessory", "conditioning", "cooldown", "superset", "circuit"];
const blockText: Record<BodyPlanBlock["kind"], string> = { warmup: "Riscaldamento", main: "Principale", accessory: "Complementare", conditioning: "Condizionamento", cooldown: "Defaticamento", superset: "Superserie", circuit: "Circuito" };
const weekdays = ["", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

let counter = 0;
const nextKey = (prefix: string) => `${prefix}${Date.now().toString(36).slice(-4)}${(counter += 1)}`;
const session = (title = "Sessione"): BodyPlanSession => ({ key: nextKey("s"), title, blocks: [{ label: "", kind: "main", exercises: [] }] });
const day = (label: string, weekday: number | null = null): BodyPlanDay => ({ key: nextKey("d"), label, weekday, sessions: [session()] });

export function templateStructure(kind: BodyProgramInput["kind"]): BodyProgramStructure {
  if (kind === "single") return { phases: [{ key: "p1", label: "Allenamento", weeks: [{ key: "w1", label: "Unica", days: [{ ...day("Giorno"), key: "d1" }] }] }] };
  const week = (n: number): BodyPlanWeek => ({ key: `w${n}`, label: `Settimana ${n}`, days: [{ ...day("Lunedì", 1), key: "d1" }, { ...day("Giovedì", 4), key: "d4" }] });
  if (kind === "weekly") return { phases: [{ key: "p1", label: "Settimana tipo", weeks: [week(1)] }] };
  return { phases: [{ key: "p1", label: "Fase 1", weeks: [week(1), week(2), week(3), week(4)] }] };
}

const paths = (s: BodyProgramStructure) => s.phases.flatMap((p) => p.weeks.flatMap((w) => w.days.flatMap((d) => d.sessions.map((x) => ({ path: `${p.key}/${w.key}/${d.key}/${x.key}`, label: `${p.label} · ${w.label} · ${d.label} · ${x.title}` })))));

function move<T>(list: T[], index: number, delta: number) {
  const next = [...list]; const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

/** Sprint 07 / 07.15 · Schede: programs and history side by side, one engine for single workouts, weekly templates and progressive programs. */
export function WorkoutArchitect({ id, query, navigate }: { id: string | null; query: URLSearchParams; navigate: Navigate }) {
  if (id === "nuovo") return <ProgramEditor program={null} navigate={navigate} />;
  if (id) return <ProgramView id={id} navigate={navigate} />;
  const history = query.get("vista") === "storico";
  return (
    <div className="schede">
      <header className="body-head">
        <h1 id="page-title" tabIndex={-1}>Schede</h1>
        <div className="actions">
          <a className="bd-link" href={worldHref("body", "schede/importa")}>Importa da Notion</a>
          <a className="button primary" href={worldHref("body", "schede/nuovo")}>+ Nuova scheda</a>
        </div>
      </header>
      <nav className="tabs" aria-label="Viste di Schede">
        <a href={worldHref("body", "schede")} aria-current={history ? undefined : "page"}>Le mie Schede</a>
        <a href={worldHref("body", "schede", { vista: "storico" })} aria-current={history ? "page" : undefined}>Storico & Sessioni</a>
      </nav>
      {history ? <History query={query} navigate={navigate} /> : <ProgramList />}
    </div>
  );
}

function ProgramList() {
  const [archived, setArchived] = useState(false);
  const list = useBody<{ items: BodyProgramSummary[] }>(`/programs?archived=${archived}`);
  const sessions = useBody<{ items: BodySessionSummary[] }>("/sessions");
  const coming = (sessions.data?.items ?? []).filter((s) => ["planned", "in_progress", "paused"].includes(s.status)).sort((a, b) => Number(a.status === "planned") - Number(b.status === "planned") || (a.plannedFor ?? "9").localeCompare(b.plannedFor ?? "9"));
  return (
    <>
      {coming.length > 0 && (
        <section aria-labelledby="in-programma">
          <h2 id="in-programma">In programma<b>{coming.length}</b></h2>
          <ul className="rows">
            {coming.map((s) => (
              <li key={s.id}>
                <a href={worldHref("body", `allenamento/${s.id}`)}><strong>{s.title}</strong><span>{s.status === "planned" ? s.plannedFor ? formatDate(s.plannedFor) : "senza data" : "in corso"}</span></a>
                <MissionLink quiet title={`Completare ${s.title}`}>+ Crea Missione allenamento</MissionLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="le-schede">
        <div className="section-head"><h2 id="le-schede">Le mie Schede</h2><label className="check"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Mostra archiviate</label></div>
        {list.error && <p className="body-error" role="alert">{list.error}</p>}
        {list.data?.items.length === 0 && <p className="empty">Nessuna scheda. Crea un allenamento singolo, una settimana tipo o un programma progressivo.</p>}
        <ul className="rows">
          {list.data?.items.map((p) => (
            <li key={p.id}>
              <a href={worldHref("body", `schede/${p.id}`)}><strong>{p.title}</strong><span>{kindText[p.kind]} · {statusText[p.status].toLowerCase()} · {p.sessions === 1 ? "1 sessione registrata" : `${p.sessions} sessioni registrate`}</span></a>
              {p.status !== "archived" && <MissionLink quiet title={`Completare Scheda ${p.title}`}>+ Crea Missione allenamento</MissionLink>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function ProgramView({ id, navigate }: { id: string; navigate: Navigate }) {
  const [version, setVersion] = useState<number | null>(null);
  const program = useBody<BodyProgram>(`/programs/${id}${version ? `?version=${version}` : ""}`);
  const [editing, setEditing] = useState(false);
  const [compare, setCompare] = useState<[number, number] | null>(null);
  const diff = useBody<BodyVersionDiff>(compare ? `/programs/${id}/compare?from=${compare[0]}&to=${compare[1]}` : null);
  const [plan, setPlan] = useState({ path: "", date: new Date().toISOString().slice(0, 10), time: "", minutes: 60, calendar: true });
  const [message, setMessage] = useState<string | null>(null);
  const [planned, setPlanned] = useState<string | null>(null);
  const exercises = useBody<{ items: BodyExerciseSummary[] }>("/exercises?archived=true");
  const names = useMemo(() => new Map((exercises.data?.items ?? []).map((e) => [e.id, e.nameIt])), [exercises.data]);
  if (program.error) return <p className="body-error" role="alert">{program.error}</p>;
  const p = program.data;
  if (!p) return <p className="body-loading" aria-busy="true">Carico la scheda…</p>;
  if (editing) return <ProgramEditor program={p} navigate={navigate} onDone={() => setEditing(false)} />;
  const sessions = paths(p.structure);
  const viewingOld = version !== null && version !== p.currentVersion;
  const schedule = async (startNow: boolean) => {
    setMessage(null); setPlanned(null);
    const path = plan.path || sessions[0]!.path;
    try {
      const startsAt = plan.time ? new Date(`${plan.date}T${plan.time}`).toISOString() : undefined;
      const endsAt = startsAt ? new Date(Date.parse(startsAt) + plan.minutes * 60000).toISOString() : undefined;
      const created = await bodySend<{ id: string }>(`/programs/${id}/schedule`, "POST", { path, version: version ?? p.currentVersion, date: startsAt ? undefined : plan.date, startsAt, endsAt, calendar: !startNow && plan.calendar });
      if (startNow) { await bodySend(`/sessions/${created.id}/transition`, "POST", { action: "start" }); navigate(`allenamento/${created.id}`); }
      else {
        setPlanned(`Completare ${p.title}: ${p.structure.phases.flatMap((ph) => ph.weeks.flatMap((w) => w.days.flatMap((d) => d.sessions.filter((x) => path === `${ph.key}/${w.key}/${d.key}/${x.key}`).map((x) => x.title))))[0] ?? "sessione"}`);
        setMessage(plan.calendar ? "Sessione pianificata e aggiunta al calendario (Temporal Command)." : "Sessione pianificata.");
      }
    } catch (e) { setMessage(e instanceof RequestError ? e.message : "Pianificazione non riuscita."); }
  };
  return (
    <div className="architect">
      <header className="body-head">
        <div>
          <a className="back" href={worldHref("body", "schede")}>← Schede</a>
          <h1 id="page-title" tabIndex={-1}>{p.title}</h1>
          <p className="body-note">{kindText[p.kind]} · {statusText[p.status].toLowerCase()}</p>
        </div>
        <div className="actions">
          <MissionLink primary title={`Completare Scheda ${p.title}`}>+ Crea Missione allenamento</MissionLink>
          {!viewingOld && p.status !== "archived" && <button onClick={() => setEditing(true)}>Modifica</button>}
          <button onClick={() => void bodySend<{ id: string }>(`/programs/${id}/duplicate`, "POST").then((r) => navigate(`schede/${r.id}`))}>Duplica</button>
          {p.status === "draft" && <button onClick={() => void bodySend(`/programs/${id}/status`, "POST", { status: "active", version: p.version })}>Attiva</button>}
          <button onClick={() => void bodySend(`/programs/${id}/status`, "POST", { status: p.status === "archived" ? "draft" : "archived", version: p.version })}>{p.status === "archived" ? "Ripristina" : "Archivia"}</button>
        </div>
      </header>
      {p.notes && <p className="lead">{p.notes}</p>}
      {p.taskId && <p className="linked-program" role="note"><span>Missione collegata</span><a href={worldHref("body", "missioni", { task: p.taskId })}>Apri la missione · progresso per seduta</a></p>}
      {p.goalId && <p className="body-note">Collegata a un obiettivo dell’area Allenamento Fisico · <a href="#/settori/allenamento-fisico">apri l’area</a></p>}
      <section className="panel" aria-label="Pianifica o avvia">
        <h2>Pianifica o avvia</h2>
        <div className="row">
          <label>Sessione<select value={plan.path} onChange={(e) => setPlan({ ...plan, path: e.target.value })}>{sessions.map((s) => <option key={s.path} value={s.path}>{s.label}</option>)}</select></label>
          <label>Giorno<input type="date" value={plan.date} onChange={(e) => setPlan({ ...plan, date: e.target.value })} /></label>
          <label>Ora (facoltativa)<input type="time" value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value })} /></label>
          {plan.time && <label>Durata (min)<input type="number" min={10} max={300} value={plan.minutes} onChange={(e) => setPlan({ ...plan, minutes: Number(e.target.value) })} /></label>}
        </div>
        <label className="check"><input type="checkbox" checked={plan.calendar} onChange={(e) => setPlan({ ...plan, calendar: e.target.checked })} /> Aggiungi al calendario di Temporal Command</label>
        <div className="actions">
          <button className="primary" onClick={() => void schedule(true)}>Avvia ora</button>
          <button onClick={() => void schedule(false)}>Pianifica</button>
        </div>
        {message && <p className="body-note" role="status">{message} {planned && <MissionLink quiet title={planned}>+ Crea Missione allenamento</MissionLink>}</p>}
      </section>
      <StructureView structure={p.structure} names={names} />
      <section className="versions" aria-label="Versioni">
        <label>Versione <select value={version ?? p.currentVersion} onChange={(e) => setVersion(Number(e.target.value))}>
          {p.versions.map((v) => <option key={v.number} value={v.number}>v{v.number} · {formatDate(v.createdAt)}{v.note ? ` · ${v.note}` : ""}{v.number === p.currentVersion ? " (corrente)" : ""}</option>)}
        </select></label>
        {p.versions.length > 1 && <button onClick={() => setCompare([Math.max(1, p.currentVersion - 1), p.currentVersion])}>Confronta con la precedente</button>}
        {viewingOld && <p className="callout">Stai guardando la versione {version}: le sessioni già pianificate da questa versione restano invariate.</p>}
      </section>
      {compare && diff.data && (
        <section className="diff" aria-label="Differenze tra versioni">
          <h2>v{diff.data.from} → v{diff.data.to}</h2>
          {diff.data.changes.length === 0 ? <p>Nessuna differenza nella struttura.</p> : <ul>{diff.data.changes.map((c) => <li key={c.path + c.kind} className={`diff__${c.kind}`}><code>{c.path}</code> {c.kind === "added" ? `+ ${c.after}` : c.kind === "removed" ? `− ${c.before}` : `${c.before} → ${c.after}`}</li>)}</ul>}
          <button onClick={() => setCompare(null)}>Chiudi</button>
        </section>
      )}
    </div>
  );
}

function prescriptionText(p: BodyPrescription) {
  const parts: string[] = [];
  const reps = p.repsMin != null && p.repsMax != null && p.repsMin !== p.repsMax ? `${p.repsMin}–${p.repsMax}` : p.repsMax ?? p.repsMin ?? null;
  if (p.sets) parts.push(reps !== null ? `${p.sets}×${reps}` : `${p.sets} serie`);
  if (p.durationSeconds) parts.push(`${p.durationSeconds}s`);
  if (p.loadKg != null) parts.push(`${p.loadKg} kg`);
  if (p.loadNote) parts.push(p.loadNote);
  if (p.rpe != null) parts.push(`RPE ${p.rpe}`);
  if (p.rir != null) parts.push(`RIR ${p.rir}`);
  if (p.tempo) parts.push(`tempo ${p.tempo}`);
  if (p.restSeconds != null) parts.push(`rec. ${p.restSeconds}s`);
  if (p.side && p.side !== "both") parts.push({ left: "solo sx", right: "solo dx", alternating: "alternato" }[p.side]);
  return parts.join(" · ") || "parametri liberi";
}

function StructureView({ structure, names }: { structure: BodyProgramStructure; names: Map<string, string> }) {
  return (
    <div className="plan-tree">
      {structure.phases.map((ph) => (
        <section key={ph.key} className="plan-phase"><h2>{ph.label}</h2>
          {ph.weeks.map((w) => (
            <div key={w.key} className="plan-week"><h3>{w.label}</h3>
              <div className="plan-days">
                {w.days.map((d) => (
                  <div key={d.key} className="plan-day"><h4>{d.label}{d.weekday && !d.label.toLocaleLowerCase("it").startsWith(weekdays[d.weekday]!.toLocaleLowerCase("it")) ? ` · ${weekdays[d.weekday]}` : ""}</h4>
                    {d.sessions.map((s) => (
                      <div key={s.key} className="plan-session"><strong>{s.title}</strong>
                        {s.blocks.map((b, bi) => (
                          <div key={bi} className="plan-block"><small>{b.label || blockText[b.kind]}</small>
                            <ol>{b.exercises.map((e, ei) => <li key={ei}><a href={worldHref("body", `esercizi/${e.exerciseId}`)}>{names.get(e.exerciseId) ?? e.exerciseId}</a> <span>{prescriptionText(e.prescription)}</span></li>)}</ol>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function ProgramEditor({ program, navigate, onDone }: { program: BodyProgram | null; navigate: Navigate; onDone?: () => void }) {
  const [title, setTitle] = useState(program?.title ?? "");
  const [kind, setKind] = useState<BodyProgramInput["kind"]>(program?.kind ?? "weekly");
  const [notes, setNotes] = useState(program?.notes ?? "");
  const [goalId, setGoalId] = useState(program?.goalId ?? "");
  const area = useMissionData<{ goals: { id: string; title: string; status?: string }[] }>("/worlds/allenamento-fisico");
  const [structure, setStructure] = useState<BodyProgramStructure>(program?.structure ?? templateStructure("weekly"));
  const [versionNote, setVersionNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ path: number[]; replace: number | null } | null>(null);
  const exercises = useBody<{ items: BodyExerciseSummary[] }>("/exercises");
  const names = useMemo(() => new Map((exercises.data?.items ?? []).map((e) => [e.id, e.nameIt])), [exercises.data]);

  const update = (fn: (s: BodyProgramStructure) => void) => setStructure((prev) => { const next = structuredClone(prev); fn(next); return next; });
  const blockAt = (s: BodyProgramStructure, [pi, wi, di, si, bi]: number[]) => s.phases[pi!]!.weeks[wi!]!.days[di!]!.sessions[si!]!.blocks[bi!]!;

  const save = async () => {
    setError(null);
    const body: BodyProgramInput = { title, kind, notes, goalId: goalId || null, taskId: program?.taskId ?? null, structure, versionNote, ...(program ? { version: program.version } : {}) };
    try {
      if (program) { await bodySend(`/programs/${program.id}`, "PUT", body); onDone?.(); }
      else { const r = await bodySend<{ id: string }>("/programs", "POST", body); navigate(`schede/${r.id}`); }
    } catch (e) {
      setError(versionConflict(e) ? "La scheda è stata modificata altrove: la tua bozza resta qui. Ricarica la pagina in un’altra scheda per confrontare." : e instanceof RequestError ? e.message : "Salvataggio non riuscito.");
    }
  };

  return (
    <div className="architect architect--edit">
      <header className="body-head">
        <div>
          {!program && <a className="back" href={worldHref("body", "schede")}>← Schede</a>}
          <h1 id="page-title" tabIndex={-1}>{program ? `Modifica «${program.title}»` : "Nuova scheda"}</h1>
        </div>
        <div className="actions">
          {onDone && <button onClick={onDone}>Annulla</button>}
          <button className="primary" onClick={() => void save()} disabled={!title.trim()}>Salva{program ? " come nuova versione" : ""}</button>
        </div>
      </header>
      <div className="body-form">
        <div className="row">
          <label>Titolo<input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Tipo<select value={kind} onChange={(e) => { const k = e.target.value as BodyProgramInput["kind"]; setKind(k); if (!program) setStructure(templateStructure(k)); }}>
            {Object.entries(kindText).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        </div>
        <label>Note<textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></label>
        <label>Obiettivo collegato (facoltativo)<select value={goalId} onChange={(e) => setGoalId(e.target.value)}>
          <option value="">Nessuno</option>
          {(area.data?.goals ?? []).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select></label>
        {program && <label>Nota di versione<input value={versionNote} maxLength={300} onChange={(e) => setVersionNote(e.target.value)} placeholder="Cosa cambia in questa versione" /></label>}
      </div>
      {error && <p className="body-error" role="alert">{error}</p>}
      {structure.phases.map((ph, pi) => (
        <section key={ph.key} className="edit-phase">
          <div className="edit-row">
            <input aria-label="Nome della fase" value={ph.label} onChange={(e) => update((s) => { s.phases[pi]!.label = e.target.value; })} />
            <Mover onUp={() => update((s) => { s.phases = move(s.phases, pi, -1); })} onDown={() => update((s) => { s.phases = move(s.phases, pi, 1); })} onRemove={structure.phases.length > 1 ? () => update((s) => { s.phases.splice(pi, 1); }) : undefined} label="fase" />
          </div>
          {ph.weeks.map((w, wi) => (
            <div key={w.key} className="edit-week">
              <div className="edit-row">
                <input aria-label="Nome della settimana" value={w.label} onChange={(e) => update((s) => { s.phases[pi]!.weeks[wi]!.label = e.target.value; })} />
                <button onClick={() => update((s) => { const copy = structuredClone(w); copy.key = nextKey("w"); copy.label = `${w.label} (copia)`; s.phases[pi]!.weeks.splice(wi + 1, 0, copy); })}>Duplica settimana</button>
                <Mover onUp={() => update((s) => { s.phases[pi]!.weeks = move(s.phases[pi]!.weeks, wi, -1); })} onDown={() => update((s) => { s.phases[pi]!.weeks = move(s.phases[pi]!.weeks, wi, 1); })} onRemove={ph.weeks.length > 1 ? () => update((s) => { s.phases[pi]!.weeks.splice(wi, 1); }) : undefined} label="settimana" />
              </div>
              <div className="edit-days">
                {w.days.map((d, di) => (
                  <div key={d.key} className="edit-day">
                    <div className="edit-row">
                      <input aria-label="Nome del giorno" value={d.label} onChange={(e) => update((s) => { s.phases[pi]!.weeks[wi]!.days[di]!.label = e.target.value; })} />
                      <select aria-label="Giorno della settimana" value={d.weekday ?? ""} onChange={(e) => update((s) => { s.phases[pi]!.weeks[wi]!.days[di]!.weekday = e.target.value ? Number(e.target.value) : null; })}>
                        <option value="">—</option>{weekdays.slice(1).map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
                      </select>
                      <Mover onUp={() => update((s) => { const x = s.phases[pi]!.weeks[wi]!; x.days = move(x.days, di, -1); })} onDown={() => update((s) => { const x = s.phases[pi]!.weeks[wi]!; x.days = move(x.days, di, 1); })} onRemove={w.days.length > 1 ? () => update((s) => { s.phases[pi]!.weeks[wi]!.days.splice(di, 1); }) : undefined} label="giorno" />
                    </div>
                    {d.sessions.map((se, si) => (
                      <div key={se.key} className="edit-session">
                        <input aria-label="Titolo della sessione" value={se.title} onChange={(e) => update((s) => { s.phases[pi]!.weeks[wi]!.days[di]!.sessions[si]!.title = e.target.value; })} />
                        {se.blocks.map((b, bi) => (
                          <div key={bi} className="edit-block">
                            <div className="edit-row">
                              <select aria-label="Tipo di blocco" value={b.kind} onChange={(e) => update((s) => { blockAt(s, [pi, wi, di, si, bi]).kind = e.target.value as BodyPlanBlock["kind"]; })}>{blockKinds.map((k) => <option key={k} value={k}>{blockText[k]}</option>)}</select>
                              <input aria-label="Etichetta del blocco" placeholder="Etichetta (facoltativa)" value={b.label} onChange={(e) => update((s) => { blockAt(s, [pi, wi, di, si, bi]).label = e.target.value; })} />
                              <Mover onUp={() => update((s) => { const x = s.phases[pi]!.weeks[wi]!.days[di]!.sessions[si]!; x.blocks = move(x.blocks, bi, -1); })} onDown={() => update((s) => { const x = s.phases[pi]!.weeks[wi]!.days[di]!.sessions[si]!; x.blocks = move(x.blocks, bi, 1); })} onRemove={se.blocks.length > 1 ? () => update((s) => { s.phases[pi]!.weeks[wi]!.days[di]!.sessions[si]!.blocks.splice(bi, 1); }) : undefined} label="blocco" />
                            </div>
                            {b.exercises.map((ex, ei) => (
                              <ExerciseRow key={ei} item={ex} name={names.get(ex.exerciseId) ?? ex.exerciseId}
                                onChange={(p) => update((s) => { blockAt(s, [pi, wi, di, si, bi]).exercises[ei]!.prescription = p; })}
                                onSubstitute={() => setPicker({ path: [pi, wi, di, si, bi], replace: ei })}
                                onUp={() => update((s) => { const x = blockAt(s, [pi, wi, di, si, bi]); x.exercises = move(x.exercises, ei, -1); })}
                                onDown={() => update((s) => { const x = blockAt(s, [pi, wi, di, si, bi]); x.exercises = move(x.exercises, ei, 1); })}
                                onRemove={() => update((s) => { blockAt(s, [pi, wi, di, si, bi]).exercises.splice(ei, 1); })} />
                            ))}
                            <button className="add" onClick={() => setPicker({ path: [pi, wi, di, si, bi], replace: null })}>+ Esercizio</button>
                          </div>
                        ))}
                        <button className="add" onClick={() => update((s) => { s.phases[pi]!.weeks[wi]!.days[di]!.sessions[si]!.blocks.push({ label: "", kind: "accessory", exercises: [] }); })}>+ Blocco</button>
                      </div>
                    ))}
                  </div>
                ))}
                <button className="add" onClick={() => update((s) => { s.phases[pi]!.weeks[wi]!.days.push(day(`Giorno ${w.days.length + 1}`)); })}>+ Giorno</button>
              </div>
            </div>
          ))}
          {kind !== "single" && <button className="add" onClick={() => update((s) => { s.phases[pi]!.weeks.push({ key: nextKey("w"), label: `Settimana ${ph.weeks.length + 1}`, days: [day("Giorno 1")] }); })}>+ Settimana</button>}
        </section>
      ))}
      {kind === "progressive" && <button className="add" onClick={() => update((s) => { s.phases.push({ key: nextKey("p"), label: `Fase ${s.phases.length + 1}`, weeks: [{ key: nextKey("w"), label: "Settimana 1", days: [day("Giorno 1")] }] } as BodyPlanPhase); })}>+ Fase</button>}
      {picker && (
        <ExercisePicker items={exercises.data?.items ?? []} onClose={() => setPicker(null)} onPick={(exerciseId) => {
          update((s) => {
            const block = blockAt(s, picker.path);
            if (picker.replace === null) block.exercises.push({ exerciseId, prescription: { sets: 3, repsMin: 8, repsMax: 12, restSeconds: 90 } });
            else block.exercises[picker.replace]!.exerciseId = exerciseId;
          });
          setPicker(null);
        }} />
      )}
    </div>
  );
}

function Mover({ onUp, onDown, onRemove, label }: { onUp: () => void; onDown: () => void; onRemove?: () => void; label: string }) {
  return (
    <span className="mover">
      <button aria-label={`Sposta ${label} su`} onClick={onUp}>↑</button>
      <button aria-label={`Sposta ${label} giù`} onClick={onDown}>↓</button>
      {onRemove && <button aria-label={`Rimuovi ${label}`} onClick={onRemove}>✕</button>}
    </span>
  );
}

const numberField = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));
const parseNumber = (value: string) => (value.trim() === "" ? null : Number(value));

function ExerciseRow({ item, name, onChange, onSubstitute, onUp, onDown, onRemove }: { item: BodyPlanExercise; name: string; onChange: (p: BodyPrescription) => void; onSubstitute: () => void; onUp: () => void; onDown: () => void; onRemove: () => void }) {
  const p = item.prescription;
  const [more] = useState(() => Boolean(p.durationSeconds || p.rpe || p.rir || p.tempo || p.rom || p.notes || (p.side && p.side !== "both")));
  const field = (key: keyof BodyPrescription, label: string, width = 4) => (
    <label className="mini" style={{ width: `${width}rem` }}>{label}<input inputMode="decimal" value={numberField(p[key] as number | null)} onChange={(e) => onChange({ ...p, [key]: parseNumber(e.target.value) })} /></label>
  );
  return (
    <div className="edit-exercise">
      <div className="edit-row"><strong>{name}</strong><button onClick={onSubstitute}>Sostituisci</button><Mover onUp={onUp} onDown={onDown} onRemove={onRemove} label="esercizio" /></div>
      <div className="edit-params">
        {field("sets", "Serie")}{field("repsMin", "Rip. min")}{field("repsMax", "Rip. max")}{field("loadKg", "Kg")}{field("restSeconds", "Recupero s", 6)}
      </div>
      <details className="drawer drawer--small" open={more}>
        <summary>Altri parametri</summary>
        <div className="edit-params">
        {field("durationSeconds", "Durata s", 5)}{field("rpe", "RPE")}{field("rir", "RIR")}
        <label className="mini" style={{ width: "5rem" }}>Tempo<input value={p.tempo ?? ""} onChange={(e) => onChange({ ...p, tempo: e.target.value })} placeholder="3-1-1" /></label>
        <label className="mini" style={{ width: "7rem" }}>Lato<select value={p.side ?? "both"} onChange={(e) => onChange({ ...p, side: e.target.value as BodyPrescription["side"] })}><option value="both">Entrambi</option><option value="left">Sinistro</option><option value="right">Destro</option><option value="alternating">Alternato</option></select></label>
        <label className="mini" style={{ width: "8rem" }}>ROM<input value={p.rom ?? ""} onChange={(e) => onChange({ ...p, rom: e.target.value })} placeholder="es. 0–90°" /></label>
        <label className="mini" style={{ width: "12rem" }}>Note<input value={p.notes ?? ""} onChange={(e) => onChange({ ...p, notes: e.target.value })} /></label>
        </div>
      </details>
    </div>
  );
}
