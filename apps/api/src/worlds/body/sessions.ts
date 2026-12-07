import type { BodyPrescription, BodySession, BodySessionExercise, BodySessionSummary, BodySetInput, BodySetLog } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { arrayValue, choice, intValue, objectValue, stringValue } from "../../mission/validation.js";
import { ancestors } from "./content/index.js";
import { assertExercises, history } from "./programs.js";
import { num, prescription, side, text } from "./validate.js";

const summaryColumns = `s.id,s.title,s.status,s.program_id as "programId",s.program_version as "programVersion",s.planned_for::text as "plannedFor",
  s.calendar_event_id as "calendarEventId",s.started_at as "startedAt",s.ended_at as "endedAt",
  (s.active_seconds + coalesce(extract(epoch from now()-s.running_since)::int,0)) as "activeSeconds",s.version`;

export async function listSessions(db: Queryable, from: string | null, to: string | null, status: string | null): Promise<BodySessionSummary[]> {
  return (await db.query<BodySessionSummary>(`select ${summaryColumns} from the_plan.body_sessions s
    where ($1::date is null or coalesce(s.planned_for, s.started_at::date) >= $1) and ($2::date is null or coalesce(s.planned_for, s.started_at::date) <= $2)
      and ($3::text is null or s.status=$3)
    order by coalesce(s.started_at, s.planned_for::timestamptz, s.created_at) desc limit 500`, [from, to, status])).rows;
}

export async function liveSession(db: Queryable) {
  return (await db.query<BodySessionSummary>(`select ${summaryColumns} from the_plan.body_sessions s where s.status in ('in_progress','paused') limit 1`)).rows[0] ?? null;
}

const toNumber = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function sessionDetail(db: Queryable, id: string): Promise<BodySession> {
  const s = (await db.query(`select ${summaryColumns},s.session_key as "sessionKey",s.paused_at as "pausedAt",s.perceived_effort as "perceivedEffort",s.notes
    from the_plan.body_sessions s where s.id=$1`, [id])).rows[0];
  if (!s) throw new MissionError(404, "Sessione non trovata.");
  const rows = (await db.query(`select x.id,x.position,x.block_label as "blockLabel",x.exercise_id as "exerciseId",e.name_it as "nameIt",x.planned,x.substituted_from as "substitutedFrom",x.status,x.notes,e.data
    from the_plan.body_session_exercises x join the_plan.body_exercises e on e.id=x.exercise_id where x.session_id=$1 order by x.position`, [id])).rows;
  const sets = (await db.query(`select l.id,l.session_exercise_id as "sx",l.set_number as "setNumber",l.side,l.reps,l.load_kg as "loadKg",l.duration_seconds as "durationSeconds",
    l.distance_meters as "distanceMeters",l.rpe,l.rir,l.kind,l.notes,l.logged_at as "loggedAt" from the_plan.body_set_logs l
    join the_plan.body_session_exercises x on x.id=l.session_exercise_id where x.session_id=$1 and l.deleted_at is null order by l.set_number,l.logged_at`, [id])).rows;
  const exercisesOut: BodySessionExercise[] = rows.map((r) => ({
    id: r.id, position: r.position, blockLabel: r.blockLabel, exerciseId: r.exerciseId, nameIt: r.nameIt, planned: r.planned as BodyPrescription,
    substitutedFrom: r.substitutedFrom, status: r.status, notes: r.notes,
    sets: sets.filter((l) => l.sx === r.id).map((l) => ({ ...l, sx: undefined, loadKg: toNumber(l.loadKg), distanceMeters: toNumber(l.distanceMeters), rpe: toNumber(l.rpe) }) as BodySetLog),
  }));
  // Active restrictions touching an exercise, a movement or a trained structure of this session: shown to the owner, never enforced.
  const ids = rows.map((r) => r.exerciseId as string);
  const moves = rows.flatMap((r) => (r.data?.movements ?? []) as string[]);
  const trained = rows.flatMap((r) => [...((r.data?.primary ?? []) as string[]), ...((r.data?.secondary ?? []) as string[])]);
  const structures = [...new Set(trained.flatMap((t) => [t, ...ancestors(t)]))];
  const restrictions = (await db.query(`select r.id,r.description,r.limit_text as "limitText",r.source from the_plan.body_restrictions r
    join the_plan.body_recovery_journeys j on j.id=r.journey_id
    where r.lifted_at is null and j.status in ('active','paused') and (r.valid_from is null or r.valid_from<=current_date) and (r.valid_to is null or r.valid_to>=current_date)
      and (r.exercise_id = any($1) or r.movement_id = any($2) or r.structure_id = any($3))`, [ids, moves, structures])).rows;
  return { ...s, exercises: exercisesOut, restrictions };
}

