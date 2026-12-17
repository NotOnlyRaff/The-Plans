import type { CypherFlow, CypherFlowCell, CypherSession } from "@the-plan/contracts/world-cypher";
import { writeTemporal } from "../../mission/temporalStore.js";
import { temporalInput } from "../../mission/temporalValues.js";
import { instantValue } from "../../mission/validation.js";
import { conflict, cypherArea, expectedVersion, invalid, notFound, objectValue, optionalId, text, uuidValue, type Queryable } from "./common.js";
import { getText } from "./texts.js";

/**
 * Sprint 07 · THE FLOW (manual syllable placement on a beat grid, several variations per text) and practice sessions
 * (freestyle, writing, voice, exercises). Planned sessions are canonical calendar events (origin `cypher`, area `rap`);
 * a session record is what actually happened. No score is computed anywhere.
 */
const flowColumns = `id,text_id as "textId",text_version as "textVersion",name,bpm,beats_per_bar as "beatsPerBar",steps_per_beat as "stepsPerBeat",bars,cells,line_ids as "lineIds",
  notes,beat_ref as "beatRef",take_id as "takeId",version,archived_at as "archivedAt",updated_at as "updatedAt"`;

function int(value: unknown, name: string, min: number, max: number, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) invalid(`Valore non valido per ${name} (${min}–${max}).`);
  return value;
}

function parseCells(value: unknown, bars: number, steps: number): CypherFlowCell[] {
  if (!Array.isArray(value) || value.length > 4096) invalid("Griglia non valida.");
  const used = new Set<string>();
  return value.map((raw) => {
    const c = objectValue(raw);
    const bar = int(c.bar, "battuta", 0, bars - 1, 0);
    const step = int(c.step, "suddivisione", 0, steps - 1, 0);
    const key = `${bar}:${step}`;
    if (used.has(key)) invalid("Due sillabe occupano la stessa suddivisione.");
    used.add(key);
    return {
      bar, step, syllable: text(c.syllable, "sillaba", 24), lineId: text(c.lineId, "riga", 60), accent: c.accent === true, pause: c.pause === true,
      ...(typeof c.note === "string" && c.note ? { note: text(c.note, "nota", 200) } : {}),
    };
  });
}

function parseFlow(raw: Record<string, unknown>, base?: CypherFlow) {
  const beatsPerBar = int(raw.beatsPerBar, "movimenti per battuta", 1, 12, base?.beatsPerBar ?? 4);
  const stepsPerBeat = int(raw.stepsPerBeat, "suddivisioni per movimento", 1, 8, base?.stepsPerBeat ?? 4);
  if (![1, 2, 3, 4, 6, 8].includes(stepsPerBeat)) invalid("Suddivisioni ammesse: 1, 2, 3 (terzine), 4, 6, 8.");
  const bars = int(raw.bars, "battute", 1, 64, base?.bars ?? 4);
  const name = raw.name === undefined ? base?.name ?? "Interpretazione" : text(raw.name, "nome", 120);
  if (!name.trim()) invalid("Dai un nome all’interpretazione.");
  const lineIds = raw.lineIds === undefined ? base?.lineIds ?? [] : (Array.isArray(raw.lineIds) && raw.lineIds.length <= 200 ? raw.lineIds.map((l) => text(l, "riga", 60)) : invalid("Righe non valide."));
  return {
    name, bars, beatsPerBar, stepsPerBeat, lineIds,
    bpm: int(raw.bpm, "BPM", 20, 300, base?.bpm ?? 90),
    cells: raw.cells === undefined ? (base?.cells ?? []).filter((c) => c.bar < bars && c.step < beatsPerBar * stepsPerBeat) : parseCells(raw.cells, bars, beatsPerBar * stepsPerBeat),
    notes: raw.notes === undefined ? base?.notes ?? "" : text(raw.notes, "note", 8000),
    beatRef: raw.beatRef === undefined ? base?.beatRef ?? "" : text(raw.beatRef, "strumentale", 300),
    takeId: raw.takeId === undefined ? base?.takeId ?? null : optionalId(raw.takeId),
  };
}

