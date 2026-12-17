import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import type { BriefcaseRecord } from "@the-plan/contracts/world-briefcase";
import { createApp } from "../../src/app.js";
import { defaultPermissions } from "../../src/ai/agency/permissions.js";
import { invokeTool } from "../../src/ai/agency/tools.js";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";

const database = process.env.THE_PLAN_BRIEFCASE_TEST_DATABASE_URL;

describe.skipIf(!database)("THE BRIEFCASE · contratti PostgreSQL e JARVIS", () => {
  it("versiona le schede, impedisce cicli e converte un'idea una volta sola", async () => {
    if (!/^\/audit(?:_briefcase)?$/u.test(new URL(database!).pathname)) throw new Error("Serve un database audit isolato.");
    const pool = new pg.Pool({ connectionString: database });
    const app = createApp({ pool, environment: "test", ai: { environment: "test" }, checkDatabase: () => pool.query("select 1") });
    const token = randomUUID();
    const taskTitle = `Missione audit ${token}`;
    const prefix = "/world/briefcase";
    const recordIds: string[] = [];
    let projectId: string | undefined;
    let accountId: string | undefined;
    let entryId: string | undefined;
    let connectionId: string | undefined;
    let proposalId: string | undefined;
    let taskId: string | undefined;
    async function add(kind: string, payload: object) {
      const result = await app.inject({ method: "POST", url: `${prefix}/records/${kind}`, payload });
      expect(result.statusCode, result.body).toBe(201);
      const record = result.json<BriefcaseRecord>();
      recordIds.push(record.id);
      return record;
    }
    try {
      const experience = await add("experience", { title: `Esperienza audit ${token}` });
      const parent = await add("skill", { title: `Competenza audit ${token}` });
      const child = await add("skill", { title: `Sottocompetenza audit ${token}`, prerequisiteId: parent.id });
      const progress = await add("progress", { title: `Risultato audit ${token}`, parentId: child.id, experienceId: experience.id });
      const cycle = await app.inject({ method: "PATCH", url: `${prefix}/record/${parent.id}`, payload: { parentId: child.id, expectedVersion: 1 } });
      expect(cycle.statusCode, cycle.body).toBe(400);
      const edits = await Promise.all(["A", "B"].map((body) => app.inject({ method: "PATCH", url: `${prefix}/record/${progress.id}`,
        payload: { body, expectedVersion: 1 } })));
      expect(edits.map((entry) => entry.statusCode).sort()).toEqual([200, 409]);
      expect(edits.find((entry) => entry.statusCode === 409)?.json().current.version).toBe(2);
      const log = await app.inject(`${prefix}/record/${progress.id}/history`);
      expect(log.json()[0].snapshot).toMatchObject({ version: 1, body: "", parentId: child.id });
      const found = await app.inject(`${prefix}/records/progress?q=${token}&experienceId=${experience.id}`);
      expect(found.json().items.map((item: BriefcaseRecord) => item.id)).toEqual([progress.id]);
      const invalid = await app.inject({ method: "POST", url: `${prefix}/records/knowledge`, payload: { title: "Link non valido", details: { url: "javascript:alert(0)" } } });
      expect(invalid.statusCode).toBe(400);

      const idea = await add("idea", { title: `Idea audit ${token}` });
      const conversion = { confirmed: true, expectedVersion: idea.version };
      const requests = await Promise.all([conversion, conversion].map((payload) => app.inject({ method: "POST", url: `${prefix}/ideas/${idea.id}/convert`, payload })));
      expect(requests.map((entry) => entry.statusCode)).toEqual([201, 201]);
      expect(requests[0]!.json().id).toBe(requests[1]!.json().id);
      projectId = requests[0]!.json().id;
      expect((await app.inject(`/worlds/lavoro/projects/${requests[0]!.json().id}`)).json().title).toBe(idea.title);

      const account = await app.inject({ method: "POST", url: "/economic/accounts", payload: { title: `Conto audit ${token}`, kind: "cash" } });
      expect(account.statusCode, account.body).toBe(201);
      accountId = account.json().id;
      const baseMovement = { title: `Canone audit ${token}`, state: "planned", day: "2041-08-03", cents: 850, category: "abbonamenti", accountId: account.json().id };
      const cost = await app.inject({ method: "POST", url: "/economic/entries", payload: { ...baseMovement, kind: "expense", cadence: "monthly" } });
      expect(cost.statusCode, cost.body).toBe(201);
      entryId = cost.json().id;
      const tool = await add("tool", { title: `Strumento audit ${token}`, economicEntryId: cost.json().id });
      expect((await app.inject(`${prefix}/record/${tool.id}`)).json().economicEntryId).toBe(cost.json().id);
      const badLink = await app.inject({ method: "PATCH", url: `${prefix}/record/${progress.id}`,
        payload: { economicEntryId: cost.json().id, expectedVersion: 2 } });
      expect(badLink.statusCode).toBe(400);
      const connection = await app.inject({ method: "POST", url: "/ai/connections", payload: { provider: "mock", label: `Audit Briefcase ${token}` } });
      expect(connection.statusCode, connection.body).toBe(201);
      connectionId = connection.json().id;
      const context = { pool, environment: "test" as const, conversationId: null, runId: null, connectionId: connection.json().id, signal: new AbortController().signal };
      const search = { kind: "progress", q: token };
      expect(await invokeTool({ ...context, permissions: new Set(["read.briefcase"]) }, "briefcase.search", search)).toMatchObject({ status: "denied" });
      const permissions = new Set(Object.keys(defaultPermissions("test")) as AgentPermissionKey[]);
      const foundByJarvis = await invokeTool({ ...context, permissions }, "briefcase.search", search);
      expect(foundByJarvis.status, foundByJarvis.message ?? "").toBe("completed");
      expect(foundByJarvis.categories).toContain("briefcase");
      const title = taskTitle;
      const prepared = await invokeTool({ ...context, permissions }, "proposals.briefcase", { title, rationale: "Collaudo isolato",
        operations: [{ op: "createMission", title, projectId: requests[0]!.json().id }] });
      expect(prepared.status, prepared.message ?? "").toBe("completed");
      const proposal = prepared.output!.proposal!;
      proposalId = proposal.id;
      expect((await pool.query("SELECT 1 FROM the_plan.tasks WHERE title = $1", [title])).rowCount).toBe(0);
      async function permission(granted: boolean) {
        const response = await app.inject({ method: "PUT", url: "/ai/agent/permissions", payload: {
          permission: "read.briefcase", granted, connectionId: context.connectionId,
        } });
        expect(response.statusCode, response.body).toBe(200);
      }
      const confirm = () => app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`,
        payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
      await permission(false);
      expect((await confirm()).statusCode).toBe(403);
      await permission(true);
      const confirmed = await confirm();
      expect(confirmed.statusCode, confirmed.body).toBe(200);
      expect((await pool.query("SELECT 1 FROM the_plan.tasks WHERE title = $1", [title])).rowCount).toBe(1);
    } finally {
      await app.close();
      const client = await pool.connect();
      let cleanupError: unknown;
      try {
        await client.query("BEGIN");
        const createdTask = await client.query<{ id: string }>("SELECT id FROM the_plan.tasks WHERE title=$1 AND project_id=$2", [taskTitle, projectId ?? null]);
        taskId = createdTask.rows[0]?.id;
        const projectProfiles = await client.query<{ id: string }>("SELECT id FROM the_plan.briefcase_records WHERE project_id=$1 AND kind='project-profile'", [projectId ?? null]);
        recordIds.push(...projectProfiles.rows.map((row) => row.id));
        await client.query("DELETE FROM the_plan.ai_proposals WHERE id=$1", [proposalId ?? null]);
        await client.query("DELETE FROM the_plan.ai_agent_permissions WHERE environment='test' AND connection_scope=$1", [connectionId ?? null]);
        await client.query("DELETE FROM the_plan.ai_connections WHERE id=$1", [connectionId ?? null]);
        await client.query("DELETE FROM the_plan.briefcase_revisions WHERE record_id=ANY($1::uuid[])", [recordIds]);
        await client.query("DELETE FROM the_plan.briefcase_records WHERE id=ANY($1::uuid[])", [recordIds]);
        await client.query("DELETE FROM the_plan.economic_entries WHERE id=$1", [entryId ?? null]);
        await client.query("DELETE FROM the_plan.economic_revisions WHERE record_id=ANY($1::uuid[])", [[accountId, entryId].filter(Boolean)]);
        await client.query("DELETE FROM the_plan.economic_accounts WHERE id=$1", [accountId ?? null]);
        await client.query("DELETE FROM the_plan.activity_log WHERE task_id=$1", [taskId ?? null]);
        await client.query("DELETE FROM the_plan.task_areas WHERE task_id=$1", [taskId ?? null]);
        await client.query("DELETE FROM the_plan.tasks WHERE id=$1", [taskId ?? null]);
        await client.query("DELETE FROM the_plan.project_areas WHERE project_id=$1", [projectId ?? null]);
        await client.query("DELETE FROM the_plan.projects WHERE id=$1", [projectId ?? null]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        cleanupError = error;
      } finally {
        client.release();
      }
      await pool.end();
      expect(cleanupError).toBeUndefined();
    }
  });
});
