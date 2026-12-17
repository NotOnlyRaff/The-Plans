import type { BreakLegacyImportReport, BreakLegacyKind, BreakLegacyRecord } from "@the-plan/contracts/world-break-catalog";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { MissionError } from "../../mission/db.js";
import { worldRoute, worldTransaction } from "../http.js";
import { legacyCatalog } from "./data/legacy-catalog.js";
import { parseLegacyImport } from "./legacy-import.js";

// This lock serializes two legacy imports against each other. Normal world writes do not
// modify legacy rows. A deterministic UUID is the final protection against a duplicate.
const importLock = 7070406;
const endpoint = "/world/break";
const requestOptions = { bodyLimit: 2 * 1024 * 1024 };
type Plan = ReturnType<typeof parseLegacyImport>;
type Stored = { id: string; kind: string; title: string; body: string; data: Record<string, unknown>; archived_at: Date | null };
type ImportRow = Omit<Stored, "archived_at">;

export function legacyItemId(legacyId: string) {
  // UUID v8 (application-specific): SHA-256 namespace, version and RFC variant bits.
  const hash = createHash("sha256").update("the-plan/world-break/legacy/v1/").update(legacyId).digest().subarray(0, 16);
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function rowFor(item: BreakLegacyRecord): ImportRow {
  return {
    id: legacyItemId(item.legacyId),
    kind: "legacy",
    title: item.title,
    body: item.body,
    data: { ...item.data, legacyId: item.legacyId, legacyKind: item.kind },
  };
}

function matches(stored: Stored, planned: ImportRow) {
  return !stored.archived_at && stored.kind === planned.kind && stored.title === planned.title &&
    stored.body === planned.body && isDeepStrictEqual(stored.data, planned.data);
}

async function prepare(db: Pool | PoolClient, plan: Plan) {
  const planned = plan.records.map(rowFor);
  const existing = planned.length
    ? (await db.query<Stored>("SELECT id, kind, title, body, data, archived_at FROM the_plan.break_items WHERE id=ANY($1::uuid[])", [planned.map(({ id }) => id)])).rows
    : [];
  const byId = new Map(existing.map((row) => [row.id, row]));
  const counts: Record<BreakLegacyKind, number> = { progress: 0, week: 0, task: 0, resource: 0, journal: 0, override: 0 };
  const report: BreakLegacyImportReport = { source: plan.source, digest: plan.digest, counts, insert: 0, unchanged: 0, conflicts: [], warnings: plan.warnings };
  const pending: ImportRow[] = [];
  for (const [index, item] of plan.records.entries()) {
    const row = planned[index]!;
    const old = byId.get(row.id);
    counts[item.kind]++;
    if (!old) pending.push(row);
    else if (matches(old, row)) report.unchanged++;
    else report.conflicts.push({ legacyId: item.legacyId, kind: item.kind });
  }
  report.insert = pending.length;
  return { pending, report };
}

function request(body: unknown, apply = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new MissionError(400, "Serve un oggetto con il contenuto del backup.");
  const input = body as Record<string, unknown>;
  const allowed = apply ? ["content", "digest", "confirm"] : ["content"];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || typeof input.content !== "string") {
    throw new MissionError(400, "Indica il contenuto testuale del backup JSON o HTML.");
  }
  return input as { content: string; digest?: string; confirm?: boolean };
}

export function registerBreakLegacyRoutes(app: FastifyInstance, pool: Pool) {
  worldRoute(app, "GET", endpoint + "/catalog", async () => legacyCatalog);
  worldRoute(app, "POST", endpoint + "/legacy/preview", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    return (await prepare(pool, parseLegacyImport(request(req.body).content))).report;
  }, requestOptions);
  worldRoute(app, "POST", endpoint + "/legacy/apply", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const { content, digest, confirm } = request(req.body, true);
    if (confirm !== true) throw new MissionError(400, "Conferma l’importazione dopo l’anteprima.");
    const plan = parseLegacyImport(content);
    if (digest !== plan.digest) throw new MissionError(409, "Il backup è cambiato. Ripeti l’anteprima.");
    return worldTransaction(pool, async (db) => {
      const { pending, report } = await prepare(db, plan);
      if (pending.length) {
        await db.query(
          `INSERT INTO the_plan.break_items (id, kind, title, body, data)
           SELECT id, kind, title, body, data
           FROM jsonb_to_recordset($1::jsonb) AS row(id uuid, kind text, title text, body text, data jsonb)`,
          [JSON.stringify(pending)],
        );
      }
      return report;
    }, importLock);
  }, requestOptions);
}