export async function listFlows(db: Queryable, textId: string) {
  return (await db.query<CypherFlow>(`select ${flowColumns} from the_plan.cypher_flows where text_id=$1 and archived_at is null order by updated_at desc`, [uuidValue(textId)])).rows;
}

export async function getFlow(db: Queryable, id: string, lock = false) {
  const row = (await db.query<CypherFlow>(`select ${flowColumns} from the_plan.cypher_flows where id=$1${lock ? " for update" : ""}`, [uuidValue(id)])).rows[0];
  if (!row) notFound("Interpretazione");
  return row;
}

export async function createFlow(db: Queryable, raw: unknown) {
  const body = objectValue(raw);
  const target = await getText(db, uuidValue(body.textId));
  const flow = parseFlow(body);
  const { rows } = await db.query<CypherFlow>(`insert into the_plan.cypher_flows (text_id,text_version,name,bpm,beats_per_bar,steps_per_beat,bars,cells,line_ids,notes,beat_ref,take_id)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning ${flowColumns}`,
  [target.id, target.version, flow.name, flow.bpm, flow.beatsPerBar, flow.stepsPerBeat, flow.bars, JSON.stringify(flow.cells), JSON.stringify(flow.lineIds), flow.notes, flow.beatRef, flow.takeId]);
  return rows[0]!;
}

export async function updateFlow(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getFlow(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("L’interpretazione è cambiata altrove.", current);
  const flow = parseFlow(body, current);
  const { rows } = await db.query<CypherFlow>(`update the_plan.cypher_flows set name=$2,bpm=$3,beats_per_bar=$4,steps_per_beat=$5,bars=$6,cells=$7,line_ids=$8,notes=$9,beat_ref=$10,take_id=$11,
    archived_at=case when $12 then now() else archived_at end,version=version+1,updated_at=now() where id=$1 returning ${flowColumns}`,
  [id, flow.name, flow.bpm, flow.beatsPerBar, flow.stepsPerBeat, flow.bars, JSON.stringify(flow.cells), JSON.stringify(flow.lineIds), flow.notes, flow.beatRef, flow.takeId, body.archived === true]);
  return rows[0]!;
}

export async function duplicateFlow(db: Queryable, id: string, raw: unknown) {
  const source = await getFlow(db, id);
  const name = text(objectValue(raw ?? {}).name, "nome", 120) || `${source.name} · variazione`;
  return createFlow(db, { ...source, name: name.slice(0, 120), textId: source.textId });
}

// ── Sessions ─────────────────────────────────────────────────────────────────
const sessionKinds = ["freestyle", "scrittura", "voce", "esercizio"] as const;
const sessionColumns = `id,kind,mode,title,config,seed,words,status,started_at as "startedAt",ended_at as "endedAt",notes,reflection,text_id as "textId",
  calendar_event_id as "calendarEventId",version`;

export async function listSessions(db: Queryable, query: Record<string, string | undefined>) {
  const values: unknown[] = [];
  const where = ["true"];
  if (query.kind && sessionKinds.includes(query.kind as typeof sessionKinds[number])) where.push(`kind=$${values.push(query.kind)}`);
  const limit = Math.min(100, Number(query.limit) || 20);
  return (await db.query<CypherSession>(`select ${sessionColumns} from the_plan.cypher_sessions where ${where.join(" and ")} order by started_at desc limit ${limit}`, values)).rows;
}

export async function getSession(db: Queryable, id: string, lock = false) {
  const row = (await db.query<CypherSession>(`select ${sessionColumns} from the_plan.cypher_sessions where id=$1${lock ? " for update" : ""}`, [uuidValue(id)])).rows[0];
  if (!row) notFound("Sessione");
  return row;
}

function parseConfig(value: unknown) {
  const raw = objectValue(value ?? {});
  const allowed = ["durationSeconds", "bpm", "intervalSeconds", "pauseSeconds", "difficulty", "fields", "pos", "rhymeWith", "theme", "topics", "vocabulary", "source", "recording", "rules", "beatRef"];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!allowed.includes(k)) invalid(`Impostazione non prevista: ${k}.`);
    if (typeof v === "number") out[k] = int(v, k, 0, 7200, 0);
    else if (typeof v === "string") out[k] = text(v, k, 300);
    else if (typeof v === "boolean") out[k] = v;
    else if (Array.isArray(v) && v.length <= 200) out[k] = v.map((e) => text(e, k, 80));
    else if (v !== null) invalid(`Valore non valido per ${k}.`);
  }
  return out;
}

