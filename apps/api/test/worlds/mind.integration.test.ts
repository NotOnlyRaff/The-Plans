import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";
import type {
  MindCheckin,
  MindCompanionResponse,
  MindEntry,
  MindEntryDetail,
  MindGroup,
  MindLink,
  MindObservatoryReport,
  MindUniversePayload,
  MindVaultSettings,
} from "@the-plan/contracts/world-mind";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { createApp } from "../../src/app.js";
import { defaultPermissions } from "../../src/ai/agency/permissions.js";
import { invokeTool } from "../../src/ai/agency/tools.js";

const database = process.env.THE_PLAN_MIND_TEST_DATABASE_URL ?? process.env.THE_PLAN_TEST_DATABASE_URL;

/** Minimal valid synthetic 1×1 PNG buffer (no personal image). */
const SYNTHETIC_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082",
  "hex",
);

describe.skipIf(!database)("THE MIND · persistenza, Thought Universe, Observatory, Privacy/JARVIS e resilienza DB", () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let attachments: string;
  const tag = randomUUID().slice(0, 8);
  const P = "/world/mind";

  async function req<T = unknown>(
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
    url: string,
    payload?: object,
    status = 200,
  ): Promise<T> {
    const fullUrl = url.startsWith("/world/") || url.startsWith("/ai") || url.startsWith("/tasks") ? url : `${P}${url}`;
    const res = await app.inject({ method, url: fullUrl, ...(payload ? { payload } : {}) });
    expect(res.statusCode, `${method} ${fullUrl}: ${res.body}`).toBe(status);
    return res.json<T>();
  }

  beforeAll(async () => {
    if (!/^\/audit(?:_[a-z0-9]+)?$/u.test(new URL(database!).pathname)) {
      throw new Error("Serve un database audit isolato.");
    }
    attachments = await mkdtemp(join(tmpdir(), "mind-files-"));
    process.env.PLAN_ATTACHMENT_DIR = attachments;
    pool = new pg.Pool({ connectionString: database });
    app = createApp({ pool, environment: "test", ai: { environment: "test" }, checkDatabase: () => pool.query("select 1") });
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await rm(attachments, { recursive: true, force: true });
  });

  it("gestisce creazione, modifica, conflitti 409, ricerca, archiviazione ed eliminazione controllata in due passaggi", async () => {
    const created = await req<MindEntry>("POST", "/entries", {
      room: "journal",
      kind: "page",
      title: `Pagina sintetica ${tag}`,
      body: `Riflessione serale di prova ${tag} sulla chiarezza mentale.`,
      tags: ["chiarezza", `t-${tag}`],
      favorite: true,
    }, 201);

    expect(created.privateOnly).toBe(true);
    expect(created.shareWithJarvis).toBe(false);
    expect(created.version).toBe(1);

    // Search via FTS / filter
    const found = await req<WorldPage<MindEntry>>("GET", `/entries?room=journal&q=${tag}&favorite=true`);
    expect(found.items.some((e) => e.id === created.id)).toBe(true);

    // Update & optimistic concurrency 409
    const v2 = await req<MindEntry>("PATCH", `/entries/${created.id}`, {
      expectedVersion: 1,
      body: `Testo aggiornato ${tag}.`,
    });
    expect(v2.version).toBe(2);

    const conflict = await app.inject({
      method: "PATCH",
      url: `${P}/entries/${created.id}`,
      payload: { expectedVersion: 1, title: "Stale" },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ current: MindEntry }>().current.version).toBe(2);

    // Refuses permanent delete before archive
    const refusedDelete = await app.inject({
      method: "DELETE",
      url: `${P}/entries/${created.id}`,
      payload: { confirm: true },
    });
    expect(refusedDelete.statusCode).toBe(400);

    // Archive first, then delete with explicit confirmation
    const archived = await req<MindEntry>("PATCH", `/entries/${created.id}`, { expectedVersion: 2, archived: true });
    expect(archived.archivedAt).toBeTruthy();

    await req("DELETE", `/entries/${created.id}`, { confirm: true }, 200);
    const afterDelete = await app.inject({ method: "GET", url: `${P}/entries/${created.id}` });
    expect(afterDelete.statusCode).toBe(404);
  });

  it("riusa le voci tra Diario e Thought Universe senza duplicazioni e gestisce Costellazioni, Nebulose, Orbite e Link", async () => {
    const page = await req<MindEntry>("POST", "/entries", {
      room: "journal",
      kind: "reflection",
      title: `Diario verso universo ${tag}`,
      body: "Contenuto unico condiviso dal motore.",
      inUniverse: true,
    }, 201);

    const star = await req<MindEntry>("POST", "/entries", {
      room: "thought",
      kind: "star",
      title: `Stella sintetica ${tag}`,
      body: "Un pensiero collegato senza forzare task.",
      tags: ["sintesi", `u-${tag}`],
    }, 201);

    const group = await req<MindGroup>("POST", "/groups", {
      kind: "constellation",
      name: `Costellazione ${tag}`,
      description: "Gruppo di prova",
    }, 201);

    await req("POST", `/groups/${group.id}/items`, { entryId: page.id });
    await req("POST", `/groups/${group.id}/items`, { entryId: star.id });

    const link = await req<MindLink>("POST", "/links", {
      sourceEntryId: star.id,
      targetKind: "entry",
      targetEntryId: page.id,
      relation: "echoes",
    }, 201);

    const universe = await req<MindUniversePayload>("GET", "/universe");
    expect(universe.stars.filter((s) => s.id === page.id)).toHaveLength(1);
    expect(universe.stars.some((s) => s.id === star.id)).toBe(true);
    expect(universe.links.some((l) => l.id === link.id)).toBe(true);
    const foundGroup = universe.groups.find((g) => g.id === group.id)!;
    expect(foundGroup.entryIds).toContain(page.id);
    expect(foundGroup.entryIds).toContain(star.id);

    // Clean unlink
    await req("DELETE", `/links/${link.id}`);
    const afterUnlink = await req<MindEntryDetail>("GET", `/entries/${star.id}`);
    expect(afterUnlink.links.some((l) => l.id === link.id)).toBe(false);
  });

  it("supporta Philosophy Room con fonte, Memory Palace con date approssimative/sconosciute, Connection Room e allegati canonici", async () => {
    const quote = await req<MindEntry>("POST", "/entries", {
      room: "philosophy",
      kind: "quote",
      title: `Principio ${tag}`,
      body: "Testo sintetico di una citazione.",
      sourceKind: "book",
      sourceAttribution: "Autore Sintetico",
    }, 201);
    expect(quote.sourceKind).toBe("book");
    expect(quote.sourceAttribution).toBe("Autore Sintetico");

    const approxMemory = await req<MindEntry>("POST", "/entries", {
      room: "memory",
      kind: "memory",
      title: `Ricordo ${tag}`,
      body: "Ricordo sintetico con periodo approssimativo.",
      datePrecision: "approximate",
      dateLabel: "Estate 2021",
    }, 201);
    expect(approxMemory.datePrecision).toBe("approximate");
    expect(approxMemory.dateLabel).toBe("Estate 2021");

    const unknownDream = await req<MindEntry>("POST", "/entries", {
      room: "memory",
      kind: "dream",
      title: `Sogno ${tag}`,
      body: "Frammento di sogno sintetico senza data.",
      datePrecision: "unknown",
    }, 201);
    expect(unknownDream.occurredAt).toBeNull();

    const connection = await req<MindEntry>("POST", "/entries", {
      room: "connection",
      kind: "boundary",
      personLabel: "Pseudonimo K.",
      title: `Confine ${tag}`,
      body: "Nota relazionale volontaria.",
    }, 201);
    expect(connection.personLabel).toBe("Pseudonimo K.");

    // Canonical binary PNG attachment upload, download & invalid-format rejection
    const up = await app.inject({
      method: "POST",
      url: `${P}/entries/${approxMemory.id}/files`,
      headers: { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(`ricordo-${tag}.png`) },
      payload: SYNTHETIC_PNG,
    });
    expect(up.statusCode).toBe(201);
    const file = up.json<{ id: string }>();

    const dl = await app.inject({ method: "GET", url: `${P}/entries/${approxMemory.id}/files/${file.id}` });
    expect(dl.statusCode).toBe(200);
    expect(dl.headers["content-type"]).toContain("image/png");

    const bad = await app.inject({
      method: "POST",
      url: `${P}/entries/${approxMemory.id}/files`,
      headers: { "content-type": "application/octet-stream", "x-file-name": "fake.png" },
      payload: Buffer.from("not-a-real-png"),
    });
    expect(bad.statusCode).toBe(415);

    await req("DELETE", `/entries/${approxMemory.id}/files/${file.id}`);
  });

  it("gestisce Mental Observatory, Inner Vault (PIN locale ed export), isolamento privacy e revoca JARVIS", async () => {
    // Ensure clean starting permissions so the test is 100% idempotent across repeated runs on the same audit DB
    for (const permission of ["read.mind", "share.mind", "propose.mind"] as const) {
      await req("PUT", "/ai/agent/permissions", { permission, granted: true });
    }

    const checkin = await req<MindCheckin>("POST", "/checkins", {
      emotions: ["Calma", "Curiosità"],
      energy: 4,
      mentalLoad: 2,
      contextNote: `Contesto sintetico ${tag}`,
    }, 201);
    expect(checkin.shareWithJarvis).toBe(false);

    const obs = await req<MindObservatoryReport>("GET", "/observatory?days=30");
    expect(obs.totalCheckins).toBeGreaterThanOrEqual(1);
    expect(obs.crossWorldAuthorized).toBe(false);

    // Private entry MUST NOT leak to JARVIS tools even when `read.mind` is granted
    const secretMarker = `PRIVATE_SECRET_${tag}`;
    const privateEntry = await req<MindEntry>("POST", "/entries", {
      room: "journal",
      kind: "page",
      title: `Privata ${tag}`,
      body: secretMarker,
      shareWithJarvis: false,
    }, 201);

    const sharedMarker = `SHARED_OK_${tag}`;
    const sharedEntry = await req<MindEntry>("POST", "/entries", {
      room: "journal",
      kind: "page",
      title: `Condivisa ${tag}`,
      body: sharedMarker,
      tags: ["riflessione"],
      shareWithJarvis: true,
    }, 201);

    const allPerms = new Set(Object.keys(defaultPermissions("test")) as AgentPermissionKey[]);
    const deniedTool = await invokeTool({
      pool, environment: "test", permissions: new Set<AgentPermissionKey>(), conversationId: null, runId: null, connectionId: null,
      signal: new AbortController().signal,
    }, "mind.entries", { q: tag });
    expect(deniedTool.status).toBe("denied");

    const toolRes = await invokeTool({
      pool, environment: "test", permissions: allPerms, conversationId: null, runId: null, connectionId: null,
      signal: new AbortController().signal,
    }, "mind.entries", { q: tag });

    expect(toolRes.status).toBe("completed");
    const serialized = JSON.stringify(toolRes.output?.data);
    expect(serialized).not.toContain(secretMarker);
    expect(serialized).toContain(sharedEntry.id);

    // JARVIS proposal flow: prepare -> confirm -> creates private-by-default Thought Star
    const conn = await req<{ id: string }>("POST", "/ai/connections", { provider: "mock", label: `Audit Mind ${tag}` }, 201);
    const prepared = await invokeTool({
      pool, environment: "test", permissions: allPerms, conversationId: null, runId: null, connectionId: conn.id,
      signal: new AbortController().signal,
    }, "proposals.mind", {
      title: "Nuova stella proposta",
      rationale: "Collaudo sintetico proposta Mind",
      operations: [{ op: "createThought", title: `Stella Proposta ${tag}`, body: "Contenuto proposto da JARVIS" }],
    });
    expect(prepared.status).toBe("completed");
    const proposal = prepared.output!.proposal!;
    const confirmed = await app.inject({
      method: "POST",
      url: `/ai/proposals/${proposal.id}/confirm`,
      payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() },
    });
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const createdByAgent = await pool.query<{ origin: string; share_with_jarvis: boolean }>(
      "select origin, share_with_jarvis from the_plan.mind_entries where title = $1",
      [`Stella Proposta ${tag}`],
    );
    expect(createdByAgent.rows[0]).toEqual({ origin: "agent", share_with_jarvis: false });

    // Reflective Companion denies private entry explicitly
    const deniedPrivate = await app.inject({
      method: "POST",
      url: `${P}/companion`,
      payload: { mode: "reflect", prompt: "Aiutami a riflettere", entryIds: [privateEntry.id] },
    });
    expect(deniedPrivate.statusCode).toBe(403);

    // Reflective Companion works on explicitly shared entry
    const reflectOk = await req<MindCompanionResponse>("POST", "/companion", {
      mode: "reflect",
      prompt: "Cosa posso notare?",
      entryIds: [sharedEntry.id],
    });
    expect(reflectOk.safetyNotice).toBe(false);
    expect(reflectOk.consultedEntryIds).toContain(sharedEntry.id);
    expect(reflectOk.questions.length).toBeGreaterThan(0);

    // Crisis safety notice
    const crisis = await req<MindCompanionResponse>("POST", "/companion", {
      mode: "listen",
      prompt: "Non voglio più vivere e sto pensando di farla finita",
    });
    expect(crisis.safetyNotice).toBe(true);
    expect(crisis.response).toContain("112");

    // Inner Vault: optional local UI lock PIN & export
    const locked = await req<MindVaultSettings>("PATCH", "/vault", { newPin: "4829", uiLockEnabled: true });
    expect(locked.uiLockEnabled).toBe(true);
    expect(locked.hasPin).toBe(true);
    expect(locked.protections.databaseEncryption).toContain("Non implementata");

    const badPin = await app.inject({ method: "POST", url: `${P}/vault/unlock`, payload: { pin: "0000" } });
    expect(badPin.statusCode).toBe(400);
    await req("POST", "/vault/unlock", { pin: "4829" }, 200);
    // Reset UI lock so other tests/UI stay clean
    await req<MindVaultSettings>("PATCH", "/vault", { clearPin: true });

    const expMd = await app.inject({ method: "GET", url: `${P}/export?format=markdown` });
    expect(expMd.statusCode).toBe(200);
    expect(expMd.body).toContain("THE MIND");

    // Revoke all AI sharing & JARVIS permissions
    const revoked = await req<{ revokedEntries: number; jarvisPermissionsRevoked: boolean }>("POST", "/vault/revoke-all", {
      revokeJarvisPermissions: true,
    });
    expect(revoked.revokedEntries).toBeGreaterThanOrEqual(1);
    expect(revoked.jarvisPermissionsRevoked).toBe(true);

    // After revocation, Reflective Companion with entryIds MUST be blocked (403)
    const blockedAfterRevoke = await app.inject({
      method: "POST",
      url: `${P}/companion`,
      payload: { mode: "listen", prompt: "Rileggi la voce", entryIds: [sharedEntry.id] },
    });
    expect(blockedAfterRevoke.statusCode).toBe(403);
  });

  it("gestisce un'interruzione temporanea del database (503) senza false conferme né duplicazioni al ripristino", async () => {
    let offline = true;
    const sensitivePayload = `SENSITIVE_DRAFT_${tag}`;
    const flakyPool = {
      connect: (...args: unknown[]) => {
        if (offline) {
          const err = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:55695"), { code: "ECONNREFUSED" });
          return Promise.reject(err);
        }
        return (pool.connect as (...a: unknown[]) => Promise<pg.PoolClient>)(...args);
      },
      query: (...args: unknown[]) => {
        if (offline) {
          const err = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:55695"), { code: "ECONNREFUSED" });
          return Promise.reject(err);
        }
        return (pool.query as (...a: unknown[]) => Promise<unknown>)(...args);
      },
    } as unknown as pg.Pool;

    const flakyApp = createApp({ pool: flakyPool, environment: "test", ai: { environment: "test" }, checkDatabase: () => flakyPool.query("select 1") });
    try {
      // Write while DB is offline -> MUST fail cleanly with 503 and NOT leak sensitive body
      const failedWrite = await flakyApp.inject({
        method: "POST",
        url: `${P}/entries`,
        payload: { room: "journal", kind: "page", title: `Offline ${tag}`, body: sensitivePayload },
      });
      expect(failedWrite.statusCode).toBe(503);
      expect(failedWrite.body).not.toContain(sensitivePayload);

      // DB recovers -> user explicitly retries once -> saved exactly once (zero duplicates)
      offline = false;
      const recoveredWrite = await flakyApp.inject({
        method: "POST",
        url: `${P}/entries`,
        payload: { room: "journal", kind: "page", title: `Offline ${tag}`, body: sensitivePayload },
      });
      expect(recoveredWrite.statusCode).toBe(201);

      const verify = await req<WorldPage<MindEntry>>("GET", `/entries?room=journal&q=${encodeURIComponent(`Offline ${tag}`)}`);
      expect(verify.items).toHaveLength(1);
    } finally {
      await flakyApp.close();
    }
  });
});
