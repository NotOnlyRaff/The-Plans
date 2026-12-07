import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { missionFailure, MissionError, missionTransaction, writeAudit } from "./db.js";
import { assertLiveTask } from "./taskWrite.js";
import { invalid, uuidValue } from "./validation.js";

const storage = fileURLToPath(new URL("../../../../.local/attachments/", import.meta.url));

export function attachmentType(data: Buffer) {
  if (data.length >= 24 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && data.subarray(12, 16).toString("ascii") === "IHDR") return "image/png";
  if (data.length >= 8 && data[0] === 255 && data[1] === 216 && data[2] === 255 && data.at(-2) === 255 && data.at(-1) === 217) return "image/jpeg";
  if (data.subarray(0, 5).toString("ascii") === "%PDF-" && /%%EOF\s*$/.test(data.subarray(-128).toString("ascii"))) return "application/pdf";
  throw new MissionError(415, "Formato non supportato. Usa un PDF, PNG o JPEG valido.");
}

export function attachmentName(header: unknown) {
  if (typeof header !== "string") invalid("Nome allegato mancante.");
  let name: string;
  try { name = decodeURIComponent(header).normalize("NFC").trim(); }
  catch { return invalid("Nome allegato non valido."); }
  if (!name || name.length > 180 || /[\\/:*?"<>|]/.test(name) ||
      [...name].some((char) => char.charCodeAt(0) < 32) || /[. ]$/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) invalid("Nome allegato non valido.");
  return name;
}

type AttachmentRequest = FastifyRequest<{ Params: { id: string; file: string } }>;

export function registerAttachmentRoutes(app: FastifyInstance, pool: Pool) {
  const root = resolve(process.env.PLAN_ATTACHMENT_DIR || storage);
  const maxBytes = Number(process.env.PLAN_ATTACHMENT_MAX_BYTES || 8 * 1024 * 1024);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 64 * 1024 * 1024) {
    throw new Error("PLAN_ATTACHMENT_MAX_BYTES deve essere compreso tra 1024 e 67108864.");
  }

  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: maxBytes }, (_request, body, done) => done(null, body));

  function route(method: "GET" | "POST" | "DELETE", url: string, handler: (request: AttachmentRequest, reply: FastifyReply) => Promise<unknown>) {
    app.route({ method, url, bodyLimit: maxBytes, async handler(request: AttachmentRequest, reply) {
      try { return await handler(request, reply); }
      catch (error) { return missionFailure(reply, error); }
    } });
  }

  route("POST", "/tasks/:id/attachments", async ({ params, body, headers }, reply) => {
    const id = uuidValue(params.id);
    if (!Buffer.isBuffer(body)) invalid("Carica un singolo file come contenuto binario.");
    const filename = attachmentName(headers["x-file-name"]);
    const mime = attachmentType(body);
    const file = randomUUID();
    const path = join(root, file);
    await mkdir(root, { recursive: true });
    await writeFile(path, body, { flag: "wx" });
    try {
      await missionTransaction(pool, async (db) => {
        await assertLiveTask(db, id);
        await db.query("insert into the_plan.attachments(id,task_id,filename,mime,size) values($1,$2,$3,$4,$5)", [file, id, filename, mime, body.length]);
        await writeAudit(db, id, "ATTACHED", { attachmentId: file });
      });
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
    return reply.code(201).send({ id: file, filename, mime, size: body.length });
  });

  route("GET", "/tasks/:id/attachments/:file", async ({ params }, reply) => {
    const { rows } = await pool.query<{ filename: string; mime: string }>(`select a.filename,a.mime from the_plan.attachments a
      join the_plan.tasks t on t.id=a.task_id where a.id=$2 and t.id=$1 and t.deleted_at is null and a.deleted_at is null`,
      [uuidValue(params.id), uuidValue(params.file)]);
    if (!rows[0]) throw new MissionError(404, "Allegato non disponibile.");
    return reply.headers({
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(rows[0].filename).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16)),
    }).type(rows[0].mime).send(createReadStream(join(root, uuidValue(params.file))));
  });

  function setDeleted(deleted: boolean) {
    return async ({ params }: AttachmentRequest, reply: FastifyReply) => {
      const id = uuidValue(params.id);
      const file = uuidValue(params.file);
      await missionTransaction(pool, async (db) => {
        await assertLiveTask(db, id);
        const result = await db.query(`update the_plan.attachments set deleted_at=${deleted ? "now()" : "null"}
          where task_id=$1 and id=$2 and deleted_at is ${deleted ? "null" : "not null"}`, [id, file]);
        if (result.rowCount) await writeAudit(db, id, deleted ? "ATTACHMENT_TRASHED" : "ATTACHMENT_RESTORED", { attachmentId: file });
      });
      return reply.code(204).send();
    };
  }

  route("DELETE", "/tasks/:id/attachments/:file", setDeleted(true));
  route("POST", "/tasks/:id/attachments/:file/restore", setDeleted(false));
}
