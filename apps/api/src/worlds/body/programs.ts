import type { BodyProgram, BodyProgramInput, BodyProgramStructure, BodyProgramSummary, BodyVersionDiff } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { choice, intValue, objectValue, uuidValue } from "../../mission/validation.js";
import { programStructure, sessionPaths, text } from "./validate.js";

const kinds = ["single", "weekly", "progressive"] as const;
const statuses = ["draft", "active", "completed", "archived"] as const;

export interface ProgramWrite { title: string; kind: BodyProgramInput["kind"]; notes: string; goalId: string | null; taskId: string | null; structure: BodyProgramStructure; exerciseIds: string[]; versionNote: string; version: number | null }

export function parseProgram(raw: unknown): ProgramWrite {
  const body = objectValue(raw);
  const { structure, exerciseIds } = programStructure(body.structure);
  return {
    title: text(body.title, "titolo", 160, true),
    kind: choice(body.kind ?? "single", kinds, "tipo di programma"),
    notes: text(body.notes, "note", 4000),
    goalId: body.goalId ? uuidValue(body.goalId) : null,
    taskId: body.taskId ? uuidValue(body.taskId) : null,
    structure, exerciseIds,
    versionNote: text(body.versionNote, "nota di versione", 300),
    version: body.version === undefined ? null : intValue(body.version, "versione", 1, 1_000_000),
  };
}

export async function assertExercises(db: Queryable, ids: string[]) {
  if (!ids.length) return;
  const found = await db.query<{ id: string }>("select id from the_plan.body_exercises where id = any($1)", [ids]);
  const missing = ids.filter((id) => !found.rows.some((r) => r.id === id));
  if (missing.length) throw new MissionError(400, `Esercizi non presenti nel catalogo: ${missing.join(", ")}.`, { missing });
}

async function writeVersion(db: Queryable, programId: string, number: number, w: ProgramWrite) {
  await db.query("insert into the_plan.body_program_versions(program_id,number,structure,note) values($1,$2,$3,$4)", [programId, number, w.structure, w.versionNote]);
  for (const id of w.exerciseIds) await db.query("insert into the_plan.body_program_version_exercises(program_id,number,exercise_id) values($1,$2,$3)", [programId, number, id]);
}

export async function history(db: Queryable, entity: string, entityId: string, action: string, actor: "owner" | "agent" | "import", before: unknown, after: unknown) {
  await db.query("insert into the_plan.body_history(entity,entity_id,action,actor,before,after) values($1,$2,$3,$4,$5,$6)", [entity, entityId, action, actor, before ?? null, after ?? null]);
}

export async function createProgram(db: Queryable, w: ProgramWrite, actor: "owner" | "agent" | "import" = "owner") {
  await assertExercises(db, w.exerciseIds);
  const row = (await db.query<{ id: string }>(`insert into the_plan.body_programs(title,kind,notes,goal_id,task_id,current_version) values($1,$2,$3,$4,$5,1) returning id`,
    [w.title, w.kind, w.notes, w.goalId, w.taskId])).rows[0]!;
  await writeVersion(db, row.id, 1, w);
  await history(db, "program", row.id, "CREATED", actor, null, { title: w.title, version: 1 });
  return row.id;
}

