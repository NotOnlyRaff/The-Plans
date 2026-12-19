import type { TaskSummary } from "@the-plan/contracts";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { isAuditDatabaseName } from "../../src/environment.js";

/**
 * Sprint 09.2 · giornata sintetica del collaudo. Le missioni passano dalle rotte reali; soltanto le date di creazione
 * vengono fissate in SQL, perché le sedute passate devono trovare passi già esistenti. Solo database `audit`/`audit_*`.
 */
export function shiftDay(date: string, days: number) {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}
export const isoWeekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() || 7;

export async function assertAudit(pool: Pool) {
  const { rows } = await pool.query<{ db: string }>("select current_database() as db");
  if (!isAuditDatabaseName(rows[0]!.db)) throw new Error("Lo scenario richiede un database audit o audit_*.");
}

export type Call = (method: "GET" | "POST" | "PUT" | "PATCH", url: string, body?: object) => Promise<unknown>;
export function caller(app: FastifyInstance): Call {
  return async (method, url, body) => {
    const response = await app.inject({ method, url, payload: body });
    if (response.statusCode >= 300) throw new Error(`${method} ${url}: ${response.statusCode} ${response.body}`);
    return response.statusCode === 204 ? null : response.json();
  };
}

export async function seedFocusScenario(app: FastifyInstance, pool: Pool, today: string) {
  await assertAudit(pool);
  const call = caller(app);
  const ids: Record<string, string> = {};
  let created = 0;
  async function add(key: string, input: object) {
    const task = await call("POST", "/tasks", input) as TaskSummary;
    ids[key] = task.id;
    await pool.query("update the_plan.tasks set created_at=($2::date - 40)::timestamp at time zone 'Europe/Rome' + $3 * interval '1 minute' where id=$1", [task.id, today, created++]);
    return task.id;
  }
  async function steps(parent: string, prefix: string, list: object[]) {
    for (const [index, step] of list.entries()) await add(`${prefix}.${index + 1}`, { parentId: parent, ...step });
  }

  const portfolio = await add("portfolio", { title: "Pubblicare il portfolio", areaId: "lavoro", priority: "MEDIUM" });
  await steps(portfolio, "portfolio", [
    { title: "Raccogliere i progetti migliori", areaId: "lavoro", status: "COMPLETED" },
    { title: "Controllare i collegamenti", areaId: "lavoro", priority: "MEDIUM", dueOn: today },
    { title: "Inviare la bozza al cliente", areaId: "lavoro", priority: "CRITICAL", dueOn: today },
    { title: "Rinnovare il dominio", areaId: "lavoro", priority: "CRITICAL", dueOn: shiftDay(today, 30) },
  ]);

  const exam = await add("exam", { title: "Preparare l’esame", areaId: "universita", priority: "MEDIUM", status: "IN_PROGRESS", scheduledOn: today });
  await steps(exam, "exam", [
    { title: "Leggere i capitoli 1–4", areaId: "universita", status: "COMPLETED" },
    { title: "Schema degli argomenti", areaId: "universita", status: "COMPLETED" },
    { title: "Esercizi del capitolo 5", areaId: "universita" },
    { title: "Simulazione d’esame", areaId: "universita" },
    { title: "Ripasso finale", areaId: "universita" },
  ]);

  const legs = await add("legs", { title: "Rinforzo arto inferiore", areaId: "allenamento-fisico", priority: "HIGH" });
  await steps(legs, "legs", ["Riscaldamento", "Squat", "Affondi", "Ponte glutei", "Polpacci", "Equilibrio", "Allungamento"]
    .map((title) => ({ title, areaId: "allenamento-fisico" })));
  const days = { past: shiftDay(today, -12), missed: shiftDay(today, -5), partial: shiftDay(today, -3) };
  await call("PUT", `/tasks/${legs}/recurrence`, {
    kind: "weekly", anchorDate: days.past, weekdays: [days.missed, days.partial, today].map(isoWeekday).sort(), endDate: shiftDay(today, 21),
  });
  for (const step of [1, 2, 3]) await call("PATCH", `/tasks/${legs}/occurrences/${days.partial}/steps/${ids[`legs.${step}`]}`, { completed: true });
  for (const step of [1, 2]) await call("PATCH", `/tasks/${legs}/occurrences/${today}/steps/${ids[`legs.${step}`]}`, { completed: true });

  const live = await add("live", { title: "Preparare il live", areaId: "musica", otherAreaIds: ["rap"], priority: "HIGH", dueOn: shiftDay(today, 9) });
  await steps(live, "live", [
    { title: "Scegliere la scaletta", areaId: "musica" },
    { title: "Provare i passaggi rap", areaId: "rap" },
  ]);
  await add("document", { title: "Rinnovare un documento", priority: "HIGH", dueOn: shiftDay(today, -5) });
  await add("ideas", {
    title: "Raccogliere idee per un progetto futuro che unisca musica, scrittura e allenamento in un unico percorso personale da raccontare passo dopo passo",
    priority: "LOW",
  });

  const harmony = await add("harmony", { title: "Ripasso di armonia", areaId: "musica", priority: "MEDIUM" });
  await steps(harmony, "harmony", [{ title: "Scale minori", areaId: "musica" }, { title: "Cadenze", areaId: "musica" }]);
  const original = shiftDay(today, -2);
  await call("PUT", `/tasks/${harmony}/recurrence`, { kind: "weekly", anchorDate: original, weekdays: [isoWeekday(original)] });
  await call("PATCH", `/tasks/${harmony}/occurrences/${original}`, { scheduledDate: today, reschedule: true });

  await add("done", { title: "Consegnare il modulo", areaId: "lavoro", priority: "CRITICAL", dueOn: today, status: "COMPLETED" });
  await add("accountant", { title: "Rispondere al commercialista", areaId: "lavoro", priority: "HIGH", dueOn: today });
  await add("demo", { title: "Montare la demo del brano", areaId: "rap", priority: "HIGH", dueOn: today, status: "IN_PROGRESS" });
  return { ids, days };
}

