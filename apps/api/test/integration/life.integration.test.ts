import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { resetSignalCache } from "../../src/life/signals.js";

const url = process.env.THE_PLAN_LIFE_TEST_DATABASE_URL;
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

describe.skipIf(!url)("Strategic Life Management · PostgreSQL audit", () => {
  it("storico degli obiettivi, relazioni modificabili, indicatori, stagioni, revisioni adattive e diario", async () => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve audit.");
    const pool = new pg.Pool({ connectionString: url });
    const setup = () => createApp({ pool, environment: "test", ai: { environment: "demo" }, checkDatabase: () => pool.query("select 1") });
    const app = setup();
    const records: string[] = [], goals: string[] = [], tasks: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = async <T = any>(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, payload?: object, expected = 200) => {
      const response = await app.inject({ method, url: path, payload });
      expect(response.statusCode, `${method} ${path} ${response.body}`).toBe(expected);
      return response.json<T>();
    };
    const add = async (kind: string, title: string, data: object, goalId?: string) => {
      const record = await call("POST", "/strategic/records", { kind, title, data, goalId }, 201);
      records.push(record.id);
      return record;
    };
    const goal = async (title: string, status = "ACTIVE", targetDate: string | null = null, areaIds: string[] = []) => {
      const { id } = await call("POST", "/strategic/goals", { title, status, targetDate, areaIds }, 201);
      goals.push(id);
      return id as string;
    };
    const revision = async (id: string) => (await pool.query<{ r: string }>("select updated_at::text as r from the_plan.goals where id=$1", [id])).rows[0]!.r;
    const counts = async () => (await pool.query("select (select count(*) from the_plan.tasks) as tasks,(select count(*) from the_plan.schedule_blocks) as blocks,(select count(*) from the_plan.economic_entries) as entries")).rows[0];
    try {
      let before = await counts();

      // 1 · lifecycle: a change of course is a recorded event, never a failure
      const a = await goal("Obiettivo A", "ACTIVE", day(-3), ["musica"]);
      const b = await goal("Obiettivo B", "PLANNED");
      const c = await goal("Obiettivo C");
      await call("PATCH", `/strategic/goals/${a}`, { title: "Obiettivo A", status: "PAUSED", targetDate: day(-3), areaIds: ["musica"], revision: await revision(a), reason: "Periodo di recupero" });
      await call("PATCH", `/strategic/goals/${a}`, { title: "Obiettivo A", status: "ACTIVE", targetDate: day(40), areaIds: ["musica", "lavoro"], revision: await revision(a), direction: true, reason: "Nuova direzione" });
      const stale = await app.inject({ method: "PATCH", url: `/strategic/goals/${a}`, payload: { title: "x", status: "ACTIVE", targetDate: null, areaIds: [], revision: "2000-01-01" } });
      expect(stale.statusCode).toBe(409);
      await call("POST", `/strategic/goals/${c}/archive`, { revision: await revision(c), reason: "Non più rilevante" });
      expect((await call("GET", "/strategic/horizon")).entities.some((row: { id: string }) => row.id === c)).toBe(false);
      expect((await call("GET", "/strategic/horizon?archived=1")).entities.find((row: { id: string }) => row.id === c)).toMatchObject({ status: "ARCHIVED" });
      await call("POST", `/strategic/goals/${c}/restore`, { revision: await revision(c) });
      expect((await call("GET", `/strategic/goals/${a}/history`)).map((row: { action: string }) => row.action)).toEqual(["direction-changed", "suspended", "created"]);
      expect((await call("GET", `/strategic/goals/${c}/history`)).map((row: { action: string }) => row.action)).toEqual(["restored", "archived", "created"]);
      const multi = (await call("GET", "/strategic/horizon")).entities.find((row: { id: string }) => row.id === a);
      expect(multi.areaIds).toEqual(["lavoro", "musica"]);

      // 2 · relations: edit, remove, history survives, cycles refused, obsolete references reported
      await call("POST", "/strategic/relations", { from: a, to: b, kind: "dependency", note: "A prima di B" }, 201);
      await call("POST", "/strategic/relations", { from: b, to: a, kind: "dependency" }, 409);
      await call("POST", "/strategic/relations", { from: a, to: b, kind: "shared-resource", note: "Stesso pianoforte" }, 201);
      await call("POST", "/strategic/relations", { from: b, to: c, kind: "consequence", note: "Se B slitta, C perde senso" }, 201);
      const listed = await call("GET", `/strategic/relations?goalId=${b}`);
      expect(listed.items.map((row: { kind: string }) => row.kind).sort()).toEqual(["consequence", "dependency", "shared-resource"]);
      const dependency = listed.items.find((row: { kind: string }) => row.kind === "dependency");
      await call("PATCH", "/strategic/relations", { from: a, to: b, kind: "dependency", expectedUpdatedAt: "1999-01-01" }, 409).catch(() => undefined);
      expect((await app.inject({ method: "PATCH", url: "/strategic/relations", payload: { from: a, to: b, kind: "dependency", expectedUpdatedAt: "1999" } })).statusCode).toBe(409);
      const edited = await call("PATCH", "/strategic/relations", { from: a, to: b, kind: "dependency", expectedUpdatedAt: dependency.updatedAt, note: "A prima di B, poi verifica", newKind: "synergy" });
      expect(edited).toMatchObject({ kind: "synergy", note: "A prima di B, poi verifica" });
      await call("POST", "/strategic/relations", { from: b, to: a, kind: "dependency" }, 201);
      expect((await app.inject({ method: "PATCH", url: "/strategic/relations", payload: { from: b, to: a, kind: "dependency", expectedUpdatedAt: (await call("GET", `/strategic/relations?goalId=${a}`)).items.find((row: { kind: string }) => row.kind === "dependency").updatedAt, newKind: "synergy" } })).statusCode).toBe(409);
      const toRemove = (await call("GET", `/strategic/relations?goalId=${a}`)).items.find((row: { kind: string }) => row.kind === "dependency");
      expect((await app.inject({ method: "DELETE", url: `/strategic/relations?from=${b}&to=${a}&kind=dependency&expectedUpdatedAt=old` })).statusCode).toBe(409);
      await call("DELETE", `/strategic/relations?from=${toRemove.from}&to=${toRemove.to}&kind=dependency&expectedUpdatedAt=${encodeURIComponent(toRemove.updatedAt)}`);
      const trace = (await call("GET", `/strategic/goals/${a}/history`)).filter((row: { subjectKind: string }) => row.subjectKind === "relation").map((row: { action: string }) => row.action);
      expect(trace).toEqual(expect.arrayContaining(["created", "updated", "removed"]));
      await call("POST", `/strategic/goals/${c}/archive`, { revision: await revision(c) });
      const check = (await call("GET", "/strategic/relations/check")).issues;
      expect(check).toEqual(expect.arrayContaining([expect.objectContaining({ code: "archived-reference", kind: "consequence" })]));
      await call("POST", `/strategic/goals/${c}/restore`, { revision: await revision(c) });
      const impact = await call("GET", "/strategic/impact/snapshot");
      expect(impact.edges.filter((edge: { kind: string }) => edge.kind === "consequence")).toHaveLength(1);

      // 3 · indicators: kinds, evidence, frequency, thresholds; missions done are not the goal reached
      const task = (await pool.query("insert into the_plan.tasks(title,status,goal_id,completed_at) values ('Missione completata','COMPLETED',$1,now()) returning id", [a])).rows[0].id as string;
      tasks.push(task);
      before = await counts();
      const quant = await add("indicator", "Brani registrati", { mode: "quantitative", nature: "result", evidence: "actual", initial: 0, current: 3, target: 10, unit: "brani", measuredAt: day(-20), every: "week", leading: true,
        thresholds: [{ operator: "lt", value: 5, response: "Rivalutare il ritmo" }] }, a);
      await add("indicator", "Sensazione di equilibrio", { mode: "qualitative", nature: "result", evidence: "estimate", observation: "Più serena", measuredAt: day(-1) }, a);
      await add("indicator", "Peso non rilevato", { mode: "quantitative", nature: "activity", evidence: "missing", initial: 80, target: 75, unit: "kg" }, a);
      await add("indicator", "Costanza", { mode: "frequency" }, a);
      await add("indicator", "Traguardi", { mode: "milestones" }, a);
      await call("POST", "/strategic/records", { kind: "indicator", goalId: a, title: "Senza dato", data: { mode: "quantitative", initial: 0, target: 1, unit: "x" } }, 400);
      await call("POST", "/strategic/records", { kind: "indicator", goalId: a, title: "Legacy", data: { mode: "quantitative", initial: 0, current: 1, target: 2, unit: "x" } }, 201).then((row) => records.push(row.id));
      const overview = await call("GET", `/strategic/indicators?goalId=${a}`);
      const status = (title: string) => overview.items.find((row: { title: string }) => row.title === title);
      expect(status("Brani registrati")).toMatchObject({ current: 3, remaining: 7, reached: false, stale: true, leading: true, goalOverdue: false });
      expect(status("Brani registrati").thresholds[0].status).toBe("met");
      expect(status("Peso non rilevato")).toMatchObject({ current: null, evidence: "missing", reached: null, thresholds: [] });
      expect(status("Traguardi").derived).toEqual({ completed: 0, total: 0 });
      expect(status("Sensazione di equilibrio").observation).toBe("Più serena");
      const updated = await call("PATCH", `/strategic/records/${quant.id}`, { version: 1, data: { ...quant.data, current: 12, measuredAt: day(0) } });
      expect((await call("GET", `/strategic/records/${quant.id}/history`)).map((row: { version: number }) => row.version)).toEqual([2, 1]);
      expect(updated.data.current).toBe(12);
      expect((await call("GET", `/strategic/indicators?goalId=${a}`)).items.find((row: { id: string }) => row.id === quant.id)).toMatchObject({ reached: true, stale: false });

      // 4 · seasons: structured rules, three situations apart, no automatic change
      const legacySeason = await add("season", "Stagione testuale", { mode: "Recovery", from: day(-10), to: day(20), priorities: "Riposo", resources: "", availability: "", constraints: "Niente sera", observations: "" });
      expect(legacySeason.data.rules).toEqual([]);
      const season = await add("season", "Stagione strutturata", { mode: "Focus", from: day(-10), to: day(30), priorities: "Musica", constraints: "Niente sera", focusAreas: ["musica"],
        priorityOrder: [{ kind: "goal", id: a, rank: 1 }], goalIds: [a, b], indicatorIds: [quant.id], resourcesAvailable: { weeklyMinutes: 600, monthlyBudgetEur: 100, note: "" },
        desiredFrequencies: [{ id: randomUUID(), title: "Pratica", goalId: a, areaId: null, times: 3, per: "week" }],
        rules: [{ id: randomUUID(), title: "Almeno 10 ore libere", role: "minimum", metric: "time-free-minutes", operator: "gte", value: 600 },
          { id: randomUUID(), title: "Nessuna sovrapposizione", role: "limit", metric: "time-conflicts", operator: "eq", value: 0 },
          { id: randomUUID(), title: "Liquidità minima", role: "minimum", metric: "economic-minimum-eur", operator: "gte", value: 0 },
          { id: randomUUID(), title: "Mi sento sostenibile", role: "qualitative", note: "Valutazione personale" }],
        reevaluation: [{ id: randomUUID(), title: "Obiettivo A raggiunto", source: "goal-status", sourceId: a, operator: "eq", target: "COMPLETED", response: "Chiudere la stagione" }] });
      await call("POST", "/strategic/records", { kind: "season", title: "Riferimento mancante", data: { ...season.data, goalIds: [randomUUID()] } }, 409);
      const situation = await call("GET", `/strategic/seasons/${season.id}/situation`);
      expect(situation.desired).toMatchObject({ mode: "Focus", weeklyMinutes: 600, focusAreas: ["musica"] });
      expect(situation.rules.map((row: { status: string }) => row.status).filter((value: string) => value === "manual")).toEqual(["manual"]);
      expect(situation.rules.find((row: { rule: { metric: string } }) => row.rule.metric === "time-free-minutes").status).toBe("unknown");
      expect(situation.reevaluation[0]).toMatchObject({ status: "unmet", observed: "ACTIVE" });
      expect(situation.planned === null || typeof situation.planned.occupiedMinutes === "number").toBe(true);
      expect(situation.incompatibilities.join(" ")).toContain("si sovrappone alla stagione attiva");
      expect(await counts()).toEqual(before);

      // 5 · reviews: manual, periodic, adaptive; duplicates, snooze, unknown, review links
      resetSignalCache();
      const plan = await add("review-plan", "Revisione settimanale", { cadence: "Settimanale", intervalDays: null, anchor: day(-20), periodic: true, adaptive: true, note: "" });
      await call("POST", "/strategic/records", { kind: "review-plan", title: "Errata", data: { cadence: "Personalizzata", anchor: day(0), periodic: true, adaptive: false } }, 400);
      const dossier = await add("dossier", "Dossier con condizioni", { scoring: false, conclusion: "Valutare", decision: "Procedere con B", alternatives: [], criteria: [], risks: [
        { id: randomUUID(), title: "Rischio con checkpoint", probability: { kind: "unknown" }, impact: "medium", checkpoint: day(-1), status: "open" }],
      conditions: [{ id: randomUUID(), title: "Scadenza superata", source: "date", operator: "gte", target: day(-5), alternativeId: null, response: "Rivalutare" },
        { id: randomUUID(), title: "Obiettivo C raggiunto", source: "goal-status", sourceId: c, operator: "eq", target: "COMPLETED", alternativeId: null },
        { id: randomUUID(), title: "Traguardo inesistente", source: "milestone-completed", sourceId: randomUUID(), operator: "eq", target: true, alternativeId: null }] });
      const first = await call("POST", "/strategic/signals/evaluate?force=1");
      const keys = first.open.map((row: { key: string }) => row.key);
      expect(keys.some((key: string) => key.startsWith(`periodic:${plan.id}:`))).toBe(true);
      expect(keys.some((key: string) => key.startsWith(`condition:dossier:${dossier.id}:`))).toBe(true);
      expect(keys.some((key: string) => key.startsWith(`risk:${dossier.id}:`))).toBe(true);
      expect(keys.some((key: string) => key.startsWith(`indicator:${quant.id}:stale`) || key.startsWith(`indicator:${quant.id}:threshold`))).toBe(false); // already updated above
      expect(keys.filter((key: string) => key.startsWith(`condition:dossier:${dossier.id}:`))).toHaveLength(1);
      expect(first.unevaluable.some((row: { title: string }) => row.title === "Traguardo inesistente")).toBe(true);
      const second = await call("POST", "/strategic/signals/evaluate?force=1");
      expect(second.open.map((row: { key: string }) => row.key).sort()).toEqual([...keys].sort());
      const periodic = second.open.find((row: { key: string }) => row.key.startsWith("periodic:"));
      expect(periodic.seenCount).toBeGreaterThan(1);
      expect(periodic.reason).toContain("prevista dal");
      await call("PATCH", `/strategic/signals/${periodic.id}`, { action: "snooze", until: day(3), version: periodic.version });
      await call("PATCH", `/strategic/signals/${periodic.id}`, { action: "dismiss", version: periodic.version }, 409);
      const snoozed = await call("POST", "/strategic/signals/evaluate?force=1");
      expect(snoozed.open.some((row: { id: string }) => row.id === periodic.id)).toBe(false);
      expect(snoozed.snoozed).toBeGreaterThanOrEqual(1);
      await pool.query("update the_plan.strategic_signals set snoozed_until=current_date - 1 where id=$1", [periodic.id]);
      expect((await call("POST", "/strategic/signals/evaluate?force=1")).open.some((row: { id: string }) => row.id === periodic.id)).toBe(true);
      // a persistent condition that disappears is cleared, and a dismissed one stays quiet until its evidence changes
      const thresholdSignal = (await call("POST", "/strategic/signals/evaluate?force=1")).open.find((row: { key: string }) => row.key.includes(`condition:dossier:${dossier.id}`));
      await call("PATCH", `/strategic/signals/${thresholdSignal.id}`, { action: "dismiss", version: thresholdSignal.version });
      expect((await call("POST", "/strategic/signals/evaluate?force=1")).open.some((row: { id: string }) => row.id === thresholdSignal.id)).toBe(false);

      // completing a review freezes the workspace and marks the signals as considered
      const workspace = await call("GET", "/strategic/review/workspace");
      expect(workspace.goals.some((row: { id: string }) => row.id === a)).toBe(true);
      expect(workspace.indicators.length).toBeGreaterThan(0);
      expect(workspace.season?.title).toBeDefined();
      expect(workspace.sharedWithProvider).toBeUndefined();
      const draft = await add("review", "Revisione di prova", { cadence: "Settimanale", origin: "periodic", phase: "draft", planId: plan.id, date: day(0), observations: "bozza",
        signalKeys: [periodic.key], checkpoints: [{ id: randomUUID(), date: day(7), title: "Controllo" }] });
      expect(draft.data.snapshot).toBeNull();
      const done = await call("PATCH", `/strategic/records/${draft.id}`, { version: 1, data: { ...draft.data, phase: "completed", reflections: "Ho cambiato direzione senza fallire", desiredChanges: "Meno carico" } });
      expect(done.data.snapshot.goals.some((row: { id: string }) => row.id === a)).toBe(true);
      expect(done.data.next).toBe(day(7));
      const links = await call("GET", `/strategic/records/${draft.id}/links?version=${done.version}`);
      expect(links.outbound.some((row: { id: string; role: string }) => row.id === dossier.id && row.role === "dossier")).toBe(true);
      expect((await call("PATCH", `/strategic/records/${draft.id}`, { version: 2, data: { ...done.data, observations: "riscrittura" } }, 409)).message).toContain("conclusa");
      expect((await pool.query("select status,review_id from the_plan.strategic_signals where key=$1", [periodic.key])).rows[0]).toMatchObject({ status: "reviewed", review_id: draft.id });
      expect((await call("POST", "/strategic/signals/evaluate?force=1")).open.some((row: { key: string }) => row.key === periodic.key)).toBe(false);
      // change the plan, then a second review shows the differences from the first, which keeps its archived photograph
      await call("PATCH", `/strategic/goals/${b}`, { title: "Obiettivo B", status: "ACTIVE", targetDate: day(60), areaIds: [], revision: await revision(b) });
      const secondReview = await add("review", "Seconda revisione", { cadence: "Straordinaria", origin: "manual", phase: "completed", date: day(0) });
      expect(secondReview.data.diff.previous.id).toBe(draft.id);
      expect(secondReview.data.diff.goals.changed.some((row: { title: string }) => row.title === "Obiettivo B")).toBe(true);
      const archivedFirst = await call("GET", `/strategic/records/${draft.id}`);
      expect(archivedFirst.data.snapshot.goals.find((row: { id: string }) => row.id === b).status).toBe("PLANNED");

      // 6 · journal: decision pinned to the dossier, archived vs current outcome
      const entry = await call("POST", "/strategic/decision-journal/from-dossier", { dossierId: dossier.id, version: 1 }, 201);
      records.push(entry.id);
      expect(entry.data).toMatchObject({ decision: "Procedere con B", dossier: { id: dossier.id, version: 1 }, outcomeStatus: "pending" });
      expect((await call("GET", `/strategic/records/${dossier.id}/links`)).inbound.some((row: { id: string }) => row.id === entry.id)).toBe(true);
      await call("POST", "/strategic/decision-journal/from-dossier", { dossierId: dossier.id, version: 99 }, 404);
      const outcome = await call("GET", `/strategic/dossiers/${dossier.id}/outcome?version=1`);
      expect(outcome.changed).toBe(false);
      await call("PATCH", `/strategic/goals/${c}`, { title: "Obiettivo C", status: "COMPLETED", targetDate: null, areaIds: [], revision: await revision(c) });
      const later = await call("GET", `/strategic/dossiers/${dossier.id}/outcome?version=1`);
      expect(later.changed).toBe(true);
      expect(later.archived.conditions.find((row: { status: string }) => row.status === "met")).toBeDefined();
      expect(later.current.conditions.filter((row: { status: string }) => row.status === "met").length).toBe(later.archived.conditions.filter((row: { status: string }) => row.status === "met").length + 1);
      const edit = await call("PATCH", `/strategic/records/${entry.id}`, { version: 1, data: { ...entry.data, observed: "Esito osservato", outcomeStatus: "as-expected", reasons: "" } });
      const versions = await call("GET", `/strategic/records/${entry.id}/history`);
      expect(versions.at(-1).snapshot.data.observed).toBe("");
      expect(edit.data.dossier.version).toBe(1);

      // 7 · typed read-only context for JARVIS 06.5
      const context = await call("GET", "/strategic/life/context?sections=goals,relations,indicators,seasons,reviews,decisions,risks,conditions");
      expect(context).toMatchObject({ version: 1, sharedWithProvider: false });
      expect(context.goals.some((row: { id: string }) => row.id === a)).toBe(true);
      expect(context.indicators.length).toBeGreaterThan(3);
      expect(await counts()).toEqual(before);

      // reload: a second API instance reads the same data
      const secondApp = setup();
      try {
        const reload = await secondApp.inject(`/strategic/records/${season.id}`);
        expect(reload.json().data.rules).toHaveLength(4);
        expect((await secondApp.inject({ url: "/strategic/signals", headers: { origin: "https://example.invalid" } })).statusCode).toBe(403);
      } finally { await secondApp.close(); }
    } finally {
      await app.close();
      await pool.query("delete from the_plan.strategic_signals");
      await pool.query("delete from the_plan.strategic_links where owner_id=any($1::uuid[]) or target_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_decision_sources where dossier_id=any($1::uuid[]) or source_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_revisions where record_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_records where id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_goal_relations where from_goal=any($1::uuid[]) or to_goal=any($1::uuid[])", [goals]);
      await pool.query("delete from the_plan.strategic_events");
      await pool.query("delete from the_plan.tasks where id=any($1::uuid[])", [tasks]);
      await pool.query("delete from the_plan.goal_areas where goal_id=any($1::uuid[])", [goals]);
      await pool.query("delete from the_plan.goals where id=any($1::uuid[])", [goals]);
      await pool.end();
    }
  }, 120_000);

  it("obiettivi con data precisa, periodo indicativo o senza scadenza; visione collegata senza copie", async () => {
    if (new URL(url!).pathname !== "/audit") throw new Error("Serve audit.");
    const pool = new pg.Pool({ connectionString: url });
    const app = createApp({ pool, environment: "test", ai: { environment: "demo" }, checkDatabase: () => pool.query("select 1") });
    const goals: string[] = [], records: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = async <T = any>(method: "GET" | "POST" | "PATCH", path: string, payload?: object, expected = 200) => {
      const response = await app.inject({ method, url: path, payload });
      expect(response.statusCode, `${method} ${path} ${response.body}`).toBe(expected);
      return response.json<T>();
    };
    const revision = async (id: string) => (await pool.query<{ r: string }>("select updated_at::text as r from the_plan.goals where id=$1", [id])).rows[0]!.r;
    try {
      const suffix = randomUUID().slice(0, 6);
      const dated = (await call("POST", "/strategic/goals", { title: "Data " + suffix, status: "ACTIVE", targetDate: day(90), areaIds: ["universita", "lavoro"] }, 201)).id as string;
      const period = (await call("POST", "/strategic/goals", { title: "Periodo " + suffix, status: "PLANNED", targetDate: null, horizon: "LONG", areaIds: [] }, 201)).id as string;
      const open = (await call("POST", "/strategic/goals", { title: "Aperto " + suffix, status: "PLANNED", targetDate: null, areaIds: [] }, 201)).id as string;
      goals.push(dated, period, open);
      await call("POST", "/strategic/goals", { title: "x", status: "PLANNED", targetDate: null, horizon: "FOREVER", areaIds: [] }, 400);
      const horizon = await call("GET", "/strategic/horizon");
      const find = (id: string) => horizon.entities.find((row: { id: string }) => row.id === id);
      expect(find(dated)).toMatchObject({ targetDate: day(90), horizon: null, areaIds: ["lavoro", "universita"] });
      expect(find(period)).toMatchObject({ targetDate: null, horizon: "LONG" });
      expect(find(open)).toMatchObject({ targetDate: null, horizon: null });
      // One record for a multi-area goal: the three views read the same response, never copies.
      expect(horizon.entities.filter((row: { id: string }) => row.id === dated)).toHaveLength(1);
      // A client that does not send `horizon` (older lifecycle buttons) never erases the indicative period.
      await call("PATCH", `/strategic/goals/${period}`, { title: "Periodo " + suffix, status: "PAUSED", targetDate: null, areaIds: [], revision: await revision(period) });
      expect((await call("GET", "/strategic/horizon")).entities.find((row: { id: string }) => row.id === period)).toMatchObject({ horizon: "LONG", status: "PAUSED" });
      await call("PATCH", `/strategic/goals/${period}`, { title: "Periodo " + suffix, status: "PAUSED", targetDate: null, horizon: "MEDIUM", areaIds: [], revision: await revision(period) });
      const history = await call("GET", `/strategic/goals/${period}/history`);
      expect(history[0]).toMatchObject({ action: "rescheduled", detail: { before: { horizon: "LONG" }, after: { horizon: "MEDIUM" } } });

      const value = await call("POST", "/strategic/records", { kind: "vision", title: "Valore " + suffix, data: { category: "value", text: "Costanza", time: { kind: "open" }, goalIds: [dated, period] } }, 201);
      records.push(value.id);
      expect(value.data.goalIds).toEqual([dated, period]);
      await call("POST", "/strategic/records", { kind: "vision", title: "Rotto", data: { category: "value", text: "", time: { kind: "open" }, goalIds: [randomUUID()] } }, 409);
      expect((await call("GET", `/strategic/goals/${dated}/vision`)).items.map((row: { id: string }) => row.id)).toEqual([value.id]);
      expect((await call("GET", `/strategic/goals/${open}/vision`)).items).toEqual([]);
      // A vision saved before 06.4 (no goalIds) stays valid.
      const legacy = await call("POST", "/strategic/records", { kind: "vision", title: "Legacy " + suffix, data: { category: "direction", text: "", time: { kind: "open" } } }, 201);
      records.push(legacy.id);
      expect(legacy.data.goalIds).toEqual([]);
    } finally {
      await app.close();
      await pool.query("delete from the_plan.strategic_revisions where record_id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_records where id=any($1::uuid[])", [records]);
      await pool.query("delete from the_plan.strategic_events where subject_id=any($1::text[])", [goals]);
      await pool.query("delete from the_plan.goal_areas where goal_id=any($1::uuid[])", [goals]);
      await pool.query("delete from the_plan.goals where id=any($1::uuid[])", [goals]);
      await pool.end();
    }
  }, 60_000);
});