export async function startSession(db: Queryable, raw: unknown) {
  const body = objectValue(raw);
  const kind = sessionKinds.includes(body.kind as typeof sessionKinds[number]) ? body.kind as string : invalid("Tipo di sessione non valido.");
  const textId = optionalId(body.textId);
  if (textId) await getText(db, textId);
  const seed = body.seed === undefined ? Math.floor(Math.random() * 2 ** 31) : int(body.seed, "seme", 0, 2 ** 31 - 1, 0);
  const calendarEventId = optionalId(body.calendarEventId);
  const { rows } = await db.query<CypherSession>(`insert into the_plan.cypher_sessions (kind,mode,title,config,seed,text_id,calendar_event_id) values ($1,$2,$3,$4,$5,$6,$7) returning ${sessionColumns}`,
    [kind, text(body.mode, "modalità", 60), text(body.title, "titolo", 160), JSON.stringify(parseConfig(body.config)), seed, textId, calendarEventId]);
  return rows[0]!;
}

/** Conclude (o aggiorna) una sessione: parole mostrate, note e autovalutazione libera. Nessun punteggio. */
export async function updateSession(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getSession(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("La sessione è cambiata.", current);
  const status = body.status === undefined ? current.status : (["active", "completed", "abandoned"].includes(body.status as string) ? body.status : invalid("Stato non valido."));
  let words = current.words;
  if (body.words !== undefined) {
    if (!Array.isArray(body.words) || body.words.length > 2000) invalid("Elenco di parole non valido.");
    words = body.words.map((w) => { const o = objectValue(w); return { word: text(o.word, "parola", 60), at: int(o.at, "istante", 0, 86_400_000, 0) }; });
  }
  // started_at comes from the PostgreSQL clock, this one from Node: the update never lets the end precede the start.
  const ended = status === "active" ? null : current.endedAt ?? new Date().toISOString();
  const { rows } = await db.query<CypherSession>(`update the_plan.cypher_sessions set status=$2,words=$3,notes=$4,reflection=$5,config=$6,
      ended_at=case when $7::timestamptz is null then null else greatest($7::timestamptz,started_at) end,version=version+1,updated_at=now()
    where id=$1 returning ${sessionColumns}`,
  [id, status, JSON.stringify(words), body.notes === undefined ? current.notes : text(body.notes, "note", 8000),
    body.reflection === undefined ? current.reflection : text(body.reflection, "autovalutazione", 8000),
    JSON.stringify(body.config === undefined ? current.config : parseConfig(body.config)), ended]);
  return rows[0]!;
}

/** Pianifica una sessione nel calendario canonico (Temporal Command). La sessione effettiva si crea quando inizia. */
export async function planSession(db: Queryable, raw: unknown) {
  const body = objectValue(raw);
  const title = text(body.title, "titolo", 200) || "Sessione THE CYPHER";
  const startsAt = instantValue(body.startsAt);
  const minutes = int(body.minutes, "durata", 5, 600, 30);
  const endsAt = new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString();
  const event = await writeTemporal(db, true, temporalInput({
    title, notes: text(body.notes, "note", 2000), areaId: cypherArea, taskId: null, date: null, startsAt, endsAt, allDay: false,
    occupancy: "BUSY", flexibility: "FLEXIBLE", status: "PLANNED",
  }, true), undefined, "cypher");
  return { id: event.id as string, title, startsAt, endsAt };
}

export async function plannedSessions(db: Queryable, limit = 5) {
  return (await db.query<{ id: string; title: string; date: string | null; startsAt: string | null }>(`select id,title,scheduled_date::text as date,to_json(starts_at)#>>'{}' as "startsAt"
    from the_plan.calendar_events where area_id=$1 and status='PLANNED' and coalesce(ends_at, (scheduled_date + 1)::timestamptz) >= now()
    order by coalesce(starts_at, scheduled_date::timestamptz) limit $2`, [cypherArea, limit])).rows;
}
