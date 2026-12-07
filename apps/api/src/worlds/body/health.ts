import type { BodyInjury, BodyInjuryEvent, BodyInjurySummary, BodyJournalEntry, BodyJourney, BodyMeasurement } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { arrayValue, choice, dateValue, intValue, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { isStructure } from "./catalog.js";
import { history } from "./programs.js";
import { num, optionalDate, partialDate, side, text } from "./validate.js";

/**
 * Sprint 07 · Injury & Recovery. Clinical safeguards enforced here:
 * - no diagnosis, no prescription, no automatic phase progression or return-to-sport decision;
 * - events and measurements are insert-only, corrections supersede (procedures and revisions are never overwritten);
 * - unknown dates stay unknown, missing values are not stored (never zero).
 */
const injuryStatuses = ["active", "recovering", "resolved", "chronic", "unknown"] as const;
const eventKinds = ["onset", "diagnosis", "procedure", "revision", "visit", "imaging", "therapy", "milestone", "setback", "note"] as const;
const journeyStatuses = ["active", "paused", "completed", "archived"] as const;
const measurementKinds = ["rom", "circumference", "strength", "pain", "hop", "balance", "bodyweight", "other"] as const;

const conflict = (what: string) => new MissionError(409, `${what} è cambiato nel frattempo. La tua bozza è conservata.`, { code: "VERSION" });

function structureList(raw: unknown) {
  const ids = arrayValue(raw ?? [], (v) => stringValue(v, "struttura", 80, true), 20);
  for (const id of ids) if (!isStructure(id)) throw new MissionError(400, `Struttura anatomica sconosciuta: ${id}.`);
  return ids;
}

export async function listInjuries(db: Queryable, archived: boolean): Promise<BodyInjurySummary[]> {
  return (await db.query<BodyInjurySummary>(`select i.id,i.title,i.side,i.status,i.onset_on::text as "onsetOn",i.onset_precision as "onsetPrecision",
      coalesce((select array_agg(s.structure_id order by s.structure_id) from the_plan.body_injury_structures s where s.injury_id=i.id), '{}') as structures,
      (select count(*)::int from the_plan.body_injury_events e where e.injury_id=i.id) as events, i.archived_at is not null as archived, i.version
    from the_plan.body_injuries i where ($1 or i.archived_at is null) order by i.archived_at nulls first, i.onset_on desc nulls last, i.created_at desc`, [archived])).rows;
}

export async function createInjury(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const onset = partialDate(b.onsetOn, b.onsetPrecision);
  const structures = structureList(b.structures);
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_injuries(title,side,status,onset_on,onset_precision,notes) values($1,$2,$3,$4,$5,$6) returning id`,
    [text(b.title, "titolo", 160, true), side(b.side), b.status === undefined ? "unknown" : choice(b.status, injuryStatuses, "stato"), onset.on, onset.precision, text(b.notes, "note", 4000)])).rows[0]!.id;
  for (const s of structures) await db.query("insert into the_plan.body_injury_structures(injury_id,structure_id) values($1,$2)", [id, s]);
  await history(db, "injury", id, "CREATED", "owner", null, { structures });
  return id;
}

export async function updateInjury(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  const before = (await db.query("select * from the_plan.body_injuries where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Infortunio non trovato.");
  if (b.version !== before.version) throw conflict("L’infortunio");
  const onset = partialDate(b.onsetOn, b.onsetPrecision);
  const structures = structureList(b.structures);
  const archived = b.archived === undefined ? before.archived_at !== null : b.archived === true;
  await db.query(`update the_plan.body_injuries set title=$2,side=$3,status=$4,onset_on=$5,onset_precision=$6,notes=$7,
    archived_at=case when $8 then coalesce(archived_at, now()) else null end,version=version+1,updated_at=now() where id=$1`,
    [id, text(b.title, "titolo", 160, true), side(b.side), choice(b.status, injuryStatuses, "stato"), onset.on, onset.precision, text(b.notes, "note", 4000), archived]);
  await db.query("delete from the_plan.body_injury_structures where injury_id=$1", [id]);
  for (const s of structures) await db.query("insert into the_plan.body_injury_structures(injury_id,structure_id) values($1,$2)", [id, s]);
  await history(db, "injury", id, "UPDATED", "owner", before, { ...b });
}

/** Adds an event. To correct one, pass `supersedes`: the old event stays visible in the history. */
export async function addInjuryEvent(db: Queryable, injuryId: string, raw: unknown) {
  const b = objectValue(raw);
  const injury = (await db.query("select id from the_plan.body_injuries where id=$1 for update", [injuryId])).rows[0];
  if (!injury) throw new MissionError(404, "Infortunio non trovato.");
  const when = partialDate(b.occurredOn, b.precision);
  const supersedes = b.supersedes ? uuidValue(b.supersedes) : null;
  if (supersedes) {
    const old = (await db.query("select injury_id from the_plan.body_injury_events where id=$1", [supersedes])).rows[0];
    if (!old || old.injury_id !== injuryId) throw new MissionError(400, "L’evento da correggere non appartiene a questo infortunio.");
    const already = (await db.query("select 1 from the_plan.body_injury_events where supersedes=$1", [supersedes])).rowCount;
    if (already) throw new MissionError(409, "Questo evento è già stato corretto: correggi la versione più recente.");
  }
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_injury_events(injury_id,kind,title,occurred_on,precision,side,details,professional,supersedes)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`, [injuryId, choice(b.kind, eventKinds, "tipo di evento"), text(b.title, "titolo", 200, true), when.on, when.precision,
    side(b.side), text(b.details, "dettagli", 8000), text(b.professional, "professionista", 160), supersedes])).rows[0]!.id;
  await db.query("update the_plan.body_injuries set version=version+1,updated_at=now() where id=$1", [injuryId]);
  await history(db, "injury_event", id, supersedes ? "SUPERSEDED" : "CREATED", "owner", supersedes ? { supersedes } : null, { kind: b.kind });
  return id;
}

