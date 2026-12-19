import { randomUUID } from "node:crypto";
import { MissionError, type Queryable } from "../../mission/db.js";
import { arrayValue, choice, intValue, objectValue, stringValue } from "../../mission/validation.js";
import { isStructure, writeExerciseMuscles } from "./catalog.js";
import { equipmentKinds, exercisePatterns, exercisePurposes, movements } from "./content/index.js";
import { history } from "./programs.js";
import { text } from "./validate.js";

const movementIds = new Set(movements.map((m) => m.id));

/** Personal exercises (owner-written or imported): same shape as the catalog, never mixed with catalog rows. */
export function parseExercise(raw: unknown) {
  const b = objectValue(raw);
  const structures = (value: unknown, name: string) => arrayValue(value ?? [], (v) => {
    const id = stringValue(v, name, 80, true);
    if (!isStructure(id)) throw new MissionError(400, `Struttura anatomica sconosciuta: ${id}.`);
    return id;
  }, 20);
  const primary = structures(b.primary, "muscolo principale");
  if (!primary.length) throw new MissionError(400, "Indica almeno un muscolo principale.");
  return {
    nameIt: text(b.nameIt, "nome", 160, true),
    nameEn: text(b.nameEn, "nome inglese", 160),
    pattern: choice(b.pattern, exercisePatterns, "schema di movimento"),
    level: choice(b.level ?? "base", ["base", "intermedio", "avanzato"] as const, "livello"),
    laterality: choice(b.laterality ?? "bilateral", ["bilateral", "unilateral", "alternating"] as const, "lateralità"),
    data: {
      equipment: arrayValue(b.equipment ?? [], (v) => choice(v, equipmentKinds, "attrezzatura"), 10),
      purposes: arrayValue(b.purposes ?? [], (v) => choice(v, exercisePurposes, "finalità"), 12),
      primary,
      secondary: structures(b.secondary, "muscolo secondario"),
      stabilizers: structures(b.stabilizers, "stabilizzatore"),
      movements: arrayValue(b.movements ?? [], (v) => { const id = stringValue(v, "movimento", 60, true); if (!movementIds.has(id)) throw new MissionError(400, `Movimento sconosciuto: ${id}.`); return id; }, 12),
      aliases: arrayValue(b.aliases ?? [], (v) => stringValue(v, "alias", 80, true), 10),
      summary: text(b.summary, "descrizione", 1000),
      setup: text(b.setup, "posizione di partenza", 1000),
      execution: arrayValue(b.execution ?? [], (v) => stringValue(v, "passaggio", 300, true), 12),
      cues: [] as string[], errors: [] as string[], regressions: [] as string[], progressions: [] as string[],
    },
    personalNotes: b.personalNotes === undefined ? null : text(b.personalNotes, "note personali", 20000),
    version: b.version === undefined ? null : intValue(b.version, "versione", 1, 1_000_000),
  };
}

export async function createExercise(db: Queryable, raw: unknown, origin: "personal" | "import" = "personal", id = `u-${randomUUID()}`, actor: "owner" | "agent" | "import" = origin === "import" ? "import" : "owner") {
  const e = parseExercise(raw);
  await db.query("insert into the_plan.body_exercises(id,origin,name_it,name_en,pattern,level,laterality,data) values($1,$2,$3,$4,$5,$6,$7,$8)",
    [id, origin, e.nameIt, e.nameEn, e.pattern, e.level, e.laterality, e.data]);
  await writeExerciseMuscles(db, id, e.data.primary, e.data.secondary, e.data.stabilizers);
  if (e.personalNotes) await writeNotes(db, id, e.personalNotes, origin === "import" ? "import" : "owner");
  await history(db, "exercise", id, "CREATED", actor, null, { nameIt: e.nameIt });
  return id;
}

export async function updateExercise(db: Queryable, id: string, raw: unknown, actor: "owner" | "import" = "owner") {
  const before = (await db.query("select * from the_plan.body_exercises where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Esercizio non trovato.");
  if (before.origin === "catalog") throw new MissionError(403, "Gli esercizi del catalogo non si modificano: duplicali come esercizio personale.");
  const e = parseExercise(raw);
  if (e.version !== null && e.version !== before.version) throw new MissionError(409, "L’esercizio è cambiato nel frattempo. La tua bozza è conservata.", { code: "VERSION" });
  await db.query("update the_plan.body_exercises set name_it=$2,name_en=$3,pattern=$4,level=$5,laterality=$6,data=$7,version=version+1,updated_at=now() where id=$1",
    [id, e.nameIt, e.nameEn, e.pattern, e.level, e.laterality, e.data]);
  await writeExerciseMuscles(db, id, e.data.primary, e.data.secondary, e.data.stabilizers);
  if (e.personalNotes !== null) await writeNotes(db, id, e.personalNotes, actor === "import" ? "import" : "owner");
  await history(db, "exercise", id, "UPDATED", actor, { nameIt: before.name_it, data: before.data }, { nameIt: e.nameIt });
}

/** Archive keeps history intact: sessions and program versions still reference the exercise. */
export async function setExerciseArchived(db: Queryable, id: string, archived: boolean) {
  const r = await db.query(`update the_plan.body_exercises set archived_at=${archived ? "now()" : "null"},version=version+1,updated_at=now() where id=$1 and origin<>'catalog' returning id`, [id]);
  if (!r.rowCount) throw new MissionError(404, "Esercizio personale non trovato.");
  await history(db, "exercise", id, archived ? "ARCHIVED" : "RESTORED", "owner", null, null);
}

/** Private notes on any exercise, catalog included. Empty text removes them. */
export async function writeNotes(db: Queryable, id: string, notes: string, origin: "owner" | "import" = "owner") {
  if (!(await db.query("select 1 from the_plan.body_exercises where id=$1", [id])).rowCount) throw new MissionError(404, "Esercizio non trovato.");
  if (!notes.trim()) {
    await db.query("delete from the_plan.body_exercise_notes where exercise_id=$1", [id]);
    return;
  }
  await db.query(`insert into the_plan.body_exercise_notes(exercise_id,notes,origin) values($1,$2,$3)
    on conflict(exercise_id) do update set notes=excluded.notes,origin=excluded.origin,updated_at=now()`, [id, notes, origin]);
}
