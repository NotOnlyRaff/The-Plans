import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CypherTake } from "@the-plan/contracts/world-cypher";
import type { Pool } from "pg";
import { worldTransaction } from "../http.js";
import { conflict, expectedVersion, invalid, MissionError, notFound, objectValue, optionalId, text, uuidValue, type Queryable } from "./common.js";
import { getText } from "./texts.js";

/**
 * Sprint 07 · THE MIC takes. The browser records only after an explicit command and uploads only when the artist saves.
 * The file goes to the canonical attachment root (`PLAN_ATTACHMENT_DIR/cypher`), PostgreSQL keeps metadata and the measures
 * computed in the browser (duration, digital peak, RMS, silence regions with the declared threshold). Nothing evaluates
 * talent, emotion or quality. Deleting is two steps: archive, then permanent removal of an archived take.
 */
const defaultRoot = fileURLToPath(new URL("../../../../../.local/attachments/", import.meta.url));
export const takeRoot = () => join(resolve(process.env.PLAN_ATTACHMENT_DIR || defaultRoot), "cypher");
export const maxTakeBytes = 100 * 1024 * 1024;

const columns = `id,title,text_id as "textId",text_version as "textVersion",flow_id as "flowId",session_id as "sessionId",mime,bytes,duration_ms as "durationMs",peak,rms_db as "rmsDb",
  silence,silence_threshold_db as "silenceThresholdDb",beat_ref as "beatRef",offset_ms as "offsetMs",notes,favorite,version,archived_at as "archivedAt",created_at as "createdAt"`;

/** Riconosce il contenitore dal contenuto, non dal nome o dall'intestazione dichiarata. */
export function audioType(data: Buffer): CypherTake["mime"] {
  if (data.length >= 4 && data.readUInt32BE(0) === 0x1a45dfa3) return "audio/webm";
  if (data.length >= 4 && data.subarray(0, 4).toString("ascii") === "OggS") return "audio/ogg";
  if (data.length >= 12 && data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WAVE") return "audio/wav";
  if (data.length >= 12 && data.subarray(4, 8).toString("ascii") === "ftyp") return "audio/mp4";
  throw new MissionError(415, "Formato audio non supportato. Registra in WebM, Ogg, MP4 o WAV.");
}

function meta(header: unknown) {
  if (typeof header !== "string" || header.length > 20000) invalid("Metadati della registrazione mancanti.");
  let raw: unknown;
  try { raw = JSON.parse(decodeURIComponent(header)); } catch { invalid("Metadati della registrazione non validi."); }
  const m = objectValue(raw);
  const number = (v: unknown, name: string, min: number, max: number) => {
    if (v === null || v === undefined) return null;
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) invalid(`Valore non valido per ${name}.`);
    return v;
  };
  const silence = m.silence === undefined ? [] : (Array.isArray(m.silence) && m.silence.length <= 2000 ? m.silence.map((s) => {
    const o = objectValue(s);
    const fromMs = number(o.fromMs, "silenzio", 0, 3_600_000) ?? 0;
    const toMs = number(o.toMs, "silenzio", fromMs, 3_600_000) ?? fromMs;
    return { fromMs: Math.round(fromMs), toMs: Math.round(toMs) };
  }) : invalid("Regioni di silenzio non valide."));
  return {
    title: text(m.title, "titolo", 160) || "Take",
    textId: optionalId(m.textId), flowId: optionalId(m.flowId), sessionId: optionalId(m.sessionId),
    durationMs: Math.round(number(m.durationMs, "durata", 0, 3_600_000) ?? invalid("Durata mancante.")),
    peak: number(m.peak, "picco", 0, 1), rmsDb: number(m.rmsDb, "RMS", -200, 0), silenceThresholdDb: number(m.silenceThresholdDb, "soglia", -120, 0),
    silence, beatRef: text(m.beatRef, "strumentale", 300), notes: text(m.notes, "note", 4000),
    offsetMs: Math.round(number(m.offsetMs, "allineamento", -10_000, 10_000) ?? 0),
  };
}

