import type { CalendarEvent, CalendarRange, ScheduleBlock } from "@the-plan/contracts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { MissionError, missionFailure, missionTransaction, writeAudit } from "./db.js";
import { choice, instantValue, objectValue, stringValue, uuidValue } from "./validation.js";

type Query = { from?: string; to?: string; areaId?: string };
type Request = FastifyRequest<{ Params: { id: string }; Querystring: Query }>;
const flexibility = ["FIXED", "FLEXIBLE"] as const;

function interval(body: Record<string, unknown>) {
  const startsAt = instantValue(body.startsAt);
  const endsAt = instantValue(body.endsAt);
  if (endsAt <= startsAt) throw new MissionError(400, "La fine deve seguire l'inizio.");
  if (Date.parse(endsAt) - Date.parse(startsAt) > 31 * 86400000) throw new MissionError(400, "L'intervallo supera 31 giorni.");
  return { startsAt, endsAt };
}

function input(body: unknown, kind: "block" | "event") {
  const value = objectValue(body);
  const allowed = kind === "block"
    ? ["taskId", "startsAt", "endsAt", "flexibility"]
    : ["title", "notes", "taskId", "projectId", "startsAt", "endsAt", "flexibility"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new MissionError(400, "Campo temporale non riconosciuto.");
  return {
    ...interval(value),
    taskId: value.taskId == null && kind === "event" ? null : uuidValue(value.taskId),
    projectId: kind === "event" && value.projectId != null ? uuidValue(value.projectId) : null,
    title: kind === "event" ? stringValue(value.title, "titolo", 200, true) : null,
    notes: kind === "event" && value.notes != null ? stringValue(value.notes, "note", 8000) : "",
    flexibility: value.flexibility == null ? kind === "event" ? "FIXED" : "FLEXIBLE" : choice(value.flexibility, flexibility, "flessibilità"),
  };
}

function handle(reply: FastifyReply, error: unknown) { return missionFailure(reply, error); }

export function registerTemporalRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Querystring: Query }>("/calendar", async (request, reply) => {
    try {
      const { from, to, areaId } = request.query;
      const start = instantValue(from);
      const end = instantValue(to);
      if (end <= start || Date.parse(end) - Date.parse(start) > 366 * 86400000) {
        throw new MissionError(400, "Indica un intervallo da uno a 366 giorni.");
      }
      const area = areaId == null ? null : stringValue(areaId, "area", 80, true);
      const [blocks, events] = await Promise.all([
        pool.query<ScheduleBlock>(`select b.id,b.task_id as "taskId",b.occurrence_key as "occurrenceKey",
          b.starts_at as "startsAt",b.ends_at as "endsAt",b.flexibility,t.title as "taskTitle",t.area_id as "areaId"
          from the_plan.schedule_blocks b join the_plan.tasks t on t.id=b.task_id
          where b.starts_at < $2 and b.ends_at > $1 and t.deleted_at is null
          and ($3::text is null or t.area_id=$3 or exists
            (select 1 from the_plan.task_areas a where a.task_id=t.id and a.area_id=$3))
          order by b.starts_at,b.id limit 2000`, [start, end, area]),
        pool.query<CalendarEvent>(`select e.id,e.title,e.notes,e.task_id as "taskId",e.project_id as "projectId",
          e.starts_at as "startsAt",e.ends_at as "endsAt",e.flexibility
          from the_plan.calendar_events e left join the_plan.tasks t on t.id=e.task_id
          where e.starts_at < $2 and e.ends_at > $1 and ($3::text is null or t.area_id=$3)
          order by e.starts_at,e.id limit 2000`, [start, end, area]),
      ]);
      const occupied = [...blocks.rows, ...events.rows].sort((a, b) =>
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
      const conflicts: CalendarRange["conflicts"] = [];
      for (let a = 0; a < occupied.length; a++) for (let b = a + 1; b < occupied.length; b++) {
        const first = occupied[a]; const second = occupied[b];
        if (first && second && new Date(second.startsAt).getTime() >= new Date(first.endsAt).getTime()) break;
        if (first && second && first.startsAt < second.endsAt) {
          conflicts.push({ first: first.id, second: second.id });
        }
      }
      return { blocks: blocks.rows, events: events.rows, conflicts } satisfies CalendarRange;
    } catch (error) { return handle(reply, error); }
  });

  app.post("/schedule-blocks", async (request, reply) => {
    try {
      const value = input(request.body, "block");
      return reply.code(201).send(await missionTransaction(pool, async (db) => {
        const task = await db.query("select id from the_plan.tasks where id=$1 and deleted_at is null", [value.taskId]);
        if (!task.rowCount) throw new MissionError(404, "Task non trovato.");
        const result = await db.query(`insert into the_plan.schedule_blocks(task_id,starts_at,ends_at,flexibility)
          values($1,$2,$3,$4) returning id`, [value.taskId, value.startsAt, value.endsAt, value.flexibility]);
        const id = result.rows[0].id as string;
        await writeAudit(db, value.taskId!, "SCHEDULE_BLOCK_CREATED", { blockId: id });
        return { id };
      }));
    } catch (error) { return handle(reply, error); }
  });

  app.post("/calendar-events", async (request, reply) => {
    try {
      const value = input(request.body, "event");
      const result = await pool.query(`insert into the_plan.calendar_events
        (title,notes,task_id,project_id,starts_at,ends_at,flexibility)
        values($1,$2,$3,$4,$5,$6,$7) returning id`,
        [value.title, value.notes, value.taskId, value.projectId, value.startsAt, value.endsAt, value.flexibility]);
      return reply.code(201).send({ id: result.rows[0].id });
    } catch (error) { return handle(reply, error); }
  });

  for (const [path, table] of [["/schedule-blocks/:id", "schedule_blocks"], ["/calendar-events/:id", "calendar_events"]] as const) {
    app.patch(path, async (request: Request, reply) => {
      try {
        const id = uuidValue(request.params.id);
        const body = objectValue(request.body);
        if (!Object.keys(body).length || Object.keys(body).some((key) => !["startsAt", "endsAt", "flexibility"].includes(key))) {
          throw new MissionError(400, "Specifica orario o flessibilità.");
        }
        const before = await pool.query<{ startsAt: string; endsAt: string }>(
          `select starts_at as "startsAt",ends_at as "endsAt" from the_plan.${table} where id=$1`, [id]);
        if (!before.rows[0]) throw new MissionError(404, "Elemento temporale non trovato.");
        const current = before.rows[0];
        const { startsAt, endsAt } = interval({
          startsAt: body.startsAt ?? new Date(current.startsAt).toISOString(),
          endsAt: body.endsAt ?? new Date(current.endsAt).toISOString(),
        });
        const mode = body.flexibility == null ? null : choice(body.flexibility, flexibility, "flessibilità");
        await pool.query(`update the_plan.${table} set starts_at=$2,ends_at=$3,
          flexibility=coalesce($4,flexibility),updated_at=now() where id=$1`, [id, startsAt, endsAt, mode]);
        return reply.code(204).send();
      } catch (error) { return handle(reply, error); }
    });
    app.delete(path, async (request: Request, reply) => {
      try {
        const id = uuidValue(request.params.id);
        const result = await pool.query(`delete from the_plan.${table} where id=$1`, [id]);
        if (!result.rowCount) throw new MissionError(404, "Elemento temporale non trovato.");
        return reply.code(204).send();
      } catch (error) { return handle(reply, error); }
    });
  }
}
