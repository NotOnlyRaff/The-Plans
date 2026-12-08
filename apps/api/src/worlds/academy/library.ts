import type { AcademyResource } from "@the-plan/contracts/world-academy";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool, PoolClient } from "pg";
import { attachmentName, attachmentType } from "../../mission/attachmentRoutes.js";
import { MissionError, type Queryable } from "../../mission/db.js";
import { mutateWorldItemWith } from "../../mission/worldStore.js";
import { worldTransaction } from "../http.js";
import {
  type Actor, AREA, assertExists, assertSubject, assertTopic, canonical, changes, choice, expected, history, insertRow, invalid, lockRow, objectValue, optDate, optInt, optUrl, optUuid, text, updateRow, uuidValue,
} from "./common.js";

/**
 * Sprint 07 · Documents and library. Files are stored locally like every attachment of THE PLAN (`PLAN_ATTACHMENT_DIR/academy`),
 * accepted only after the canonical magic-byte check (PDF, PNG, JPEG) and deduplicated by SHA-256: the same file linked to many
 * resources or pages is stored once. Library entries are canonical `resources` of the area, extended with bibliographic fields.
 */
const defaultRoot = fileURLToPath(new URL("../../../../../.local/attachments/", import.meta.url));
export const academyFileRoot = () => join(resolve(process.env.PLAN_ATTACHMENT_DIR || defaultRoot), "academy");

export const resourceKinds = ["pdf", "handout", "slides", "document", "image", "chart", "photo", "book", "article", "video", "recording", "website", "teacher_material", "past_exam", "other"] as const;
export const resourceProvenance = ["official", "teacher", "personal", "import", "other"] as const;
export const consultStates = ["to_read", "reading", "read", "reference"] as const;
export const certainties = ["confirmed", "provisional", "estimated", "unknown"] as const;

function imageSize(data: Buffer, mime: string): { width: number | null; height: number | null } {
  if (mime === "image/png") return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  if (mime === "image/jpeg") {
    let i = 2;
    while (i + 9 < data.length) {
      if (data[i] !== 0xff) { i++; continue; }
      const marker = data[i + 1]!;
      const length = data.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: data.readUInt16BE(i + 5), width: data.readUInt16BE(i + 7) };
      i += 2 + length;
    }
  }
  return { width: null, height: null };
}

