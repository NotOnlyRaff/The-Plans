
import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import type { DecisionDossier } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { StrategicRecord } from "../../../../packages/contracts/strategy/strategic.js";
import { createApp } from "../../src/app.js";

const url = process.env.THE_PLAN_DECISION_TEST_DATABASE_URL;
describe.skipIf(!url)("Strategic Decision Lab · PostgreSQL audit", () => {
  it("conserva fonti, analisi, rischio e conclusione dopo reload; versiona e isola tutte le simulazioni", async () => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve audit.");
    const pool = new pg.Pool({ connectionString: url });
    const setup = () => createApp({ pool, environment: "test", ai: { environment: "demo" }, checkDatabase: () => pool.query("select 1") });
    const app = setup();
    const records: string[] = [], tasks: string[] = [];
    async function add<T>(kind: string, title: string, data: object) {
      const response = await app.inject({ method: "POST", url: "/strategic/records", payload: { kind, title, data } });
      expect(response.statusCode, response.body).toBe(201);
      const record = response.json<StrategicRecord<T>>();
      records.push(record.id);
      return record;
    }
    const from = "2042-03-04", to = "2042-03-08";
    try {
      const { rows } = await pool.query<{ id: string }>("insert into the_plan.tasks(title,estimated_minutes) values ('Dipendenza sintetica',90), ('Missione sintetica',20) returning id");
      tasks.push(...rows.map((row) => row.id));
      const [master, dependent] = tasks as [string, string];
      await pool.query("insert into the_plan.task_dependencies(task_id,dependency_id) values ($1,$2)", [dependent, master]);
      const time = { mode: "macro", grouping: "day", selection: { calendar: false, preferences: false, recurrences: false, seasonId: null },
        changes: [{ kind: "add", title: "Studio", category: "Studio", effect: "busy", start: from + "T10:00+01:00", end: from + "T11:00+01:00" },
          { kind: "add", title: "Disponibilità dichiarata", category: "Disponibilità", effect: "available", start: from + "T09:00+01:00", end: from + "T12:00+01:00" }],
        allocations: [], constraints: [] };
      const economy = { mode: "macro", grouping: "day", selection: { ledger: false, positions: false, accountIds: [] }, opening: 100000, reserveCents: 50000,
        changes: [{ kind: "add", title: "Costo ipotetico", direction: "expense", day: from, cadence: "once", amount: 20000 }], debts: [], links: [] };
      const strategy = { changes: [{ kind: "suspend", id: master }], links: [] };
      for (let mask = 1; mask <= 7; mask += 1) {
        const response = await app.inject({ method: "POST", url: "/strategic/simulate", payload: { from, to,
          temporalStudy: mask & 1 ? time : null, economicStudy: mask & 2 ? economy : null, strategicStudy: mask & 4 ? strategy : null } });
        expect(response.statusCode, response.body).toBe(200);
        const result = response.json();
        expect(Boolean(result.temporalAnalysis)).toBe(Boolean(mask & 1));
        expect(Boolean(result.economicAnalysis)).toBe(Boolean(mask & 2));
        expect(Boolean(result.strategicAnalysis)).toBe(Boolean(mask & 4));
        if (mask & 4) expect(result.strategicAnalysis.indirect).toMatchObject([{ entity: { id: dependent }, path: [master, dependent] }]);
      }
      const invalidPeriod = await app.inject({ method: "POST", url: "/strategic/simulate",
        payload: { from, to: "2044-03-04", temporalStudy: time, economicStudy: economy } });
      expect(invalidPeriod.statusCode).toBe(400);
      const a = await add("scenario", "Audit decisionale A", { from, to, temporalStudy: time, economicStudy: economy,
        strategicStudy: { ...strategy, links: [{ from: "time", change: 0, strategyChange: 0, explanation: "Relazione esplicita di prova" }] } });
      const b = await add("scenario", "Audit decisionale B", { from, to, economicStudy: { ...economy, opening: 30000 } });
      expect((await app.inject(`/strategic/impact/${a.id}/freshness`)).json()).toEqual({ changed: false });
      const journal = await add("decision", "Voce di diario sintetica", { date: from, decision: "Scelta registrata",
        context: "", reasons: "", alternatives: "", evidence: "", assumptions: "", risks: "", expected: "", observed: "", lessons: "" });
      const altA = randomUUID(), altB = randomUUID(), criterion = randomUUID(), risk = randomUUID();
      const dossierData = {
        scoring: true, conclusion: "Rivalutare alla prossima scadenza",
        alternatives: [{ id: altA, title: "A", scenario: a }, { id: altB, title: "B", scenario: b }], journal,
        criteria: [{ id: criterion, title: "Liquidità", kind: "quantitative", metric: "economic-minimum", weight: 1,
          low: 0, high: 1000, direction: "higher", required: { operator: "gte", value: 450 } }],
        risks: [{ id: risk, title: "Vincolo incerto", probability: { kind: "unknown" }, impact: "high", alternativeId: altB, contingency: "Rivalutare" }],
        steps: [{ id: randomUUID(), title: "Preparare", entityId: master }],
        conditions: [{ id: randomUUID(), title: "Soglia di allerta", source: "economic-minimum", operator: "lt", target: 450, alternativeId: altB, riskId: risk },
          { id: randomUUID(), title: "Dipendenza modificata", source: "source-changed", operator: "eq", target: true, alternativeId: altA }],
        sensitivity: { axis: "economic-opening", low: 40000, high: 120000, alternativeId: altA },
      };
      const preview = await app.inject({ method: "POST", url: "/strategic/decision-lab/evaluate", payload: dossierData });
      expect(preview.statusCode, preview.body).toBe(200);
      const data = preview.json<DecisionDossier>();
      expect(data.result.matrix).toMatchObject([{ score: 80, eligibility: "eligible" }, { score: null, eligibility: "blocked" }]);
      expect(data.result.sensitivity.map((item) => item.observed)).toEqual([800, 200, 1000]);
      const timeSensitivity = await app.inject({ method: "POST", url: "/strategic/decision-lab/evaluate", payload: {
        ...dossierData, sensitivity: { axis: "time-allocation", low: 10, high: 20, alternativeId: altA },
      } });
      expect(timeSensitivity.statusCode, timeSensitivity.body).toBe(200);
      expect(timeSensitivity.json<DecisionDossier>().result.sensitivity.map((item) => item.observed)).toEqual([120, 110, 100]);
      expect(data.result.conditions.map((item) => item.status)).toEqual(["met", "unmet"]);
      expect(data.result.path.duration).toBe(90);
      expect(data.risks[0]?.probability.kind).toBe("unknown");
      const dossier = await add<DecisionDossier>("dossier", "Audit strategico persistente", dossierData);
      const duplicate = await add<DecisionDossier>("dossier", "Copia indipendente", dossier.data);
      expect(duplicate.id).not.toBe(dossier.id);
      expect(duplicate.data.result.matrix).toEqual(dossier.data.result.matrix);
      const changeScenario = await app.inject({ method: "PATCH", url: `/strategic/records/${a.id}`, payload: { version: 1, title: "Titolo successivo" } });
      expect(changeScenario.statusCode).toBe(200);
      const again = await app.inject({ method: "POST", url: "/strategic/decision-lab/evaluate", payload: dossierData });
      expect(again.json<DecisionDossier>().result.conditions[1]?.status).toBe("met");
      expect(again.json<DecisionDossier>().result.scenarios[0]).toMatchObject({ version: 1, title: a.title });
      const badRef = await app.inject({ method: "POST", url: "/strategic/decision-lab/evaluate", payload: { ...dossierData, journal: a } });
      expect(badRef.statusCode).toBe(409);
      const archive = () => app.inject({ method: "PATCH", url: `/strategic/records/${dossier.id}`, payload: { version: 1, status: "archived" } });
      expect((await Promise.all([archive(), archive()])).map((response) => response.statusCode).sort()).toEqual([200, 409]);
      const history = await app.inject(`/strategic/records/${dossier.id}/history`);
      expect(history.json().map((entry: { version: number }) => entry.version)).toEqual([2, 1]);
      const pins = await pool.query("select dossier_version,source_version from the_plan.strategic_decision_sources where dossier_id=$1", [dossier.id]);
      expect(pins.rows).toHaveLength(6);
      expect(pins.rows.every((row) => row.source_version === 1)).toBe(true);
      const secondApp = setup();
      try {
        expect((await secondApp.inject(`/strategic/records/${dossier.id}`)).json()).toMatchObject({
          status: "archived", version: 2, data: { conclusion: dossierData.conclusion, result: { matrix: data.result.matrix } },
        });
        expect((await secondApp.inject({ url: `/strategic/records/${dossier.id}`, headers: { origin: "https://example.invalid" } })).statusCode).toBe(403);
      } finally { await secondApp.close(); }
      expect((await pool.query("select status from the_plan.tasks where id=$1", [master])).rows[0]).toEqual({ status: "TODO" });
      await pool.query("update the_plan.tasks set version=version+1 where id=$1", [master]);
      expect((await app.inject(`/strategic/impact/${a.id}/freshness`)).json()).toEqual({ changed: true });
    } finally {
      await app.close();
      await pool.query("delete from the_plan.strategic_decision_sources where dossier_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_revisions where record_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_records where id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.task_dependencies where task_id=any($1::uuid[])", [tasks]);
      await pool.query("delete from the_plan.tasks where id=any($1::uuid[])", [tasks]);
      await pool.end();
    }
  }, 20_000);
});
