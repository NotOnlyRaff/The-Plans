import { randomUUID } from "node:crypto";
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { describe, it, expect } from "vitest";
import type { BreakItem } from "@the-plan/contracts/world-break";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";
import { createApp } from "../../src/app.js";
import { defaultPermissions } from "../../src/ai/agency/permissions.js";
import { invokeTool } from "../../src/ai/agency/tools.js";

const database = process.env.THE_PLAN_BREAK_TEST_DATABASE_URL;

describe.skipIf(!database)("THE BREAK · schede, storage e JARVIS su PostgreSQL isolato", () => {
  it("persiste attività e versioni, serve audio locale e richiede conferma per le missioni", async () => {
    const url = new URL(database!);
    if (url.hostname !== "127.0.0.1" || !/^\/audit(?:_break(?:_[a-z]+)?)?$/u.test(url.pathname)) throw new Error("Serve audit_break locale.");
    const pool = new pg.Pool({ connectionString: url.href });
    const app = createApp({ pool, environment: "test", ai: { environment: "test" }, checkDatabase: () => pool.query("select 1") });
    const marker = randomUUID();
    const prefix = "/world/break";
    const originalDirectory = process.env.PLAN_ATTACHMENT_DIR;
    const directory = await mkdtemp(join(tmpdir(), "the-plan-audit-break-"));
    process.env.PLAN_ATTACHMENT_DIR = directory;
    let audioId: string | undefined;
    async function add(kind: string, value: object) {
      const result = await app.inject({ method: "POST", url: `${prefix}/records/${kind}`, payload: value });
      expect(result.statusCode, result.body).toBe(201);
      return result.json<BreakItem>();
    }

    try {
      const module = await add("module", { title: `Modulo audit ${marker}` });
      const week = await add("week", { title: "Settimana personale", data: { parentKey: module.id, position: 2 } });
      const task = await add("activity", { title: "Pratica audit", state: "Da fare", data: { parentKey: week.id } });
      const updates = await Promise.all(["Completata", "In corso"].map((state) => app.inject({ method: "PATCH", url: `${prefix}/record/${task.id}`,
        payload: { expectedVersion: 1, state } })));
      expect(updates.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
      const revisions = await app.inject(`${prefix}/record/${task.id}/history`);
      expect(revisions.json()).toMatchObject([{ version: 1, snapshot: { state: "Da fare" } }]);
      const unknown = await app.inject({ method: "POST", url: `${prefix}/records/activity`, payload: { title: "Riferimento non valido", data: { parentKey: "w0-0", catalogId: "inesistente" } } });
      expect(unknown.statusCode).toBe(400);

      const before = await app.inject(prefix + "/overview");
      await add("practice", { title: "Sessione", data: { plannedMinutes: 45, actualMinutes: 25 } });
      const overview = await app.inject(prefix + "/overview");
      expect(overview.json().actualMinutes - before.json().actualMinutes).toBe(25);

      const params = new URLSearchParams({ title: "Impulso sintetico", provenance: "Tono originale creato dalla suite" });
      const headers = { "content-type": "application/octet-stream", "x-file-name": "test.wav" };
      const rejected = await app.inject({ method: "POST", url: `${prefix}/audio?${params}`, headers, payload: Buffer.from("<html>") });
      expect(rejected.statusCode, rejected.body).toBe(415);
      const wav = Buffer.alloc(46);
      wav.write("RIFF", 0); wav.writeUInt32LE(38, 4); wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(2, 40);
      const asset = await app.inject({ method: "POST", url: `${prefix}/audio?${params}`, headers, payload: wav });
      expect(asset.statusCode, asset.body).toBe(201);
      audioId = asset.json().id;
      await add("sample", { title: "Chop", data: { assetId: audioId, chops: [{ label: "A", from: 0, to: 0.000125 }] } });
      const clip = await app.inject({ url: `${prefix}/audio/${audioId}`, headers: { range: "bytes=0-7" } });
      expect(clip.statusCode).toBe(206);
      expect(clip.headers["content-range"]).toBe("bytes 0-7/46");
      expect(clip.rawPayload).toEqual(wav.subarray(0, 8));

      const connection = await app.inject({ method: "POST", url: "/ai/connections", payload: { provider: "mock", label: `Audit Break ${marker}` } });
      expect(connection.statusCode, connection.body).toBe(201);
      const context = { pool, environment: "test" as const, conversationId: null, runId: null, connectionId: connection.json().id,
        signal: new AbortController().signal };
      const permissions = new Set(Object.keys(defaultPermissions("test")) as AgentPermissionKey[]);
      const denied = await invokeTool({ ...context, permissions: new Set(["read.break"]) }, "break.practice", {});
      expect(denied.status).toBe("denied");
      const title = `Pratica proposta ${marker}`;
      const proposed = await invokeTool({ ...context, permissions }, "proposals.break", { title, rationale: "Collaudo isolato",
        operations: [{ op: "practiceMission", title, minutes: 25, day: "2040-01-15" }] });
      expect(proposed.status, proposed.message ?? "").toBe("completed");
      const proposal = proposed.output!.proposal!;
      expect((await pool.query("SELECT id FROM the_plan.tasks WHERE title=$1", [title])).rowCount).toBe(0);
      const grant = (granted: boolean) => app.inject({ method: "PUT", url: "/ai/agent/permissions", payload: {
        permission: "read.break", connectionId: context.connectionId, granted,
      } });
      const confirm = () => app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`,
        payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
      expect((await grant(false)).statusCode).toBe(200);
      expect((await confirm()).statusCode).toBe(403);
      expect((await grant(true)).statusCode).toBe(200);
      const confirmed = await confirm();
      expect(confirmed.statusCode, confirmed.body).toBe(200);
      expect((await pool.query("SELECT id FROM the_plan.tasks WHERE title=$1 AND area_id='musica'", [title])).rowCount).toBe(1);
    } finally {
      if (originalDirectory === undefined) delete process.env.PLAN_ATTACHMENT_DIR;
      else process.env.PLAN_ATTACHMENT_DIR = originalDirectory;
      if (audioId) await unlink(join(directory, "break", audioId)).catch(() => undefined);
      await rmdir(join(directory, "break")).catch(() => undefined);
      await rmdir(directory).catch(() => undefined);
      await app.close();
      await pool.end();
    }
  });
});
