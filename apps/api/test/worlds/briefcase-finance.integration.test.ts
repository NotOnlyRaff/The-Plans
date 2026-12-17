import pg from "pg";
import { describe, expect, it } from "vitest";
import type { BriefcaseMovement } from "@the-plan/contracts/briefcase-finance";
import { createApp } from "../../src/app.js";

const database = process.env.THE_PLAN_BRIEFCASE_TEST_DATABASE_URL;
describe.skipIf(!database)("Briefcase finance · PostgreSQL audit", () => {
  it("persiste entrate, attribuzioni, revisioni e riconciliazioni nel registro canonico", async () => {
    if (!/^\/audit(?:_briefcase(?:_[a-z0-9]+)*)?$/u.test(new URL(database!).pathname)) throw new Error("Serve una banca dati audit isolata.");
    const pool = new pg.Pool({ connectionString: database });
    const app = createApp({ pool, environment: "test", ai: { environment: "demo" }, checkDatabase: () => pool.query("select 1") });
    const tracked: string[] = [];
    const projects: string[] = [];
    let accountId: string | undefined;
    let experienceId: string | undefined;
    const day = "2042-06-05";
    const search = "?from=2042-06-01&to=2042-06-30";
    const api = "/world/briefcase/finance/";
    try {
      const { rows: accounts } = await pool.query<{ id: string }>("insert into the_plan.economic_accounts(title,kind) values ('Audit','cash') returning id");
      accountId = accounts[0]!.id;
      const { rows: experiences } = await pool.query<{ id: string }>(`insert into the_plan.briefcase_records(kind,title,details)
        values ('experience','Audit esperienza','{"company":"Audit Finance"}') returning id`);
      experienceId = experiences[0]!.id;
      const { rows } = await pool.query<{ id: string }>("insert into the_plan.projects(title) values ('Audit A'), ('Audit B') returning id");
      projects.push(...rows.map((row) => row.id));
      await pool.query("insert into the_plan.project_areas(project_id,area_id) select unnest($1::uuid[]),'lavoro'", [projects]);
      async function create(scope: string, value: object) {
        const reply = await app.inject({ method: "POST", url: api + scope + "/movements", payload: value });
        expect(reply.statusCode, reply.body).toBe(201);
        const moved = reply.json<BriefcaseMovement>();
        tracked.push(moved.id);
        return moved;
      }
      const core = { kind: "income", state: "actual", title: "Movimento audit", day, accountId, category: "vendite", cents: 2000 };
      const salary = await create("career", { experienceId, grossCents: 33003,
        movement: { ...core, category: "stipendio", cents: 25011 } });
      await create("career", { experienceId, movement: { ...core, kind: "expense", category: "formazione", cents: 111 } });
      const career = await app.inject(api + "career" + search + "&company=Audit%20Finance");
      expect(career.statusCode, career.body).toBe(200);
      expect(career.json().totals).toMatchObject({ actualIncome: 25011, actualExpense: 111, grossCents: 33003, cashBalance: 24900 });
      expect((await app.inject(api + "career" + search + "&company=Altro")).json().totals.actualIncome).toBe(0);
      const { rows: history } = await pool.query("select snapshot from the_plan.economic_revisions where record_id=$1", [salary.id]);
      expect(history[0]?.snapshot.briefcase.career.grossCents).toBe(33003);

      const splitValue = { movement: { ...core, kind: "expense", category: "software", cents: 3000 },
        allocations: [{ projectId: projects[0], cents: 2000 }, { projectId: projects[1], cents: 1000 }] };
      const split = await create("project", splitValue);
      const invalid = await app.inject({ method: "PATCH", url: api + "project/movements/" + split.id,
        payload: { ...splitValue, version: split.version, movement: { ...splitValue.movement, cents: 4000 } } });
      expect(invalid.statusCode, invalid.body).toBe(400);
      const illegalCanonical = await app.inject({ method: "PATCH", url: "/economic/entries/" + split.id,
        payload: { ...split, cents: 4000 } });
      expect(illegalCanonical.statusCode, illegalCanonical.body).toBe(409);

      const plan = await create("project", { projectId: projects[0], movement: { ...core, state: "planned", cents: 4000 } });
      await create("project", { projectId: projects[0], movement: { ...core, cents: 5000, sourceId: plan.id, occurrenceDay: day } });
      for (const [target, expected] of [["", 3000], [projects[0], 2000], [projects[1], 1000]]) {
        const query = target ? "&targetId=" + target : "";
        const result = await app.inject(api + "project" + search + query);
        expect(result.statusCode, result.body).toBe(200);
        expect(result.json().totals).toMatchObject({ actualExpense: expected, plannedIncome: 0,
          actualIncome: target === projects[1] ? 0 : 5000 });
      }
    } finally {
      await app.close();
      await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[]) and source_id is not null", [tracked]);
      await pool.query("delete from the_plan.economic_entries where id=any($1::uuid[])", [tracked]);
      await pool.query("delete from the_plan.economic_revisions where record_id=any($1::uuid[])", [tracked]);
      await pool.query("delete from the_plan.economic_accounts where id=$1", [accountId ?? null]);
      await pool.query("delete from the_plan.briefcase_records where id=$1", [experienceId ?? null]);
      await pool.query("delete from the_plan.project_areas where project_id=any($1::uuid[])", [projects]);
      await pool.query("delete from the_plan.projects where id=any($1::uuid[])", [projects]);
      await pool.end();
    }
  });
});