export async function storeFile(pool: Pool, data: unknown, rawName: unknown, origin: "upload" | "import" | "demo" = "upload") {
  if (!Buffer.isBuffer(data)) throw new MissionError(400, "Carica un singolo file come contenuto binario.");
  const filename = attachmentName(rawName);
  const mime = attachmentType(data);
  const sha256 = createHash("sha256").update(data).digest("hex");
  const existing = (await pool.query("select id,filename,mime,size,width,height from the_plan.academy_files where sha256=$1 and deleted_at is null", [sha256])).rows[0];
  if (existing) return { ...existing, deduplicated: true };
  const key = randomUUID();
  const root = academyFileRoot();
  await mkdir(root, { recursive: true });
  const path = join(root, key);
  await writeFile(path, data, { flag: "wx" });
  try {
    return await worldTransaction(pool, async (db) => {
      const size = imageSize(data, mime);
      const row = await insertRow(db, "academy_files", { filename, mime, size: data.length, sha256, storage_key: key, width: size.width, height: size.height, origin }, "id,filename,mime,size,width,height");
      await history(db, "file", row.id, "CREATED", origin === "upload" ? "owner" : origin, null, { mime, size: data.length });
      return { ...row, deduplicated: false };
    });
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

export async function fileRow(db: Queryable, id: string) {
  const row = (await db.query<{ filename: string; mime: string; storage_key: string }>("select filename,mime,storage_key from the_plan.academy_files where id=$1 and deleted_at is null", [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "File non disponibile.");
  return row;
}
export const fileStream = (key: string) => createReadStream(join(academyFileRoot(), key));

/** A file still referenced by a resource or a page cannot be removed (the reference would break silently). */
export async function deleteFile(db: Queryable, id: string) {
  const used = (await db.query<{ n: number }>(`select (select count(*) from the_plan.academy_resources where file_id=$1)
    + (select count(*) from the_plan.academy_pages where blocks::text like '%' || $1::text || '%') as n`, [uuidValue(id)])).rows[0]!.n;
  if (Number(used) > 0) throw new MissionError(409, "Il file è ancora collegato a una risorsa o a una pagina.");
  const r = await db.query("update the_plan.academy_files set deleted_at=now() where id=$1 and deleted_at is null", [id]);
  if (!r.rowCount) throw new MissionError(404, "File non disponibile.");
  await history(db, "file", id, "DELETED");
}

// ── Resources ───────────────────────────────────────────────────────────────
const resourceColumns = `r.id,a.subject_id as "subjectId",r.title,a.kind,a.author,a.publisher,a.year,r.url,a.identifier,coalesce(r.description,'') as description,
  coalesce(r.notes,'') as notes,a.provenance,a.consult_state as "consultState",a.exam_id as "examId",a.held_on::text as "heldOn",a.held_certainty as "heldCertainty",
  r.archived_at as "archivedAt",a.version,
  (select row_to_json(f) from (select id,filename,mime,size,width,height from the_plan.academy_files where id=a.file_id and deleted_at is null) f) as file,
  coalesce((select json_agg(json_build_object('topicId',topic_id,'pages',pages)) from the_plan.academy_resource_topics where resource_id=r.id),'[]') as topics`;

export async function listResources(db: Queryable, f: { subjectId?: string | null; topicId?: string | null; kind?: string | null; examId?: string | null; q?: string | null; archived?: boolean }): Promise<AcademyResource[]> {
  const like = f.q ? `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  return (await db.query(`select ${resourceColumns} from the_plan.academy_resources a join the_plan.resources r on r.id=a.resource_id
    where ($1::uuid is null or a.subject_id=$1) and ($2::uuid is null or exists(select 1 from the_plan.academy_resource_topics t where t.resource_id=r.id and t.topic_id=$2))
    and ($3::text is null or a.kind=$3) and ($4::uuid is null or a.exam_id=$4) and ($5::text is null or r.title ilike $5 or a.author ilike $5 or coalesce(r.description,'') ilike $5)
    and (r.archived_at is null) <> $6 order by r.title limit 500`, [f.subjectId ?? null, f.topicId ?? null, f.kind ?? null, f.examId ?? null, like, f.archived === true])).rows;
}

export async function resourceDetail(db: Queryable, id: string): Promise<AcademyResource> {
  const row = (await db.query(`select ${resourceColumns} from the_plan.academy_resources a join the_plan.resources r on r.id=a.resource_id where r.id=$1`, [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "Risorsa non trovata.");
  return row;
}

const canonicalFields = ["title", "description", "notes", "url"];
function resourceSpec() {
  return {
    title: ["title", (v: unknown) => text(v, "titolo", 300, true)], description: ["description", (v: unknown) => text(v, "descrizione", 4000) || null],
    notes: ["notes", (v: unknown) => text(v, "annotazioni", 8000) || null], url: ["url", optUrl],
    subjectId: ["subject_id", optUuid], kind: ["kind", (v: unknown) => choice(v, resourceKinds, "tipologia")], author: ["author", (v: unknown) => text(v, "autore", 300)],
    publisher: ["publisher", (v: unknown) => text(v, "editore", 200)], year: ["year", (v: unknown) => optInt(v, "anno", 1000, 2200)],
    identifier: ["identifier", (v: unknown) => text(v, "identificativo", 120)], provenance: ["provenance", (v: unknown) => choice(v, resourceProvenance, "provenienza")],
    consultState: ["consult_state", (v: unknown) => choice(v, consultStates, "stato di consultazione")], fileId: ["file_id", optUuid], examId: ["exam_id", optUuid],
    heldOn: ["held_on", optDate], heldCertainty: ["held_certainty", (v: unknown) => choice(v, certainties, "certezza della data")],
    topics: ["topics", (v: unknown) => v],
  } as const;
}

async function setTopics(db: Queryable, id: string, subjectId: string | null, raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 60) invalid("Argomenti collegati non validi.");
  const list = raw.map((entry) => { const o = typeof entry === "string" ? { topicId: entry } : objectValue(entry); return { topicId: uuidValue(o.topicId), pages: text(o.pages, "pagine", 40) }; });
  for (const t of list) await assertTopic(db, t.topicId, subjectId ?? undefined);
  await db.query("delete from the_plan.academy_resource_topics where resource_id=$1", [id]);
  for (const t of list) await db.query("insert into the_plan.academy_resource_topics(resource_id,topic_id,pages) values($1,$2,$3) on conflict (resource_id,topic_id) do update set pages=excluded.pages", [id, t.topicId, t.pages]);
}

async function checkLinks(db: Queryable, set: Record<string, unknown>) {
  if (set.subject_id) await assertSubject(db, set.subject_id as string);
  await assertExists(db, "academy_files", (set.file_id as string | null) ?? null, "Il file", "and deleted_at is null");
  await assertExists(db, "academy_exams", (set.exam_id as string | null) ?? null, "L’esame");
  if (set.held_on && !set.held_certainty) set.held_certainty = "confirmed";
  if (set.held_certainty === "unknown" && set.held_on) invalid("Una data sconosciuta non può avere un valore.");
}

export async function createResource(db: Queryable, raw: unknown, actor: Actor = "owner") {
  const set = changes(raw, resourceSpec());
  if (!set.title) invalid("Il titolo della risorsa è obbligatorio.");
  await checkLinks(db, set);
  const own = Object.fromEntries(Object.entries(set).filter(([k]) => !canonicalFields.includes(k) && k !== "topics"));
  const row = await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "resources", { columns: { title: set.title as string, description: (set.description as string | null) ?? null, notes: (set.notes as string | null) ?? null, url: (set.url as string | null) ?? null }, lists: {} }));
  await insertRow(db, "academy_resources", { resource_id: row.id, ...own, provenance: own.provenance ?? (actor === "import" ? "import" : "personal") }, "resource_id");
  if (set.topics) await setTopics(db, row.id, (set.subject_id as string | null) ?? null, set.topics);
  await history(db, "resource", row.id, "CREATED", actor, null, { title: set.title });
  return row.id as string;
}

export async function updateResource(db: Queryable, id: string, raw: unknown) {
  const before = await lockRow<{ subject_id: string | null }>(db, "academy_resources", uuidValue(id), expected(raw), "Risorsa", "resource_id");
  const set = changes(raw, resourceSpec());
  await checkLinks(db, set);
  const columns = Object.fromEntries(Object.entries(set).filter(([k]) => canonicalFields.includes(k))) as Record<string, string | null>;
  if (Object.keys(columns).length) await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "resources", { columns, lists: {} }, id));
  const own = Object.fromEntries(Object.entries(set).filter(([k]) => !canonicalFields.includes(k) && k !== "topics"));
  if (set.topics) await setTopics(db, id, ((set.subject_id ?? before.subject_id) as string | null) ?? null, set.topics);
  await updateRow(db, "academy_resources", id, own, { key: "resource_id" });
  await history(db, "resource", id, "UPDATED", "owner", null, Object.keys(set));
}

export async function setResourceArchived(db: Queryable, id: string, archived: boolean) {
  await lockRow(db, "academy_resources", uuidValue(id), undefined, "Risorsa", "resource_id");
  await canonical(() => mutateWorldItemWith(db as PoolClient, AREA, "resources", { columns: {}, lists: {}, archived }, id));
  await updateRow(db, "academy_resources", id, {}, { key: "resource_id" });
  await history(db, "resource", id, archived ? "ARCHIVED" : "RESTORED");
}
