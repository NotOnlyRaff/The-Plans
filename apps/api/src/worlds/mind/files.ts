import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { MindFile } from "@the-plan/contracts/world-mind";
import type { Pool } from "pg";
import { attachmentName, attachmentType } from "../../mission/attachmentRoutes.js";
import { worldTransaction } from "../http.js";
import { invalid, MissionError, notFound, uuidValue, type Queryable } from "./common.js";
import { getEntry } from "./entries.js";

/**
 * Sprint 07.F · Canonical attachments for THE MIND (Journal & Memory Palace).
 * Reuses `PLAN_ATTACHMENT_DIR/mind`, `attachmentType` (magic bytes validation: PDF, PNG, JPEG)
 * and `attachmentName` (safe filename validation).
 */
const defaultRoot = fileURLToPath(new URL("../../../../../.local/attachments/", import.meta.url));
export const mindFileRoot = () => join(resolve(process.env.PLAN_ATTACHMENT_DIR || defaultRoot), "mind");
export const maxMindFileBytes = Number(process.env.PLAN_ATTACHMENT_MAX_BYTES || 8 * 1024 * 1024);

export async function storeMindFile(pool: Pool, entryId: string, data: unknown, rawName: unknown): Promise<MindFile> {
  const id = uuidValue(entryId);
  if (!Buffer.isBuffer(data) || data.length === 0) invalid("Invia un allegato come contenuto binario.");
  if (data.length > maxMindFileBytes) throw new MissionError(413, "Allegato troppo grande (limite 8 MB).");
  const filename = attachmentName(rawName);
  const mime = attachmentType(data);
  const ext = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg";
  const key = `${randomUUID()}.${ext}`;
  const root = mindFileRoot();
  await mkdir(root, { recursive: true });
  const filePath = join(root, key);
  await writeFile(filePath, data, { flag: "wx" });

  try {
    return await worldTransaction(pool, async (db) => {
      await getEntry(db, id);
      const { rows } = await db.query<MindFile>(
        `insert into the_plan.mind_files (entry_id, filename, mime, size, storage_key)
         values ($1, $2, $3, $4, $5)
         returning id, entry_id as "entryId", filename, mime, size, created_at as "createdAt"`,
        [id, filename, mime, data.length, key],
      );
      return rows[0]!;
    });
  } catch (error) {
    await unlink(filePath).catch(() => undefined);
    throw error;
  }
}

export async function getMindFile(db: Queryable, entryId: string, fileId: string) {
  const { rows } = await db.query<MindFile & { storageKey: string }>(
    `select f.id, f.entry_id as "entryId", f.filename, f.mime, f.size, f.storage_key as "storageKey", f.created_at as "createdAt"
     from the_plan.mind_files f
     join the_plan.mind_entries e on e.id = f.entry_id and e.deleted_at is null
     where f.entry_id = $1 and f.id = $2`,
    [uuidValue(entryId), uuidValue(fileId)],
  );
  if (!rows[0]) notFound("Allegato");
  return rows[0];
}

export const mindFileStream = (storageKey: string) => createReadStream(join(mindFileRoot(), storageKey));

export async function deleteMindFile(pool: Pool, entryId: string, fileId: string) {
  const storageKey = await worldTransaction(pool, async (db) => {
    const file = await getMindFile(db, entryId, fileId);
    await db.query("delete from the_plan.mind_files where id = $1", [file.id]);
    return file.storageKey;
  });
  await unlink(join(mindFileRoot(), storageKey)).catch(() => undefined);
  return { deleted: true };
}

export async function unlinkMindFiles(storageKeys: readonly string[]) {
  const root = mindFileRoot();
  await Promise.all(storageKeys.map((key) => unlink(join(root, key)).catch(() => undefined)));
}