export async function injuryDetail(db: Queryable, id: string): Promise<BodyInjury> {
  const base = (await listInjuries(db, true)).find((i) => i.id === id);
  if (!base) throw new MissionError(404, "Infortunio non trovato.");
  const notes = (await db.query("select notes from the_plan.body_injuries where id=$1", [id])).rows[0].notes as string;
  const files = (await db.query(`select id,owner_id as "ownerId",title,mime,author,license,source_url as "sourceUrl",origin from the_plan.body_files where owner_kind='injury_event' and deleted_at is null
    and owner_id in (select id::text from the_plan.body_injury_events where injury_id=$1)`, [id])).rows;
  const timeline = (await db.query<BodyInjuryEvent>(`select e.id,e.kind,e.title,e.occurred_on::text as "occurredOn",e.precision,e.side,e.details,e.professional,e.supersedes,
      (select n.id from the_plan.body_injury_events n where n.supersedes=e.id) as "supersededBy",e.created_at as "createdAt"
    from the_plan.body_injury_events e where e.injury_id=$1 order by e.occurred_on nulls last, e.created_at`, [id])).rows
    .map((e) => ({ ...e, files: files.filter((f) => f.ownerId === e.id).map((f) => ({ ...f, ownerId: undefined, url: `/world/body/files/${f.id}` })) }));
  const journeys = await journeysOf(db, id);
  const measurements = await listMeasurements(db, id);
  return { ...base, notes, timeline, journeys, measurements };
}

async function journeysOf(db: Queryable, injuryId: string): Promise<BodyJourney[]> {
  const journeys = (await db.query(`select id,injury_id as "injuryId",title,status,indicated_by as "indicatedBy",started_on::text as "startedOn",notes,version
    from the_plan.body_recovery_journeys where injury_id=$1 order by created_at`, [injuryId])).rows;
  const out: BodyJourney[] = [];
  for (const j of journeys) {
    const phases = (await db.query(`select id,position,title,goals,criteria,status,started_on::text as "startedOn",ended_on::text as "endedOn",version from the_plan.body_recovery_phases where journey_id=$1 order by position`, [j.id])).rows;
    const restrictions = (await db.query(`select id,phase_id as "phaseId",description,structure_id as "structureId",movement_id as "movementId",exercise_id as "exerciseId",limit_text as "limitText",
      valid_from::text as "validFrom",valid_to::text as "validTo",source,lifted_at as "liftedAt" from the_plan.body_restrictions where journey_id=$1 order by created_at`, [j.id])).rows;
    out.push({ ...j, phases, restrictions });
  }
  return out;
}

