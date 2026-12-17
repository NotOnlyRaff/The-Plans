import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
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

// Minimal valid 1x1 PNG buffer (header + IHDR chunk)
const samplePng = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0,
  144, 119, 83, 222,
]);

describe.skipIf(!database)("THE BREAK · Biblioteca, copertine, audio CYPHER, Missioni e JARVIS su PostgreSQL isolato", () => {
  it("persiste attività, raccolte libri multi-raccolta, copertine, ascolti, glossario, audio CYPHER e filtri missioni", async () => {
    const url = new URL(database!);
    if (url.hostname !== "127.0.0.1" || !/^\/audit(?:_break(?:_[a-z]+)?)?$/u.test(url.pathname)) throw new Error("Serve audit_break locale.");
    const pool = new pg.Pool({ connectionString: url.href });
    const app = createApp({ pool, environment: "test", ai: { environment: "test" }, checkDatabase: () => pool.query("select 1") });
    const marker = randomUUID();
    const prefix = "/world/break";
    const originalDirectory = process.env.PLAN_ATTACHMENT_DIR;
    const directory = await mkdtemp(join(tmpdir(), "the-plan-audit-break-"));
    process.env.PLAN_ATTACHMENT_DIR = directory;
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

      // Biblioteca · Raccolte (Rap + Piano bootstrap, creazione, riordino) e Libri multi-raccolta
      const bootRes = await app.inject({ method: "POST", url: `${prefix}/collections/bootstrap` });
      expect(bootRes.statusCode, bootRes.body).toBe(200);
      const initialCollections = bootRes.json<BreakItem[]>();
      const rapCol = initialCollections.find((c) => c.title === "Rap") ?? await add("collection", { title: "Rap", data: { slug: "rap", position: 0 } });
      const pianoCol = initialCollections.find((c) => c.title === "Piano") ?? await add("collection", { title: "Piano", data: { slug: "piano", position: 1 } });
      const customCol = await add("collection", { title: `Teoria ${marker.slice(0, 6)}`, data: { position: 2 } });
      const reorderRes = await app.inject({ method: "POST", url: `${prefix}/collections/reorder`, payload: { ids: [pianoCol.id, rapCol.id, customCol.id] } });
      expect(reorderRes.statusCode, reorderRes.body).toBe(200);

      // Upload copertina immagine locale (PNG valido + rifiuto 415 file non valido)
      const badCover = await app.inject({
        method: "POST",
        url: `${prefix}/covers`,
        headers: { "content-type": "application/octet-stream", "x-file-name": "fake.png" },
        payload: Buffer.from("not-an-image"),
      });
      expect(badCover.statusCode).toBe(415);
      const coverUpload = await app.inject({
        method: "POST",
        url: `${prefix}/covers`,
        headers: { "content-type": "application/octet-stream", "x-file-name": "cover.png" },
        payload: samplePng,
      });
      expect(coverUpload.statusCode, coverUpload.body).toBe(201);
      const coverId = coverUpload.json<{ id: string }>().id;
      const coverFetch = await app.inject({ method: "GET", url: `${prefix}/covers/${coverId}` });
      expect(coverFetch.statusCode).toBe(200);
      expect(coverFetch.headers["content-type"]).toBe("image/png");
      expect(coverFetch.rawPayload).toEqual(samplePng);

      // Libro appartenente a due raccolte con stato condiviso
      const book = await add("library", {
        title: `How to Rap ${marker.slice(0, 6)}`,
        body: "Note di studio sul flow.",
        state: "Da leggere",
        data: { author: "Paul Edwards", year: 2009, coverId, collectionIds: [rapCol.id, pianoCol.id] },
      });
      expect(book.data.collectionIds).toEqual([rapCol.id, pianoCol.id]);
      const bookUpdated = await app.inject({
        method: "PATCH",
        url: `${prefix}/record/${book.id}`,
        payload: { expectedVersion: book.version, state: "Letto" },
      });
      expect(bookUpdated.statusCode, bookUpdated.body).toBe(200);
      expect(bookUpdated.json<BreakItem>().state).toBe("Letto");
      expect(bookUpdated.json<BreakItem>().data.collectionIds).toEqual([rapCol.id, pianoCol.id]);

      // Ascolti (Album + Brano) & Glossario personale
      const album = await add("release", {
        title: `Illmatic ${marker.slice(0, 6)}`,
        state: "Da ascoltare",
        data: { artist: "Nas", year: 1994, itemType: "album", coverId },
      });
      expect(album.data.itemType).toBe("album");
      const track = await add("listening", {
        title: `N.Y. State of Mind ${marker.slice(0, 6)}`,
        state: "Ascoltato",
        data: { artist: "Nas", album: "Illmatic", itemType: "track" },
      });
      expect(track.data.album).toBe("Illmatic");
      const term = await add("glossary", {
        title: `Voicing ${marker.slice(0, 6)}`,
        body: "Disposizione delle note di un accordo.",
        data: { category: "Armonia", example: "Inversione di Do maggiore" },
      });
      expect(term.kind).toBe("glossary");

      const before = await app.inject(prefix + "/overview");
      await add("practice", { title: "Sessione", data: { plannedMinutes: 45, actualMinutes: 25 } });
      const overview = await app.inject(prefix + "/overview");
      expect(overview.json().actualMinutes - before.json().actualMinutes).toBe(25);

      // Preservazione audio & versioni per THE CYPHER (break:<versionId>)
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
      const audioId = asset.json().id;
      await add("sample", { title: "Chop", data: { assetId: audioId, chops: [{ label: "A", from: 0, to: 0.000125 }] } });
      const clip = await app.inject({ url: `${prefix}/audio/${audioId}`, headers: { range: "bytes=0-7" } });
      expect(clip.statusCode).toBe(206);
      expect(clip.headers["content-range"]).toBe("bytes 0-7/46");
      expect(clip.rawPayload).toEqual(wav.subarray(0, 8));

      // Missioni: conteggio deduplicato multi-area, filtro active/completed e areaId=none
      const statsBefore = (await app.inject("/tasks/stats")).json<{ totalActive: number; totalUnassigned: number }>();
      const multiAreaTask = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: { title: `Missione multi-area ${marker.slice(0, 6)}`, areaId: "musica", otherAreaIds: ["rap"] },
      });
      expect(multiAreaTask.statusCode, multiAreaTask.body).toBe(201);
      const unassignedTask = await app.inject({
        method: "POST",
        url: "/tasks",
        payload: { title: `Missione senza area ${marker.slice(0, 6)}` },
      });
      expect(unassignedTask.statusCode, unassignedTask.body).toBe(201);
      const statsAfter = (await app.inject("/tasks/stats")).json<{ totalActive: number; totalUnassigned: number }>();
      expect(statsAfter.totalActive - statsBefore.totalActive).toBe(2);
      expect(statsAfter.totalUnassigned - statsBefore.totalUnassigned).toBe(1);
      const noneList = (await app.inject("/tasks?active=true&areaId=none")).json<{ id: string }[]>();
      expect(noneList.some((row) => row.id === unassignedTask.json().id)).toBe(true);
      expect(noneList.some((row) => row.id === multiAreaTask.json().id)).toBe(false);
      const musicActive = (await app.inject("/tasks?active=true&areaId=musica")).json<{ id: string }[]>();
      expect(musicActive.some((row) => row.id === multiAreaTask.json().id)).toBe(true);
      const rapActive = (await app.inject("/tasks?active=true&areaId=rap")).json<{ id: string }[]>();
      expect(rapActive.some((row) => row.id === multiAreaTask.json().id)).toBe(true);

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
      await rm(directory, { recursive: true, force: true }).catch(() => undefined);
      await app.close();
      await pool.end();
    }
  });
});
