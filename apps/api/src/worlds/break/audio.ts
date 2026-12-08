import type { BreakAudio } from "@the-plan/contracts/world-break";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { attachmentName } from "../../mission/attachmentRoutes.js";
import { MissionError } from "../../mission/db.js";
import { objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { worldRoute } from "../http.js";

const maxBytes = 24 * 1024 * 1024;
const prefix = "/world/break/audio";
const fileRoot = () => resolve(process.env.PLAN_ATTACHMENT_DIR || fileURLToPath(new URL("../../../../../.local/attachments/", import.meta.url)), "break");
const projection = 'id,title,filename,mime,size,provenance,created_at AS "createdAt"';
export const breakBinaryRoutes = [/^\/world\/break\/audio$/u];

function wavPcm(data: Buffer) {
  const end = data.readUInt32LE(4) + 8;
  if (end > data.length) return false;
  let format = false;
  let samples = 0;
  let alignment = 0;
  for (let cursor = 12; cursor + 8 <= end;) {
    const length = data.readUInt32LE(cursor + 4);
    const start = cursor + 8;
    if (start + length > end) return false;
    const tag = data.toString("ascii", cursor, cursor + 4);
    if (tag === "fmt " && length >= 16) {
      const encoding = data.readUInt16LE(start);
      const channels = data.readUInt16LE(start + 2);
      const sampleRate = data.readUInt32LE(start + 4);
      const bits = data.readUInt16LE(start + 14);
      alignment = data.readUInt16LE(start + 12);
      format = [1, 2].includes(channels) && sampleRate >= 8000 && sampleRate <= 192000
        && ((encoding === 1 && [8, 16, 24, 32].includes(bits)) || (encoding === 3 && bits === 32))
        && alignment === channels * (bits / 8) && data.readUInt32LE(start + 8) === sampleRate * alignment;
    } else if (tag === "data") samples = length;
    cursor = start + length + (length % 2);
  }
  return format && samples > 0 && samples % alignment === 0;
}

export function musicalMime(data: Buffer) {
  const has = (text: string, offset = 0) => data.subarray(offset, offset + text.length).equals(Buffer.from(text));
  if (data.length >= 44 && has("RIFF") && has("WAVE", 8) && wavPcm(data)) return "audio/wav";
  if (data.length >= 42 && has("fLaC") && (data[4]! & 127) === 0) return "audio/flac";
  if (data.length >= 36 && has("OggS") && data[4] === 0 && (has("OpusHead", 28) || has("\x01vorbis", 28))) return "audio/ogg";
  const id3 = has("ID3") && data.length >= 10 && data.subarray(6, 10).every((byte) => byte < 128);
  const start = id3 ? 10 + data.subarray(6, 10).reduce((size, byte) => size * 128 + byte, 0) : 0;
  if (data.length >= start + 8 && data[start] === 0xff && (data[start + 1]! & 0xe6) === 0xe2 && (data[start + 2]! >> 4) > 0 && (data[start + 2]! >> 4) < 15) return "audio/mpeg";
  throw new MissionError(415, "Carica un WAV PCM, MP3, FLAC o Ogg valido (fino a 24 MiB).");
}

export function registerBreakAudioRoutes(app: FastifyInstance, pool: Pool) {
  worldRoute(app, "GET", prefix, async () => (await pool.query<BreakAudio>(`SELECT ${projection} FROM the_plan.break_audio_files ORDER BY created_at DESC LIMIT 100`)).rows);
  worldRoute(app, "POST", prefix, async (request, reply) => {
    const bytes = request.body;
    if (!Buffer.isBuffer(bytes)) throw new MissionError(400, "Carica un singolo file audio.");
    if (bytes.length > maxBytes) throw new MissionError(413, "Il file supera 24 MiB.");
    const filename = attachmentName(request.headers["x-file-name"]);
    const query = objectValue(request.query);
    const title = stringValue(query.title ?? filename, "titolo audio", 200, true);
    const provenance = stringValue(query.provenance, "provenienza", 600, true);
    const mime = musicalMime(bytes);
    const id = randomUUID();
    const root = fileRoot();
    const path = join(root, id);
    await mkdir(root, { recursive: true });
    await writeFile(path, bytes, { flag: "wx" });
    try {
      const result = await pool.query<BreakAudio>(`INSERT INTO the_plan.break_audio_files (id,title,filename,mime,size,provenance) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${projection}`, [id, title, filename, mime, bytes.length, provenance]);
      reply.code(201);
      return result.rows[0];
    } catch (error) {
      await unlink(path).catch(() => undefined);
      throw error;
    }
  }, { bodyLimit: maxBytes });
  worldRoute(app, "GET", `${prefix}/:id`, async (request, reply) => {
    const id = uuidValue(objectValue(request.params).id);
    const { rows: [row] } = await pool.query<BreakAudio>(`SELECT ${projection} FROM the_plan.break_audio_files WHERE id=$1`, [id]);
    const path = join(fileRoot(), id);
    if (!row || !(await stat(path).catch(() => undefined))?.isFile()) throw new MissionError(404, "File audio non disponibile.");
    const range = request.headers.range;
    reply.header("X-Content-Type-Options", "nosniff").header("Cache-Control", "private, no-store").header("Accept-Ranges", "bytes").type(row.mime);
    if (!range) return reply.header("Content-Length", row.size).send(createReadStream(path));
    const match = /^bytes=(\d{0,12})-(\d{0,12})$/u.exec(range);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, row.size - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(Number(match[2]), row.size - 1) : row.size - 1;
    if (!match || (!match[1] && !match[2]) || start > end || start >= row.size) return reply.code(416).header("Content-Range", `bytes */${row.size}`).send();
    return reply.code(206).header("Content-Range", `bytes ${start}-${end}/${row.size}`).header("Content-Length", end - start + 1).send(createReadStream(path, { start, end }));
  });
}
