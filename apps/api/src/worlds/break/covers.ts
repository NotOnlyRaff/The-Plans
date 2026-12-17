import type { BreakCover } from "@the-plan/contracts/world-break";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { repoRoot } from "../../config.js";
import { attachmentName } from "../../mission/attachmentRoutes.js";
import { MissionError } from "../../mission/db.js";
import { objectValue, uuidValue } from "../../mission/validation.js";
import { worldRoute } from "../http.js";

const maxBytes = 8 * 1024 * 1024;
const prefix = "/world/break/covers";
const fileRoot = () => resolve(process.env.PLAN_ATTACHMENT_DIR || resolve(repoRoot, ".local/attachments"), "break", "covers");
const projection = 'id,filename,mime,size,created_at AS "createdAt"';
export const breakCoverBinaryRoutes = [/^\/world\/break\/covers$/u];

export function coverImageMime(data: Buffer) {
  if (
    data.length >= 24 &&
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    data.subarray(12, 16).toString("ascii") === "IHDR"
  ) {
    return "image/png";
  }
  if (data.length >= 8 && data[0] === 255 && data[1] === 216 && data[2] === 255 && data.at(-2) === 255 && data.at(-1) === 217) {
    return "image/jpeg";
  }
  if (
    data.length >= 16 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  throw new MissionError(415, "Carica un'immagine PNG, JPEG o WebP valida (fino a 8 MiB).");
}

export function registerBreakCoverRoutes(app: FastifyInstance, pool: Pool) {
  worldRoute(app, "POST", prefix, async (request, reply) => {
    const bytes = request.body;
    if (!Buffer.isBuffer(bytes)) throw new MissionError(400, "Carica un singolo file immagine.");
    if (bytes.length === 0) throw new MissionError(400, "Il file immagine è vuoto.");
    if (bytes.length > maxBytes) throw new MissionError(413, "L'immagine supera 8 MiB.");
    const filename = attachmentName(request.headers["x-file-name"]);
    const mime = coverImageMime(bytes);
    const id = randomUUID();
    const root = fileRoot();
    const path = join(root, id);
    await mkdir(root, { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
    try {
      const result = await pool.query<BreakCover>(
        `INSERT INTO the_plan.break_cover_files (id,filename,mime,size) VALUES ($1,$2,$3,$4) RETURNING ${projection}`,
        [id, filename, mime, bytes.length],
      );
      reply.code(201);
      return result.rows[0];
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
  }, { bodyLimit: maxBytes });

  worldRoute(app, "GET", `${prefix}/:id`, async (request, reply) => {
    const id = uuidValue(objectValue(request.params).id);
    const { rows: [row] } = await pool.query<BreakCover>(`SELECT ${projection} FROM the_plan.break_cover_files WHERE id=$1`, [id]);
    const path = join(fileRoot(), id);
    if (!row || !(await stat(path).catch(() => undefined))?.isFile()) {
      throw new MissionError(404, "Copertina non disponibile.");
    }
    return reply
      .header("X-Content-Type-Options", "nosniff")
      .header("Cache-Control", "private, max-age=86400")
      .header("Content-Length", row.size)
      .type(row.mime)
      .send(createReadStream(path));
  });
}
