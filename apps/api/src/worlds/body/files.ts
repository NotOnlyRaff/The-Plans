import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { attachmentName, attachmentType } from "../../mission/attachmentRoutes.js";
import { MissionError, type Queryable } from "../../mission/db.js";
import { choice, uuidValue } from "../../mission/validation.js";
import { worldTransaction } from "../http.js";
import { history } from "./programs.js";
import { text } from "./validate.js";

/** Local storage of THE BODY files (same root as mission attachments, `body/` subfolder). Never sent to external services. */
const defaultRoot = fileURLToPath(new URL("../../../../../.local/attachments/", import.meta.url));
export const bodyFileRoot = () => join(resolve(process.env.PLAN_ATTACHMENT_DIR || defaultRoot), "body");

export const ownerKinds = ["exercise", "injury", "injury_event", "journey", "measurement", "journal"] as const;
export type OwnerKind = (typeof ownerKinds)[number];
const healthOwners = new Set<OwnerKind>(["injury", "injury_event", "journey", "measurement", "journal"]);

async function assertOwner(db: Queryable, kind: OwnerKind, id: string) {
  const table = { exercise: "body_exercises", injury: "body_injuries", injury_event: "body_injury_events", journey: "body_recovery_journeys", measurement: "body_measurements", journal: "body_journal" }[kind];
  const ok = (await db.query(`select 1 from the_plan.${table} where id::text=$1`, [id])).rowCount;
  if (!ok) throw new MissionError(404, "Elemento a cui allegare il file non trovato.");
}

export interface UploadMeta { title?: unknown; author?: unknown; license?: unknown; sourceUrl?: unknown }

export async function storeFile(pool: Pool, rawKind: unknown, ownerId: string, data: unknown, rawName: unknown, meta: UploadMeta, origin: "upload" | "import" = "upload") {
  const kind = choice(rawKind, ownerKinds, "tipo di elemento");
  if (!Buffer.isBuffer(data)) throw new MissionError(400, "Carica un singolo file come contenuto binario.");
  const filename = attachmentName(rawName);
  const mime = attachmentType(data);
  if (kind === "exercise" && mime === "application/pdf") throw new MissionError(415, "Per gli esercizi usa un’immagine PNG o JPEG.");
  const key = randomUUID();
  const root = bodyFileRoot();
  await mkdir(root, { recursive: true });
  const path = join(root, key);
  await writeFile(path, data, { flag: "wx" });
  try {
    return await worldTransaction(pool, async (db) => {
      await assertOwner(db, kind, ownerId);
      const row = (await db.query<{ id: string }>(`insert into the_plan.body_files(category,owner_kind,owner_id,filename,mime,size,storage_key,title,author,license,source_url,origin)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`, [healthOwners.has(kind) ? "health" : "body", kind, ownerId, filename, mime, data.length, key,
        text(meta.title, "titolo", 160) || filename, text(meta.author, "autore", 160), text(meta.license, "licenza", 80) || "personale", meta.sourceUrl ? text(meta.sourceUrl, "fonte", 2048) : null, origin])).rows[0]!;
      await history(db, "file", row.id, "CREATED", origin === "import" ? "import" : "owner", null, { kind, ownerId, mime, size: data.length });
      return { id: row.id, filename, mime, size: data.length };
    });
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

export async function fileRow(db: Queryable, id: string) {
  const row = (await db.query<{ filename: string; mime: string; storage_key: string; category: string }>("select filename,mime,storage_key,category from the_plan.body_files where id=$1 and deleted_at is null", [uuidValue(id)])).rows[0];
  if (!row) throw new MissionError(404, "File non disponibile.");
  return row;
}

export const fileStream = (storageKey: string) => createReadStream(join(bodyFileRoot(), storageKey));

export async function deleteFile(db: Queryable, id: string) {
  const r = await db.query("update the_plan.body_files set deleted_at=now() where id=$1 and deleted_at is null returning id", [uuidValue(id)]);
  if (!r.rowCount) throw new MissionError(404, "File non disponibile.");
  await history(db, "file", id, "DELETED", "owner", null, null);
}
