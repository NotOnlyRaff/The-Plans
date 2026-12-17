import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { romeDate } from "../../src/mission/recurrence.js";

const databaseUrl = process.env.THE_PLAN_TEST_DATABASE_URL;
type Method = "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
type Json = Record<string, unknown> & { id: string; version: number };
type Occurrence = { key: string; scheduledDate: string | null; scheduledTime: string | null; status: string; notes: string | null; version: number };

function shift(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Sprint 03.4.3 · Recurrence & Data Integrity: version control on secondary editors, whole-series edits,
// completion of the auto-completion rule, dependencies inside a hierarchy.
describe("Recurrence & Data Integrity · PostgreSQL isolato", () => {
  if (!databaseUrl) {
    it.skip("richiede THE_PLAN_TEST_DATABASE_URL", () => {});
    return;
  }

  async function harness() {
    const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2500 });
    const app = createApp({ checkDatabase: () => pool.query("select 1"), pool });
    const suite = randomUUID().slice(0, 8);
    const created: string[] = [];
    const call = (method: Method, url: string, payload?: object) => app.inject({ method, url, payload });
    async function ok(method: Method, url: string, payload?: object) {
      const response = await call(method, url, payload);
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBeLessThan(300);
      return response.statusCode === 204 ? undefined as unknown as Json : response.json() as Json;
    }
    async function make(title: string, extra: object = {}) {
      const task = await ok("POST", "/tasks", { title: `${title} ${suite}`, areaId: "lavoro", ...extra });
      created.push(task.id);
      return task;
    }
    async function close() {
      for (const id of created.reverse()) await app.inject({ method: "DELETE", url: `/tasks/${id}?scope=branch` });
      await app.close();
      await pool.end();
    }
    return { pool, call, ok, make, close };
  }

  it("rifiuta le modifiche partite da una versione superata su checklist, dipendenze, Mission Tree e ricorrenze", async () => {
    const { call, ok, make, close } = await harness();
    try {
      const task = await make("Versioni");
      // Checklist: the item version travels with the change; a stale one writes nothing.
      const item = await ok("POST", `/tasks/${task.id}/checklist`, { text: "Voce" });
      const first = (await ok("GET", `/tasks/${task.id}`)).checklist as Json[];
      expect(first[0]).toMatchObject({ id: item.id, version: 1 });
      expect(await ok("PATCH", `/tasks/${task.id}/checklist/${item.id}`, { completed: true, version: 1 })).toMatchObject({ version: 2 });
      const stale = await call("PATCH", `/tasks/${task.id}/checklist/${item.id}`, { text: "Bozza vecchia", version: 1 });
      expect(stale.statusCode).toBe(409);
      expect(stale.json()).toMatchObject({ code: "VERSION", current: { version: 2, text: "Voce" } });
      expect((await call("DELETE", `/tasks/${task.id}/checklist/${item.id}?version=1`)).statusCode).toBe(409);
      expect((await call("POST", `/tasks/${task.id}/checklist/${item.id}/promote?version=1`)).statusCode).toBe(409);
      expect(((await ok("GET", `/tasks/${task.id}`)).checklist as Json[])[0]).toMatchObject({ text: "Voce", version: 2 });
      // Two saves from the same version at the same moment: exactly one is written.
      const race = await Promise.all([
        call("PATCH", `/tasks/${task.id}/checklist/${item.id}`, { text: "Scheda A", version: 2 }),
        call("PATCH", `/tasks/${task.id}/checklist/${item.id}`, { text: "Scheda B", version: 2 }),
      ]);
      expect(race.map((response) => response.statusCode).sort()).toEqual([200, 409]);
      const parallel = await Promise.all([
        call("PATCH", `/tasks/${task.id}`, { title: `A ${task.id}`, version: task.version }),
        call("PATCH", `/tasks/${task.id}`, { title: `B ${task.id}`, version: task.version }),
      ]);
      expect(parallel.map((response) => response.statusCode).sort()).toEqual([200, 409]);

      // Dependencies: token of the mission whose panel shows them; the mission version does not move.
      const other = await make("Prerequisito");
      const third = await make("Terzo");
      const before = await ok("GET", `/tasks/${task.id}`);
      const token = before.dependenciesToken as string;
      await ok("PUT", `/tasks/${task.id}/dependencies/${other.id}?for=${task.id}&token=${token}`);
      const late = await call("PUT", `/tasks/${task.id}/dependencies/${third.id}?for=${task.id}&token=${token}`);
      expect(late.statusCode).toBe(409);
      expect(late.json().code).toBe("VERSION");
      const after = await ok("GET", `/tasks/${task.id}`);
      expect((after.blocking as Json[]).map((entry) => entry.id)).toEqual([other.id]);
      expect(after.version).toBe(before.version);
      // From the "blocks" list of the prerequisite: the token of the prerequisite is checked.
      expect((await call("DELETE", `/tasks/${task.id}/dependencies/${other.id}?for=${other.id}&token=${token}`)).statusCode).toBe(409);
      await ok("DELETE", `/tasks/${task.id}/dependencies/${other.id}?for=${other.id}&token=${(await ok("GET", `/tasks/${other.id}`)).dependenciesToken}`);

      // Mission Tree: rows carry the version; inline completion with a stale version is refused.
      const child = await make("Figlio albero", { parentId: task.id });
      const tree = (await ok("GET", `/tasks/${task.id}/tree`)) as unknown as Json[];
      const row = tree.find((entry) => entry.id === child.id)!;
      expect(row.version).toBe(child.version);
      await ok("PATCH", `/tasks/${child.id}`, { priority: "HIGH", version: row.version });
      expect((await call("PATCH", `/tasks/${child.id}`, { sortOrder: 4, version: row.version })).statusCode).toBe(409);
      expect((await call("POST", `/tasks/${child.id}/complete`, { descendantIds: [], version: row.version })).statusCode).toBe(409);
      expect((await ok("GET", `/tasks/${child.id}`)).status).toBe("TODO");

      // Recurrence rule and single occurrence.
      const today = romeDate(new Date());
      const created = await ok("PUT", `/tasks/${third.id}/recurrence`, { kind: "daily", anchorDate: today, expectedVersion: null });
      expect(created).toMatchObject({ version: 1, effectiveFrom: null });
      expect((await call("PUT", `/tasks/${third.id}/recurrence`, { kind: "daily", anchorDate: today, interval: 2, expectedVersion: null })).statusCode).toBe(409);
      expect((await call("DELETE", `/tasks/${third.id}/recurrence?version=7`)).statusCode).toBe(409);
      const occurrence = await ok("PATCH", `/tasks/${third.id}/occurrences/${today}`, { notes: "prima", expectedVersion: 0 });
      expect((occurrence.occurrence as Occurrence).version).toBe(1);
      const staleOccurrence = await call("PATCH", `/tasks/${third.id}/occurrences/${today}`, { status: "completed", expectedVersion: 0 });
      expect(staleOccurrence.statusCode).toBe(409);
      expect(staleOccurrence.json().occurrence).toMatchObject({ notes: "prima", status: "pending" });
      // Editing one occurrence never changes the series rule.
      expect((await ok("GET", `/tasks/${third.id}/recurrence`)).version).toBe(1);
    } finally { await close(); }
  });

  it("modifica l'intera serie: storico intatto, nessun duplicato, scelta esplicita sulle occorrenze incompatibili", async () => {
    const { pool, call, ok, make, close } = await harness();
    try {
      const task = await make("Serie");
      const today = romeDate(new Date());
      const day = (offset: number) => shift(today, offset);
      const occurrences = async (from: number, to: number) =>
        (await ok("GET", `/tasks/${task.id}/occurrences?from=${day(from)}&to=${day(to)}`)).occurrences as unknown as Occurrence[];
      const patch = (offset: number, body: object) => ok("PATCH", `/tasks/${task.id}/occurrences/${day(offset)}`, body);

      await ok("PUT", `/tasks/${task.id}/recurrence`, { kind: "daily", anchorDate: day(-10), time: "08:00" });
      await patch(-5, { status: "completed" });
      await patch(-2, { status: "completed" });
      await patch(1, { status: "completed" }); // completed in advance: history, never asked about
      await patch(3, { notes: "portare documenti" }); // hand-made change, incompatible with the new rule
      await patch(4, { notes: "compatibile" }); // still generated by the new rule
      await patch(5, { scheduledDate: day(8), scheduledTime: "10:00" }); // moved, incompatible
      await patch(7, { status: "completed" });
      await patch(7, { status: "pending" }); // a stored row that carries nothing
      const rule = await ok("GET", `/tasks/${task.id}/recurrence`);

      // Every other day from the same anchor: offsets -10, -8, …, 0, 2, 4 … stay; 1, 3, 5, 7 are no longer generated.
      const edit = { kind: "daily", anchorDate: day(-10), interval: 2, time: "09:00", expectedVersion: rule.version };
      const refused = await call("PUT", `/tasks/${task.id}/recurrence`, edit);
      expect(refused.statusCode).toBe(409);
      expect(refused.json().code).toBe("OCCURRENCE_CHOICE");
      expect((refused.json().occurrences as Occurrence[]).map((entry) => entry.key)).toEqual([day(3), day(5)]);
      expect((await ok("GET", `/tasks/${task.id}/recurrence`)).version).toBe(rule.version); // nothing written

      const saved = await ok("PUT", `/tasks/${task.id}/recurrence`, { ...edit, resolutions: { [day(3)]: "keep", [day(5)]: "retire" } });
      expect(saved).toMatchObject({ version: (rule.version as number) + 1, effectiveFrom: today });

      const list = await occurrences(-10, 10);
      const keys = list.map((entry) => entry.key);
      expect(new Set(keys).size).toBe(keys.length);
      // Past days keep the rule that generated them, with their 08:00 time and their completions.
      expect(list.filter((entry) => entry.key < today).map((entry) => entry.key)).toEqual(Array.from({ length: 10 }, (_, index) => day(index - 10)));
      expect(list.filter((entry) => entry.key < today).every((entry) => entry.scheduledTime === "08:00")).toBe(true);
      expect(list.filter((entry) => entry.status === "completed").map((entry) => entry.key)).toEqual([day(-5), day(-2), day(1)]);
      // From today the new rule applies, including the new time on the occurrence that only carries notes.
      expect(list.find((entry) => entry.key === day(4))).toMatchObject({ scheduledTime: "09:00", notes: "compatibile" });
      expect(list.find((entry) => entry.key === day(3))).toMatchObject({ notes: "portare documenti" }); // kept by choice
      expect(keys).not.toContain(day(5)); // retired
      expect(keys).not.toContain(day(7)); // carried nothing
      expect(list.filter((entry) => entry.scheduledDate === day(8))).toHaveLength(1); // no duplicate on the moved date
      expect(keys.filter((key) => key >= today).sort()).toEqual([day(0), day(1), day(2), day(3), day(4), day(6), day(8), day(10)]);
      // The retired change is still readable in the history.
      const retired = await pool.query("select changes from the_plan.activity_log where task_id=$1 and action='occurrence.retired'", [task.id]);
      expect(retired.rows.map((row) => row.changes.occurrence).sort()).toEqual([day(5), day(7)]);
      expect(retired.rows.find((row) => row.changes.occurrence === day(5))?.changes.snapshot.scheduledDate).toBe(day(8));

      // A second whole-series edit on the same day replaces the rule from today without touching the past again.
      // The occurrence kept by choice is not asked about again.
      const again = await ok("PUT", `/tasks/${task.id}/recurrence`, { kind: "daily", anchorDate: day(-10), interval: 2, time: "07:30", expectedVersion: saved.version });
      expect(again.version).toBe((saved.version as number) + 1);
      const second = await occurrences(-10, 4);
      expect(second.filter((entry) => entry.key < today).every((entry) => entry.scheduledTime === "08:00")).toBe(true);
      expect(second.find((entry) => entry.key === day(2))?.scheduledTime).toBe("07:30");

      // Weekly fixed days (regression): expansion unchanged after a whole-series edit.
      const weekly = await make("Settimanale");
      await ok("PUT", `/tasks/${weekly.id}/recurrence`, { kind: "weekly", anchorDate: "2026-03-03", weekdays: [2, 4] });
      const weeklyList = (await ok("GET", `/tasks/${weekly.id}/occurrences?from=2026-03-01&to=2026-03-15`)).occurrences as unknown as Occurrence[];
      expect(weeklyList.map((entry) => entry.key)).toEqual(["2026-03-03", "2026-03-05", "2026-03-10", "2026-03-12"]);
    } finally { await close(); }
  });

  it("modifica della serie da oggi: conserva le occorrenze completate, inclusa quella odierna", async () => {
    const { ok, make, close } = await harness();
    try {
      const task = await make("Serie odierna");
      const today = romeDate(new Date());
      const day = (offset: number) => shift(today, offset);
      await ok("PUT", `/tasks/${task.id}/recurrence`, { kind: "daily", anchorDate: day(-3), time: "08:00" });
      await ok("PATCH", `/tasks/${task.id}/occurrences/${day(-1)}`, { status: "completed" });
      await ok("PATCH", `/tasks/${task.id}/occurrences/${day(0)}`, { status: "completed" });
      const rule = await ok("GET", `/tasks/${task.id}/recurrence`);
      // Every other day from day(-3): today (offset 3) is no longer generated by the new rule.
      const saved = await ok("PUT", `/tasks/${task.id}/recurrence`, { kind: "daily", anchorDate: day(-3), interval: 2, time: "09:00", expectedVersion: rule.version });
      expect(saved).toMatchObject({ effectiveFrom: today });
      const list = (await ok("GET", `/tasks/${task.id}/occurrences?from=${day(-3)}&to=${day(3)}`)).occurrences as unknown as Occurrence[];
      const completed = list.filter((entry) => entry.status === "completed");
      expect(completed.map((entry) => entry.key)).toEqual([day(-1), day(0)]);
      // Today's completion keeps its original time; it is history, not rewritten by the new rule.
      expect(list.find((entry) => entry.key === day(0))).toMatchObject({ status: "completed", scheduledTime: "08:00" });
      // From tomorrow the new rule governs: day(1) is generated at 09:00, day(2) is not.
      expect(list.find((entry) => entry.key === day(1))).toMatchObject({ scheduledTime: "09:00" });
      expect(list.map((entry) => entry.key)).not.toContain(day(2));
    } finally { await close(); }
  });

  it("completa il genitore solo con tutti i figli completati e chiede conferma quando l'opzione arriva dopo", async () => {
    const { pool, ok, make, close } = await harness();
    try {
      // Sprint 03.4.4 confirmed rule: cancelled children are left out, but at least one child must be completed.
      const parent = await make("Genitore", { autoCompleteChildren: true });
      const done = await make("Completato", { parentId: parent.id });
      const cancelled = await make("Annullato", { parentId: parent.id });
      const pending = await make("Aperto", { parentId: parent.id });
      await ok("PATCH", `/tasks/${cancelled.id}`, { status: "CANCELLED" });
      await ok("PATCH", `/tasks/${done.id}`, { status: "COMPLETED" });
      // One child still open: the parent stays open.
      expect((await ok("GET", `/tasks/${parent.id}`)).status).toBe("TODO");
      // Cancelling the last open child closes the parent: one completed, the rest cancelled.
      await ok("PATCH", `/tasks/${pending.id}`, { status: "CANCELLED" });
      expect((await ok("GET", `/tasks/${parent.id}`)).status).toBe("COMPLETED");

      // Only cancelled children, none completed: never completes, neither on cancel nor as an offer.
      const allCancelled = await make("Tutti annullati", { autoCompleteChildren: true });
      const x = await make("Annullato X", { parentId: allCancelled.id });
      const y = await make("Annullato Y", { parentId: allCancelled.id });
      await ok("PATCH", `/tasks/${x.id}`, { status: "CANCELLED" });
      await ok("PATCH", `/tasks/${y.id}`, { status: "CANCELLED" });
      expect((await ok("GET", `/tasks/${allCancelled.id}`)).status).toBe("TODO");
      const lateCancelled = await make("Annullati, opzione tardiva");
      const z = await make("Annullato Z", { parentId: lateCancelled.id });
      await ok("PATCH", `/tasks/${z.id}`, { status: "CANCELLED" });
      expect((await ok("PATCH", `/tasks/${lateCancelled.id}`, { autoCompleteChildren: true })).autoCompletionReady).toBeUndefined();
      // Completing one of them then closes the parent: the cancelled sibling is ignored.
      await ok("PATCH", `/tasks/${x.id}`, { status: "TODO" });
      await ok("PATCH", `/tasks/${x.id}`, { status: "COMPLETED" });
      expect((await ok("GET", `/tasks/${allCancelled.id}`)).status).toBe("COMPLETED");

      // Without children the option never completes anything.
      const alone = await make("Senza figli");
      const switched = await ok("PATCH", `/tasks/${alone.id}`, { autoCompleteChildren: true });
      expect(switched).toMatchObject({ status: "TODO", autoCompleteChildren: true });
      expect(switched.autoCompletionReady).toBeUndefined();

      // Switched on after every child is already completed: nothing happens until the user confirms.
      const late = await make("Attivazione tardiva");
      const a = await make("Figlio A", { parentId: late.id });
      const b = await make("Figlio B", { parentId: late.id });
      await ok("PATCH", `/tasks/${a.id}`, { status: "COMPLETED" });
      await ok("PATCH", `/tasks/${b.id}`, { status: "COMPLETED" });
      const offer = await ok("PATCH", `/tasks/${late.id}`, { autoCompleteChildren: true, version: (await ok("GET", `/tasks/${late.id}`)).version });
      expect(offer).toMatchObject({ status: "TODO", autoCompletionReady: true });
      expect((await ok("PATCH", `/tasks/${late.id}`, { status: "COMPLETED", version: offer.version })).status).toBe("COMPLETED");

      // Recurring series are excluded: no offer and no automatic completion.
      const series = await make("Serie con figli");
      const leaf = await make("Foglia", { parentId: series.id });
      await ok("PUT", `/tasks/${series.id}/recurrence`, { kind: "daily", anchorDate: "2026-01-01" });
      await ok("PATCH", `/tasks/${leaf.id}`, { status: "COMPLETED" });
      expect((await ok("PATCH", `/tasks/${series.id}`, { autoCompleteChildren: true })).autoCompletionReady).toBeUndefined();
      await ok("PATCH", `/tasks/${leaf.id}`, { status: "TODO" });
      await ok("PATCH", `/tasks/${leaf.id}`, { status: "COMPLETED" });
      expect((await ok("GET", `/tasks/${series.id}`)).status).toBe("TODO");

      // Manual and selective completion are unchanged: the option does not interfere.
      const manual = await make("Manuale");
      const open = await make("Aperto", { parentId: manual.id });
      const result = await ok("POST", `/tasks/${manual.id}/complete`, { descendantIds: [] });
      expect((result.task as Json).status).toBe("COMPLETED");
      expect((await ok("GET", `/tasks/${open.id}`)).status).toBe("TODO");
      const audit = await pool.query("select count(*)::int as n from the_plan.activity_log where task_id=$1 and action='COMPLETED'", [late.id]);
      expect(audit.rows[0].n).toBe(1);
    } finally { await close(); }
  });

  it("vieta dipendenze fra antenato e discendente, anche dopo uno spostamento, e segnala quelle già presenti", async () => {
    const { pool, call, ok, make, close } = await harness();
    try {
      const root = await make("Radice");
      const child = await make("Figlio", { parentId: root.id });
      const grandchild = await make("Nipote", { parentId: child.id });
      const outside = await make("Esterna");
      const message = async (method: Method, url: string, payload?: object) => {
        const response = await call(method, url, payload);
        expect(response.statusCode, response.body).toBe(400);
        return response.json().message as string;
      };
      expect(await message("PUT", `/tasks/${child.id}/dependencies/${root.id}`)).toMatch(/contiene/);
      expect(await message("PUT", `/tasks/${grandchild.id}/dependencies/${root.id}`)).toMatch(/contiene/);
      expect(await message("PUT", `/tasks/${root.id}/dependencies/${grandchild.id}`)).toMatch(/discendente/);
      // Cycles, direct and indirect, and self-dependencies stay refused.
      expect(await message("PUT", `/tasks/${outside.id}/dependencies/${outside.id}`)).toMatch(/sé stessa/);
      await ok("PUT", `/tasks/${grandchild.id}/dependencies/${outside.id}`);
      expect(await message("PUT", `/tasks/${outside.id}/dependencies/${grandchild.id}`)).toMatch(/ciclo/);

      // A move that would put a mission and its prerequisite in the same hierarchy is refused, in both directions.
      expect(await message("PATCH", `/tasks/${outside.id}`, { parentId: grandchild.id })).toMatch(/Rimuovi prima la dipendenza/);
      expect(await message("PATCH", `/tasks/${root.id}`, { parentId: outside.id })).toMatch(/Rimuovi prima la dipendenza/);
      expect((await ok("GET", `/tasks/${outside.id}`)).parentId).toBeNull();
      // Moves that keep them apart are allowed.
      const sibling = await make("Fratello");
      await ok("PATCH", `/tasks/${sibling.id}`, { parentId: root.id });

      // Restoring children under a trashed parent is a move too.
      const holder = await make("Contenitore");
      const kid = await make("Figlio staccato", { parentId: holder.id });
      await ok("DELETE", `/tasks/${holder.id}?scope=only`);
      // (the API refuses links to a trashed mission, so the link is written as it may exist from earlier data)
      await pool.query("insert into the_plan.task_dependencies(task_id,dependency_id) values($1,$2)", [kid.id, holder.id]);
      expect(await message("POST", `/tasks/${holder.id}/restore?scope=branch`)).toMatch(/Rimuovi prima la dipendenza/);

      // Dependencies created before the rule are reported, never removed.
      await pool.query("insert into the_plan.task_dependencies(task_id,dependency_id) values($1,$2)", [child.id, root.id]);
      const issues = await ok("GET", "/tasks/dependency-issues") as unknown as Record<string, string>[];
      expect(issues.filter((issue) => issue.taskId === child.id)).toEqual([expect.objectContaining({ dependencyId: root.id, relation: "dependsOnAncestor" })]);
      const detail = await ok("GET", `/tasks/${child.id}`);
      expect(detail.blocking).toEqual([expect.objectContaining({ id: root.id, hierarchy: "ancestor" })]);
      expect(((await ok("GET", `/tasks/${root.id}`)).dependents as Json[])[0]).toMatchObject({ id: child.id, hierarchy: "descendant" });
      // It can still be removed by the user.
      await ok("DELETE", `/tasks/${child.id}/dependencies/${root.id}`);
      expect((await ok("GET", "/tasks/dependency-issues") as unknown as Record<string, string>[]).some((issue) => issue.taskId === child.id)).toBe(false);
    } finally { await close(); }
  });
});