export async function storeTake(pool: Pool, data: unknown, header: unknown) {
  if (!Buffer.isBuffer(data) || data.length === 0) invalid("Invia la registrazione come contenuto binario.");
  if (data.length > maxTakeBytes) throw new MissionError(413, "Registrazione troppo grande (massimo 100 MB).");
  const mime = audioType(data);
  const m = meta(header);
  const key = `${randomUUID()}.${mime.split("/")[1]}`;
  const root = takeRoot();
  await mkdir(root, { recursive: true });
  const path = join(root, key);
  await writeFile(path, data, { flag: "wx" });
  try {
    return await worldTransaction(pool, async (db) => {
      const target = m.textId ? await getText(db, m.textId) : null;
      if (m.sessionId && !(await db.query("select 1 from the_plan.cypher_sessions where id=$1", [m.sessionId])).rowCount) invalid("Sessione non trovata.");
      if (m.flowId && !(await db.query("select 1 from the_plan.cypher_flows where id=$1", [m.flowId])).rowCount) invalid("Interpretazione non trovata.");
      const { rows } = await db.query<CypherTake>(`insert into the_plan.cypher_takes (title,text_id,text_version,flow_id,session_id,storage_key,mime,bytes,duration_ms,peak,rms_db,silence,
        silence_threshold_db,beat_ref,offset_ms,notes) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning ${columns}`,
      [m.title, m.textId, target?.version ?? null, m.flowId, m.sessionId, key, mime, data.length, m.durationMs, m.peak, m.rmsDb, JSON.stringify(m.silence),
        m.silenceThresholdDb, m.beatRef, m.offsetMs, m.notes]);
      return rows[0]!;
    });
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

export async function listTakes(db: Queryable, query: Record<string, string | undefined>) {
  const values: unknown[] = [query.archived === "true"];
  const where = ["(archived_at is not null) = $1"];
  if (query.textId) where.push(`text_id=$${values.push(uuidValue(query.textId))}`);
  if (query.sessionId) where.push(`session_id=$${values.push(uuidValue(query.sessionId))}`);
  if (query.favorite === "true") where.push("favorite");
  return (await db.query<CypherTake>(`select ${columns} from the_plan.cypher_takes where ${where.join(" and ")} order by created_at desc limit 100`, values)).rows;
}

export async function getTake(db: Queryable, id: string, lock = false) {
  const row = (await db.query<CypherTake & { storageKey: string }>(`select ${columns},storage_key as "storageKey" from the_plan.cypher_takes where id=$1${lock ? " for update" : ""}`, [uuidValue(id)])).rows[0];
  if (!row) notFound("Registrazione");
  return row;
}

export const takeStream = (key: string) => createReadStream(join(takeRoot(), key));

export async function updateTake(db: Queryable, id: string, raw: unknown) {
  const body = objectValue(raw);
  const current = await getTake(db, id, true);
  if (current.version !== expectedVersion(body)) conflict("La registrazione è cambiata.", current);
  const textId = body.textId === undefined ? current.textId : optionalId(body.textId);
  if (textId) await getText(db, textId);
  const offset = body.offsetMs === undefined ? current.offsetMs : body.offsetMs;
  if (typeof offset !== "number" || !Number.isInteger(offset) || Math.abs(offset) > 10_000) invalid("Allineamento fra -10.000 e 10.000 ms.");
  const { rows } = await db.query<CypherTake>(`update the_plan.cypher_takes set title=$2,notes=$3,favorite=$4,text_id=$5,offset_ms=$6,beat_ref=$7,
    archived_at=case when $8::boolean is null then archived_at when $8 then coalesce(archived_at,now()) else null end,version=version+1,updated_at=now() where id=$1 returning ${columns}`,
  [id, body.title === undefined ? current.title : (text(body.title, "titolo", 160) || current.title), body.notes === undefined ? current.notes : text(body.notes, "note", 4000),
    body.favorite === undefined ? current.favorite : body.favorite === true, textId, offset, body.beatRef === undefined ? current.beatRef : text(body.beatRef, "strumentale", 300),
    typeof body.archived === "boolean" ? body.archived : null]);
  return rows[0]!;
}

/** Eliminazione definitiva: solo per una take archiviata e con il titolo ridigitato. Il file viene rimosso dopo il commit. */
export async function deleteTake(pool: Pool, id: string, raw: unknown) {
  const body = objectValue(raw);
  const key = await worldTransaction(pool, async (db) => {
    const take = await getTake(db, id, true);
    if (!take.archivedAt) invalid("Archivia la registrazione prima di eliminarla.");
    if (body.confirmTitle !== take.title) invalid("Per eliminare definitivamente ridigita il titolo della registrazione.");
    await db.query("update the_plan.cypher_records set take_id=null where take_id=$1", [id]);
    await db.query("update the_plan.cypher_flows set take_id=null where take_id=$1", [id]);
    await db.query("delete from the_plan.cypher_takes where id=$1", [id]);
    return take.storageKey;
  });
  await unlink(join(takeRoot(), key)).catch(() => undefined);
  return { deleted: true };
}
