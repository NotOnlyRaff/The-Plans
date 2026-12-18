import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";

const databaseUrl = process.env.THE_PLAN_TEST_DATABASE_URL;

// Sprint 03.4.2 · Mission Properties: label, time forms, explicit parent auto-completion and dependencies,
// identical for main missions and subtasks.
describe("Mission Properties · PostgreSQL isolato", () => {
  if (!databaseUrl) {
    it.skip("richiede THE_PLAN_TEST_DATABASE_URL", () => {});
    return;
  }

  it("salva etichetta, tempi, completamento automatico e dipendenze anche sui sottotask", async () => {
    const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2500 });
    const app = createApp({ checkDatabase: () => pool.query("select 1"), pool });
    const suite = randomUUID().slice(0, 8);
    const created: string[] = [];
    type Task = Record<string, unknown> & { id: string; version: number };

    async function call(method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT", url: string, payload?: object) {
      return app.inject({ method, url, payload });
    }
    async function ok(method: "GET" | "POST" | "PATCH" | "DELETE" | "PUT", url: string, payload?: object) {
      const response = await call(method, url, payload);
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBeLessThan(300);
      return response.statusCode === 204 ? undefined as unknown as Task : response.json() as Task;
    }
    async function make(title: string, extra: object = {}) {
      const task = await ok("POST", "/tasks", { title: `${title} ${suite}`, areaId: "lavoro", ...extra });
      created.push(task.id);
      return task;
    }

    try {
      // Only the explicit active query includes completed steps. Count direct children before filtering.
      const parent = await make("Percorso");
      const step = await make("Passo", {parentId:parent.id});
      const nested = await make("Dettaglio", {parentId:step.id,areaId:"musica"});
      const cancelled = await make("Annullata", {parentId:parent.id});
      const removed = await make("Cestinata", {parentId:parent.id});
      await ok("DELETE", "/tasks/"+removed.id+"?scope=only");
      await ok("PATCH", "/tasks/"+cancelled.id, {status:"CANCELLED",version:cancelled.version});
      for (const t of [nested,step]) await ok("PATCH", "/tasks/"+t.id, {status:"COMPLETED",version:t.version});
      const path = "/tasks?areaId=lavoro&q="+suite;
      const read = async (tail:string) => (await call("GET",path+tail)).json() as Task[];
      expect((await read("&active=true")).map(t=>t.id)).toEqual([parent.id]);
      expect((await read("&includeCompletedSubtasks=true")).map(t=>t.id)).not.toContain(nested.id);
      const context = "&active=true&includeCompletedSubtasks=true";
      const all = await read(context);
      expect(all.map(t=>t.id).sort()).toEqual([nested.id,step.id,parent.id].sort());
      expect(all.find(t=>t.id===parent.id)).toMatchObject({childCount:1,completedChildren:1,status:"TODO"});
      expect(all.find(t=>t.id===step.id)).toMatchObject({parentTitle:parent.title});
      expect([...(await read(context+"&limit=2")), ...(await read(context+"&offset=2"))]).toEqual(all);
      const root = await make("Radice");
      const child = await make("Sottotask", { parentId: root.id });
      const leafA = await make("Foglia A", { parentId: child.id });
      const leafB = await make("Foglia B", { parentId: child.id });

      // Etichetta: stesso campo per missione e sottotask, limite 64.
      expect((await ok("PATCH", `/tasks/${child.id}`, { label: "  REL-7  ", version: child.version })).label).toBe("REL-7");
      expect((await call("PATCH", `/tasks/${child.id}`, { label: "x".repeat(65) })).statusCode).toBe(400);

      // Tempi: scadenza, pianificazione e durata indipendenti; forme in conflitto rifiutate.
      const timed = await ok("PATCH", `/tasks/${child.id}`, {
        dueAt: "2026-12-12T18:00:00+01:00", startsAt: "2026-12-10T09:00:00+01:00", endsAt: "2026-12-10T11:30:00+01:00", estimatedMinutes: 90,
      });
      expect([timed.dueAt, timed.startsAt, timed.endsAt, timed.estimatedMinutes]).toEqual(["2026-12-12T17:00:00.000Z", "2026-12-10T08:00:00.000Z", "2026-12-10T10:30:00.000Z", 90]);
      expect((await call("PATCH", `/tasks/${child.id}`, { scheduledOn: "2026-12-10" })).statusCode).toBe(400);
      expect((await call("PATCH", `/tasks/${child.id}`, { dueOn: "2026-12-12" })).statusCode).toBe(400);
      expect((await call("PATCH", `/tasks/${child.id}`, { endsAt: "2026-12-10T07:00:00Z" })).statusCode).toBe(400);
      const switched = await ok("PATCH", `/tasks/${child.id}`, { dueAt: null, dueOn: "2026-12-12", startsAt: null, endsAt: null, scheduledOn: "2026-12-10" });
      expect([switched.dueOn, switched.dueAt, switched.scheduledOn, switched.startsAt, switched.endsAt, switched.estimatedMinutes]).toEqual(["2026-12-12", null, "2026-12-10", null, null, 90]);

      // Completamento automatico: mai implicito.
      await ok("PATCH", `/tasks/${leafA.id}`, { status: "COMPLETED" });
      await ok("PATCH", `/tasks/${leafB.id}`, { status: "COMPLETED" });
      expect((await ok("GET", `/tasks/${child.id}`)).status).toBe("TODO");
      // Attivato sul sottotask (genitore delle foglie), non sulla radice: si completa solo il sottotask.
      await ok("PATCH", `/tasks/${leafB.id}`, { status: "TODO" });
      expect((await ok("PATCH", `/tasks/${child.id}`, { autoCompleteChildren: true })).autoCompleteChildren).toBe(true);
      await ok("PATCH", `/tasks/${leafB.id}`, { status: "COMPLETED" });
      expect((await ok("GET", `/tasks/${child.id}`)).status).toBe("COMPLETED");
      expect((await ok("GET", `/tasks/${root.id}`)).status).toBe("TODO");

      // Dipendenze: aggiunta, autoriferimento, ciclo diretto e indiretto, rimozione.
      const other = await make("Prerequisito");
      const third = await make("Terzo");
      await ok("PUT", `/tasks/${root.id}/dependencies/${other.id}`);
      await ok("PUT", `/tasks/${other.id}/dependencies/${third.id}`);
      expect((await call("PUT", `/tasks/${root.id}/dependencies/${root.id}`)).statusCode).toBe(400);
      expect((await call("PUT", `/tasks/${other.id}/dependencies/${root.id}`)).statusCode).toBe(400);
      const indirect = await call("PUT", `/tasks/${third.id}/dependencies/${root.id}`);
      expect(indirect.statusCode).toBe(400);
      expect(indirect.json().message).toMatch(/ciclo/);
      // Un sottotask può avere prerequisiti come una missione principale.
      await ok("PUT", `/tasks/${leafA.id}/dependencies/${third.id}`);
      const detail = await ok("GET", `/tasks/${root.id}`);
      expect((detail.blocking as Task[]).map((item) => item.id)).toEqual([other.id]);
      expect(((await ok("GET", `/tasks/${third.id}`)).dependents as Task[]).map((item) => item.id).sort()).toEqual([leafA.id, other.id].sort());
      // Le dipendenze non cambiano la versione: una bozza aperta nel Mission Architect resta salvabile.
      expect(detail.version).toBe(root.version);
      await ok("DELETE", `/tasks/${root.id}/dependencies/${other.id}`);
      expect((await ok("GET", `/tasks/${root.id}`)).blocking).toEqual([]);
      // Ora il ciclo non esiste più: third → root è ammesso.
      await ok("PUT", `/tasks/${third.id}/dependencies/${root.id}`);
    } finally {
      for (const id of created.reverse()) await app.inject({ method: "DELETE", url: `/tasks/${id}?scope=branch` });
      await app.close();
      await pool.end();
    }
  });
});