async function locked(db: Queryable, id: string) {
  const row = (await db.query("select * from the_plan.body_sessions where id=$1 for update", [id])).rows[0];
  if (!row) throw new MissionError(404, "Sessione non trovata.");
  return row;
}

function expectVersion(row: { version: number }, version: unknown) {
  if (version !== undefined && version !== row.version) throw new MissionError(409, "La sessione è cambiata su un altro dispositivo. Ricarica per continuare.", { code: "VERSION" });
}

/** Free session (no program): exercises with optional prescriptions. */
export async function createSession(db: Queryable, raw: unknown, origin: "app" | "agent" = "app") {
  const body = objectValue(raw);
  const title = text(body.title, "titolo", 120, true);
  const plannedFor = body.plannedFor ? stringValue(body.plannedFor, "data", 10) : null;
  const items = arrayValue(body.exercises ?? [], (e) => {
    const o = objectValue(e);
    return { exerciseId: stringValue(o.exerciseId, "esercizio", 80, true), prescription: prescription(o.prescription), blockLabel: text(o.blockLabel, "blocco", 80) };
  }, 40);
  await assertExercises(db, items.map((i) => i.exerciseId));
  const snapshot = { program: null, session: { title, blocks: [{ label: "", kind: "main", exercises: items.map(({ exerciseId, prescription: p }) => ({ exerciseId, prescription: p })) }] } };
  const id = (await db.query<{ id: string }>("insert into the_plan.body_sessions(title,status,planned_for,plan_snapshot,origin) values($1,'planned',$2,$3,$4) returning id",
    [title, plannedFor, snapshot, origin])).rows[0]!.id;
  let position = 0;
  for (const item of items) {
    position += 1;
    await db.query("insert into the_plan.body_session_exercises(session_id,position,block_label,exercise_id,planned) values($1,$2,$3,$4,$5)", [id, position, item.blockLabel, item.exerciseId, item.prescription]);
  }
  await history(db, "session", id, "PLANNED", origin === "agent" ? "agent" : "owner", null, { title, plannedFor });
  return id;
}

/** Live Workout state machine: planned → in_progress ⇄ paused → completed | abandoned; planned → skipped. */
export async function transition(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const action = choice(body.action, ["start", "pause", "resume", "complete", "abandon", "skip", "reopen"] as const, "azione");
  const row = await locked(db, id);
  expectVersion(row, body.version);
  const allowed: Record<typeof action, string[]> = { start: ["planned"], pause: ["in_progress"], resume: ["paused"], complete: ["in_progress", "paused"], abandon: ["in_progress", "paused"], skip: ["planned"], reopen: ["skipped", "abandoned"] };
  if (!allowed[action].includes(row.status)) throw new MissionError(409, `Azione non disponibile: la sessione è «${row.status}».`, { code: "STATE" });
  if (action === "start" || action === "resume") {
    const other = await liveSession(db);
    if (other && other.id !== id) throw new MissionError(409, "C’è già un allenamento in corso. Concludilo o mettilo in pausa prima di avviarne un altro.", { code: "LIVE", live: other });
  }
  const accumulate = "active_seconds = active_seconds + coalesce(extract(epoch from now()-running_since)::int,0), running_since = null";
  const sql = {
    start: "status='in_progress', started_at=now(), running_since=now()",
    pause: `status='paused', paused_at=now(), ${accumulate}`,
    resume: "status='in_progress', paused_at=null, running_since=now()",
    complete: `status='completed', ended_at=now(), paused_at=null, ${accumulate}, perceived_effort=$2, notes=$3`,
    abandon: `status='abandoned', ended_at=now(), paused_at=null, ${accumulate}`,
    skip: "status='skipped'",
    reopen: "status='planned', started_at=null, ended_at=null, active_seconds=0",
  }[action];
  const args: unknown[] = [id];
  if (action === "complete") args.push(num(body.perceivedEffort, "fatica percepita", 1, 10, true), text(body.notes, "note", 2000));
  if (action === "reopen") {
    const logged = (await db.query("select count(*)::int as n from the_plan.body_set_logs l join the_plan.body_session_exercises x on x.id=l.session_exercise_id where x.session_id=$1 and l.deleted_at is null", [id])).rows[0].n;
    if (logged > 0) throw new MissionError(409, "La sessione ha serie registrate: non può tornare pianificata.");
  }
  await db.query(`update the_plan.body_sessions set ${sql}, version=version+1, updated_at=now() where id=$1`, args);
  if (action === "complete" && row.calendar_event_id) {
    await db.query("update the_plan.calendar_events set status='COMPLETED',version=version+1,updated_at=now() where id=$1 and status='PLANNED'", [row.calendar_event_id]);
  }
  await history(db, "session", id, action.toUpperCase(), "owner", { status: row.status }, { status: action });
}