export async function createJourney(db: Queryable, injuryId: string, raw: unknown) {
  const b = objectValue(raw);
  if (!(await db.query("select 1 from the_plan.body_injuries where id=$1", [injuryId])).rowCount) throw new MissionError(404, "Infortunio non trovato.");
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_recovery_journeys(injury_id,title,indicated_by,started_on,notes) values($1,$2,$3,$4,$5) returning id`,
    [injuryId, text(b.title, "titolo", 160, true), text(b.indicatedBy, "indicato da", 160), optionalDate(b.startedOn), text(b.notes, "note", 4000)])).rows[0]!.id;
  const phases = arrayValue(b.phases ?? [], (p) => objectValue(p), 20);
  let position = 0;
  for (const p of phases) {
    position += 1;
    await db.query("insert into the_plan.body_recovery_phases(journey_id,position,title,goals,criteria) values($1,$2,$3,$4,$5)",
      [id, position, text(p.title, "nome della fase", 120, true), text(p.goals, "obiettivi", 2000), text(p.criteria, "criteri", 2000)]);
  }
  await history(db, "journey", id, "CREATED", "owner", null, { injuryId, phases: phases.length });
  return id;
}

export async function updateJourney(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  const before = (await db.query("select * from the_plan.body_recovery_journeys where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Percorso non trovato.");
  if (b.version !== before.version) throw conflict("Il percorso");
  await db.query(`update the_plan.body_recovery_journeys set title=$2,status=$3,indicated_by=$4,started_on=$5,notes=$6,version=version+1,updated_at=now() where id=$1`,
    [id, text(b.title, "titolo", 160, true), choice(b.status, journeyStatuses, "stato"), text(b.indicatedBy, "indicato da", 160), optionalDate(b.startedOn), text(b.notes, "note", 4000)]);
  await history(db, "journey", id, "UPDATED", "owner", before, b);
}

export async function addPhase(db: Queryable, journeyId: string, raw: unknown) {
  const b = objectValue(raw);
  await db.query("select id from the_plan.body_recovery_journeys where id=$1 for update", [journeyId]);
  const position = (await db.query("select coalesce(max(position),0)+1 as p from the_plan.body_recovery_phases where journey_id=$1", [journeyId])).rows[0].p;
  return (await db.query<{ id: string }>("insert into the_plan.body_recovery_phases(journey_id,position,title,goals,criteria) values($1,$2,$3,$4,$5) returning id",
    [journeyId, position, text(b.title, "nome della fase", 120, true), text(b.goals, "obiettivi", 2000), text(b.criteria, "criteri", 2000)])).rows[0]!.id;
}

/** Phase status changes only by an explicit owner action: the app never evaluates criteria or advances phases. */
export async function updatePhase(db: Queryable, id: string, raw: unknown) {
  const b = objectValue(raw);
  const before = (await db.query("select * from the_plan.body_recovery_phases where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Fase non trovata.");
  if (b.version !== before.version) throw conflict("La fase");
  const status = choice(b.status, ["planned", "active", "completed"] as const, "stato");
  await db.query(`update the_plan.body_recovery_phases set title=$2,goals=$3,criteria=$4,status=$5,started_on=$6,ended_on=$7,version=version+1 where id=$1`,
    [id, text(b.title, "nome della fase", 120, true), text(b.goals, "obiettivi", 2000), text(b.criteria, "criteri", 2000), status, optionalDate(b.startedOn), optionalDate(b.endedOn)]);
  await history(db, "phase", id, "UPDATED", "owner", before, b);
}

export async function addRestriction(db: Queryable, journeyId: string, raw: unknown) {
  const b = objectValue(raw);
  if (!(await db.query("select 1 from the_plan.body_recovery_journeys where id=$1", [journeyId])).rowCount) throw new MissionError(404, "Percorso non trovato.");
  const structureId = b.structureId ? stringValue(b.structureId, "struttura", 80) : null;
  if (structureId && !isStructure(structureId)) throw new MissionError(400, "Struttura anatomica sconosciuta.");
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_restrictions(journey_id,phase_id,description,structure_id,movement_id,exercise_id,limit_text,valid_from,valid_to,source)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`, [journeyId, b.phaseId ? uuidValue(b.phaseId) : null, text(b.description, "descrizione", 500, true), structureId,
    b.movementId ? stringValue(b.movementId, "movimento", 80) : null, b.exerciseId ? stringValue(b.exerciseId, "esercizio", 80) : null, text(b.limitText, "limite", 120),
    optionalDate(b.validFrom), optionalDate(b.validTo), text(b.source, "fonte", 200)])).rows[0]!.id;
  await history(db, "restriction", id, "CREATED", "owner", null, b);
  return id;
}