/** Dataset di volume: `roots` principali con 9 passi, 12 serie, e un ramo urgente che attraversa la prima pagina legacy. */
export async function seedFocusVolume(app: FastifyInstance, pool: Pool, today: string, roots = 45) {
  await assertAudit(pool);
  const areas = ["universita", "lavoro", "musica", "rap", "allenamento-fisico", "lavoro-mentale"];
  await pool.query(`with root as (
      insert into the_plan.tasks(title,area_id,priority,importance,created_at,due_on)
      select 'Obiettivo '||n, ($2::text[])[1+n%6], 'MEDIUM', 3, ($1::date-60)::timestamptz + n*interval '1 minute', case when n%4=0 then $1::date+10+n%20 end
      from generate_series(1,$3::int) n returning id,title,area_id,created_at
    ) insert into the_plan.tasks(title,area_id,parent_id,priority,importance,sort_order,created_at)
      select 'Passo '||s||' di '||root.title, root.area_id, root.id, case when s%3=0 then 'HIGH' else 'MEDIUM' end, 3, s*10, root.created_at + s*interval '1 second'
      from root cross join generate_series(1,9) s`, [today, areas, roots]);
  const call = caller(app);
  const series = await pool.query<{ id: string }>("select id from the_plan.tasks where parent_id is null order by created_at limit 12");
  for (const { id } of series.rows) await call("PUT", `/tasks/${id}/recurrence`, { kind: "weekly", anchorDate: shiftDay(today, -7), weekdays: [isoWeekday(shiftDay(today, 1))] });
  const parent = await call("POST", "/tasks", { title: "Trasloco dello studio", areaId: "lavoro", priority: "MEDIUM", importance: 4 }) as TaskSummary;
  const plain = await call("POST", "/tasks", { title: "Chiamare il fabbro", areaId: "lavoro", parentId: parent.id, priority: "LOW" }) as TaskSummary;
  const urgent = await call("POST", "/tasks", { title: "Firmare il contratto dello studio", areaId: "lavoro", parentId: parent.id, priority: "CRITICAL", dueOn: today }) as TaskSummary;
  return { parentId: parent.id, plainId: plain.id, urgentId: urgent.id };
}