async function liveExercise(db: Queryable, sessionExerciseId: string, allowCompleted = true) {
  const row = (await db.query(`select x.*, s.status as session_status from the_plan.body_session_exercises x join the_plan.body_sessions s on s.id=x.session_id where x.id=$1 for update of s`, [sessionExerciseId])).rows[0];
  if (!row) throw new MissionError(404, "Esercizio della sessione non trovato.");
  const open = ["in_progress", "paused"].includes(row.session_status) || (allowCompleted && row.session_status === "completed");
  if (!open) throw new MissionError(409, "Avvia la sessione per registrare le serie.", { code: "STATE" });
  return row;
}

function setValues(raw: unknown): Required<Omit<BodySetInput, "setNumber">> & { setNumber: number } {
  const b = objectValue(raw);
  const values = {
    setNumber: intValue(b.setNumber, "numero della serie", 1, 100),
    side: side(b.side, "none"),
    reps: num(b.reps, "ripetizioni", 0, 1000, true),
    loadKg: num(b.loadKg, "carico", 0, 2000),
    durationSeconds: num(b.durationSeconds, "durata", 0, 86400, true),
    distanceMeters: num(b.distanceMeters, "distanza", 0, 1_000_000),
    rpe: num(b.rpe, "RPE", 1, 10),
    rir: num(b.rir, "RIR", 0, 20, true),
    kind: b.kind === undefined ? "work" as const : choice(b.kind, ["work", "warmup", "drop", "failure"] as const, "tipo di serie"),
    notes: text(b.notes, "note", 500),
  };
  if (values.reps === null && values.durationSeconds === null && values.distanceMeters === null) throw new MissionError(400, "Indica ripetizioni, durata o distanza: una serie vuota non viene registrata.");
  return values;
}

export async function logSet(db: Queryable, sessionExerciseId: string, raw: unknown) {
  const x = await liveExercise(db, sessionExerciseId);
  const v = setValues(raw);
  const row = (await db.query<{ id: string }>(`insert into the_plan.body_set_logs(session_exercise_id,set_number,side,reps,load_kg,duration_seconds,distance_meters,rpe,rir,kind,notes)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`, [sessionExerciseId, v.setNumber, v.side, v.reps, v.loadKg, v.durationSeconds, v.distanceMeters, v.rpe, v.rir, v.kind, v.notes])).rows[0]!;
  if (x.status === "pending") await db.query("update the_plan.body_session_exercises set status='done' where id=$1", [sessionExerciseId]);
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [x.session_id]);
  return row.id;
}