/** Metadata changes bump `version`; a structural change also appends an immutable program version. */
export async function updateProgram(db: Queryable, id: string, w: ProgramWrite, actor: "owner" | "agent" = "owner") {
  const before = (await db.query("select * from the_plan.body_programs where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Programma non trovato.");
  if (w.version !== null && w.version !== before.version) throw new MissionError(409, "Il programma è cambiato nel frattempo. La tua bozza è conservata.", { current: await programDetail(db, id) });
  await assertExercises(db, w.exerciseIds);
  const current = (await db.query("select structure from the_plan.body_program_versions where program_id=$1 and number=$2", [id, before.current_version])).rows[0];
  let number = before.current_version as number;
  if (JSON.stringify(current?.structure) !== JSON.stringify(w.structure)) {
    number += 1;
    await writeVersion(db, id, number, w);
  }
  await db.query(`update the_plan.body_programs set title=$2,kind=$3,notes=$4,goal_id=$5,task_id=$6,current_version=$7,version=version+1,updated_at=now() where id=$1`,
    [id, w.title, w.kind, w.notes, w.goalId, w.taskId, number]);
  await history(db, "program", id, number !== before.current_version ? "VERSIONED" : "UPDATED", actor, { title: before.title, version: before.current_version }, { title: w.title, version: number });
  return number;
}

export async function setProgramStatus(db: Queryable, id: string, rawStatus: unknown, version: unknown) {
  const status = choice(rawStatus, statuses, "stato");
  const before = (await db.query("select status,version from the_plan.body_programs where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Programma non trovato.");
  if (version !== undefined && version !== before.version) throw new MissionError(409, "Il programma è cambiato nel frattempo.", { current: await programDetail(db, id) });
  await db.query("update the_plan.body_programs set status=$2,archived_at=case when $2='archived' then now() else null end,version=version+1,updated_at=now() where id=$1", [id, status]);
  await history(db, "program", id, status === "archived" ? "ARCHIVED" : before.status === "archived" ? "RESTORED" : "STATUS", "owner", { status: before.status }, { status });
}

export async function duplicateProgram(db: Queryable, id: string) {
  const p = await programDetail(db, id);
  return createProgram(db, { title: `${p.title} (copia)`.slice(0, 160), kind: p.kind, notes: p.notes, goalId: p.goalId, taskId: p.taskId, structure: p.structure, exerciseIds: [...new Set(sessionPaths(p.structure).flatMap((s) => s.session.blocks.flatMap((b) => b.exercises.map((e) => e.exerciseId))))], versionNote: `Duplicato da «${p.title}» v${p.currentVersion}`, version: null });
}

interface ProgramRow { id: string; title: string; kind: BodyProgram["kind"]; status: BodyProgram["status"]; current_version: number; goal_id: string | null; task_id: string | null; notes: string; version: number; updated_at: string; sessions: number }

const toSummary = (r: ProgramRow): BodyProgramSummary => ({ id: r.id, title: r.title, kind: r.kind, status: r.status, currentVersion: r.current_version, goalId: r.goal_id, taskId: r.task_id, sessions: r.sessions, updatedAt: r.updated_at, version: r.version });

const programSelect = `select p.*, (select count(*)::int from the_plan.body_sessions s where s.program_id=p.id) as sessions from the_plan.body_programs p`;

/** Sprint 09.5.A · con `taskId` solo le schede collegate a quella missione (Dossier della missione). */
export async function listPrograms(db: Queryable, archived: boolean, taskId: string | null = null) {
  return (await db.query<ProgramRow>(`${programSelect} where ($1 or p.archived_at is null) and ($2::uuid is null or p.task_id=$2) order by p.updated_at desc`, [archived, taskId])).rows.map(toSummary);
}

export async function programDetail(db: Queryable, id: string, versionNumber?: number): Promise<BodyProgram> {
  const row = (await db.query<ProgramRow>(`${programSelect} where p.id=$1`, [id])).rows[0];
  if (!row) throw new MissionError(404, "Programma non trovato.");
  const versions = (await db.query<{ number: number; note: string; createdAt: string }>(`select number,note,created_at as "createdAt" from the_plan.body_program_versions where program_id=$1 order by number`, [id])).rows;
  const wanted = versionNumber ?? row.current_version;
  const v = (await db.query<{ structure: BodyProgramStructure }>("select structure from the_plan.body_program_versions where program_id=$1 and number=$2", [id, wanted])).rows[0];
  if (!v) throw new MissionError(404, "Versione del programma non trovata.");
  return { ...toSummary(row), notes: row.notes, structure: v.structure, versions };
}

/** Human-readable differences between two versions (sessions, blocks, exercises, prescriptions). */
export async function compareVersions(db: Queryable, id: string, from: number, to: number): Promise<BodyVersionDiff> {
  const [a, b] = await Promise.all([programDetail(db, id, from), programDetail(db, id, to)]);
  const flatten = (s: BodyProgramStructure) => {
    const out = new Map<string, string>();
    for (const p of sessionPaths(s)) {
      out.set(p.path, p.session.title);
      p.session.blocks.forEach((block, bi) => block.exercises.forEach((e, ei) => out.set(`${p.path} · ${block.label || `blocco ${bi + 1}`} #${ei + 1}`, `${e.exerciseId} ${JSON.stringify(Object.fromEntries(Object.entries(e.prescription).filter(([, v]) => v !== null && v !== "" && v !== "both")))}`)));
    }
    return out;
  };
  const fa = flatten(a.structure); const fb = flatten(b.structure);
  const changes: BodyVersionDiff["changes"] = [];
  for (const [path, before] of fa) {
    const after = fb.get(path);
    if (after === undefined) changes.push({ path, kind: "removed", before });
    else if (after !== before) changes.push({ path, kind: "changed", before, after });
  }
  for (const [path, after] of fb) if (!fa.has(path)) changes.push({ path, kind: "added", after });
  return { from, to, changes };
}

/** Creates a planned session frozen from a program version (template edits never change it). */
export async function planSession(db: Queryable, programId: string, versionNumber: number | null, path: string, plannedFor: string | null, actor: "owner" | "agent" = "owner", origin: "app" | "agent" = "app") {
  const p = await programDetail(db, programId, versionNumber ?? undefined);
  const number = versionNumber ?? p.currentVersion;
  const found = sessionPaths(p.structure).find((s) => s.path === path);
  if (!found) throw new MissionError(400, "Sessione non presente in questa versione del programma.");
  const snapshot = { program: p.title, version: number, path, phase: found.phase.label, week: found.week.label, day: found.day.label, session: found.session };
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_sessions(program_id,program_version,session_key,title,status,planned_for,plan_snapshot,origin) values($1,$2,$3,$4,'planned',$5,$6,$7) returning id`,
    [programId, number, path, found.session.title, plannedFor, snapshot, origin])).rows[0]!.id;
  let position = 0;
  for (const block of found.session.blocks) for (const e of block.exercises) {
    position += 1;
    await db.query("insert into the_plan.body_session_exercises(session_id,position,block_label,exercise_id,planned) values($1,$2,$3,$4,$5)", [id, position, block.label, e.exerciseId, e.prescription]);
  }
  await history(db, "session", id, "PLANNED", actor, null, { programId, version: number, path, plannedFor });
  return id;
}