export async function liftRestriction(db: Queryable, id: string) {
  const r = await db.query("update the_plan.body_restrictions set lifted_at=now() where id=$1 and lifted_at is null returning id", [id]);
  if (!r.rowCount) throw new MissionError(404, "Restrizione non trovata o già rimossa.");
  await history(db, "restriction", id, "LIFTED", "owner", null, null);
}

export async function listMeasurements(db: Queryable, injuryId: string | null): Promise<BodyMeasurement[]> {
  return (await db.query(`select m.id,m.injury_id as "injuryId",m.measured_on::text as "measuredOn",m.kind,m.label,m.side,m.value::float8 as value,m.unit,m.method,m.source,m.context,m.supersedes,
      (select n.id from the_plan.body_measurements n where n.supersedes=m.id) as "supersededBy"
    from the_plan.body_measurements m where ($1::uuid is null or m.injury_id=$1) order by m.measured_on, m.created_at`, [injuryId])).rows;
}

/** A measurement needs a real value: "not measured" is simply absent. */
export async function addMeasurement(db: Queryable, raw: unknown) {
  const b = objectValue(raw);
  const value = num(b.value, "valore", -100000, 100000);
  if (value === null) throw new MissionError(400, "Inserisci il valore misurato. Se non è stato misurato, non registrare la misura.");
  const supersedes = b.supersedes ? uuidValue(b.supersedes) : null;
  if (supersedes && (await db.query("select 1 from the_plan.body_measurements where supersedes=$1", [supersedes])).rowCount) throw new MissionError(409, "Questa misura è già stata corretta.");
  const id = (await db.query<{ id: string }>(`insert into the_plan.body_measurements(injury_id,measured_on,kind,label,side,value,unit,method,source,context,supersedes)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`, [b.injuryId ? uuidValue(b.injuryId) : null, dateValue(b.measuredOn), choice(b.kind, measurementKinds, "tipo di misura"),
    text(b.label, "nome della misura", 120, true), side(b.side, "none"), value, text(b.unit, "unità", 20, true), text(b.method, "metodo", 200),
    b.source === undefined ? "self" : choice(b.source, ["self", "professional", "device"] as const, "fonte"), text(b.context, "contesto", 500), supersedes])).rows[0]!.id;
  await history(db, "measurement", id, supersedes ? "SUPERSEDED" : "CREATED", "owner", supersedes ? { supersedes } : null, null);
  return id;
}

export async function listJournal(db: Queryable, injuryId: string | null): Promise<BodyJournalEntry[]> {
  return (await db.query(`select id,injury_id as "injuryId",entry_on::text as "entryOn",pain,swelling,sleep,notes,version from the_plan.body_journal
    where ($1::uuid is null or injury_id=$1) order by entry_on desc, created_at desc limit 365`, [injuryId])).rows;
}

export async function writeJournal(db: Queryable, raw: unknown, id?: string) {
  const b = objectValue(raw);
  const values = [b.injuryId ? uuidValue(b.injuryId) : null, dateValue(b.entryOn), b.pain === undefined || b.pain === null ? null : intValue(b.pain, "dolore", 0, 10),
    b.swelling === undefined || b.swelling === null ? null : choice(b.swelling, ["none", "mild", "moderate", "marked"] as const, "gonfiore"), b.sleep ? text(b.sleep, "sonno", 120) : null, text(b.notes, "note", 4000)];
  if (!id) return (await db.query<{ id: string }>("insert into the_plan.body_journal(injury_id,entry_on,pain,swelling,sleep,notes) values($1,$2,$3,$4,$5,$6) returning id", values)).rows[0]!.id;
  const before = (await db.query("select * from the_plan.body_journal where id=$1 for update", [id])).rows[0];
  if (!before) throw new MissionError(404, "Nota del diario non trovata.");
  if (b.version !== before.version) throw conflict("La nota");
  await db.query("update the_plan.body_journal set injury_id=$1,entry_on=$2,pain=$3,swelling=$4,sleep=$5,notes=$6,version=version+1,updated_at=now() where id=$7", [...values, id]);
  await history(db, "journal", id, "UPDATED", "owner", before, b);
  return id;
}