export async function updateSet(db: Queryable, setId: string, raw: unknown) {
  const before = (await db.query("select * from the_plan.body_set_logs where id=$1 and deleted_at is null", [setId])).rows[0];
  if (!before) throw new MissionError(404, "Serie non trovata.");
  const x = await liveExercise(db, before.session_exercise_id);
  const v = setValues(raw);
  await db.query(`update the_plan.body_set_logs set set_number=$2,side=$3,reps=$4,load_kg=$5,duration_seconds=$6,distance_meters=$7,rpe=$8,rir=$9,kind=$10,notes=$11 where id=$1`,
    [setId, v.setNumber, v.side, v.reps, v.loadKg, v.durationSeconds, v.distanceMeters, v.rpe, v.rir, v.kind, v.notes]);
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [x.session_id]);
  await history(db, "set", setId, "UPDATED", "owner", before, v);
}

export async function deleteSet(db: Queryable, setId: string) {
  const before = (await db.query("select * from the_plan.body_set_logs where id=$1 and deleted_at is null", [setId])).rows[0];
  if (!before) throw new MissionError(404, "Serie non trovata.");
  const x = await liveExercise(db, before.session_exercise_id);
  await db.query("update the_plan.body_set_logs set deleted_at=now() where id=$1", [setId]);
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [x.session_id]);
  await history(db, "set", setId, "DELETED", "owner", before, null);
}

/** Substitution inside a live/planned session: the program template stays untouched. */
export async function substitute(db: Queryable, sessionExerciseId: string, raw: unknown) {
  const body = objectValue(raw);
  const exerciseId = stringValue(body.exerciseId, "esercizio", 80, true);
  await assertExercises(db, [exerciseId]);
  const x = (await db.query(`select x.*, s.status as session_status from the_plan.body_session_exercises x join the_plan.body_sessions s on s.id=x.session_id where x.id=$1 for update of s`, [sessionExerciseId])).rows[0];
  if (!x) throw new MissionError(404, "Esercizio della sessione non trovato.");
  if (!["planned", "in_progress", "paused"].includes(x.session_status)) throw new MissionError(409, "La sessione è chiusa.");
  const logged = (await db.query("select count(*)::int as n from the_plan.body_set_logs where session_exercise_id=$1 and deleted_at is null", [sessionExerciseId])).rows[0].n;
  if (logged) throw new MissionError(409, "Ci sono già serie registrate per questo esercizio: aggiungi il sostituto come nuovo esercizio.");
  await db.query("update the_plan.body_session_exercises set exercise_id=$2, substituted_from=coalesce(substituted_from, exercise_id) where id=$1", [sessionExerciseId, exerciseId]);
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [x.session_id]);
  await history(db, "session_exercise", sessionExerciseId, "SUBSTITUTED", "owner", { exerciseId: x.exercise_id }, { exerciseId });
}

export async function addSessionExercise(db: Queryable, sessionId: string, raw: unknown) {
  const body = objectValue(raw);
  const exerciseId = stringValue(body.exerciseId, "esercizio", 80, true);
  await assertExercises(db, [exerciseId]);
  const s = await locked(db, sessionId);
  if (!["planned", "in_progress", "paused"].includes(s.status)) throw new MissionError(409, "La sessione è chiusa.");
  const position = (await db.query("select coalesce(max(position),0)+1 as p from the_plan.body_session_exercises where session_id=$1", [sessionId])).rows[0].p;
  const id = (await db.query<{ id: string }>("insert into the_plan.body_session_exercises(session_id,position,block_label,exercise_id,planned) values($1,$2,$3,$4,$5) returning id",
    [sessionId, position, text(body.blockLabel, "blocco", 80), exerciseId, prescription(body.prescription)])).rows[0]!.id;
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [sessionId]);
  return id;
}

export async function setExerciseStatus(db: Queryable, sessionExerciseId: string, raw: unknown) {
  const body = objectValue(raw);
  const status = choice(body.status, ["pending", "done", "skipped"] as const, "stato");
  const x = await liveExercise(db, sessionExerciseId, false);
  await db.query("update the_plan.body_session_exercises set status=$2, notes=$3 where id=$1", [sessionExerciseId, status, text(body.notes, "note", 500)]);
  await db.query("update the_plan.body_sessions set version=version+1,updated_at=now() where id=$1", [x.session_id]);
}

