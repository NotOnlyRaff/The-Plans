
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { createHash } from "node:crypto";
import type { StrategicKind, StrategicRecord } from "../../../../packages/contracts/strategic.js";
import type { TimeSnapshot } from "../../../../packages/contracts/strategic-time.js";
import type { DecisionDossier } from "../../../../packages/contracts/decision-lab.js";
import type { ImpactSnapshot } from "../../../../packages/contracts/strategic-impact.js";
import { readHorizon } from "./horizon.js";
import { expandPreferences, freeSlots, plusDay, type TimePreference } from "../mission/planning.js";
import { calendarRows } from "../mission/temporalStore.js";
import { romeOccurrenceInstant } from "../mission/recurrence.js";
import { registerStrategicGoals } from "./goals.js";
import { simulateScenario, type ScenarioData } from "./scenario.js";
import { captureTimeSnapshot } from "./timeSnapshot.js";
import { evaluateTime, readSelection, readTimeHypotheses } from "./timeAnalysis.js";
import { analyzeEconomicStudy, economicFreshness } from "../economic/scenario.js";
import { dossierReferences, evaluateDossier } from "../decision/dossier.js";
import { captureImpactSnapshot, evaluateImpact, readImpact } from "../decision/impact.js";
import { choice, date, id, indicator, invalid, kinds, object, statuses, StrategicError, text, version, vision } from "./validation.js";

const columns = 'id,kind,goal_id as "goalId",title,status,data,version,updated_at as "updatedAt"';
const pinDossierSources = `insert into the_plan.strategic_decision_sources(dossier_id,dossier_version,source_id,source_version)
  select written.id,written.version,sources.id,sources.version from written
  join logged on logged.record_id=written.id and logged.version=written.version
  cross join jsonb_to_recordset($6::jsonb) as sources(id uuid, version integer)`;

async function respond(reply: FastifyReply, action: () => Promise<unknown>, code = 200) {
  try {
    return reply.code(code).send(await action());
  } catch (error) {
    if (error instanceof StrategicError) return reply.code(error.status).send({ message: error.message });
    const sql = (error as { code?: string } | null)?.code;
    if (sql === "23503" || sql === "23505") return reply.code(409).send({ message: "I collegamenti sono cambiati. Aggiorna la vista." });
    if (sql === "42P01") return reply.code(503).send({ message: "Lo schema strategico non è disponibile. Verifica le migrazioni." });
    throw error;
  }
}

async function baseline(pool: Pool) {
  const { rows } = await pool.query<{ fingerprint: string }>(`
    select md5(concat_ws('|',
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.goals),
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.projects),
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.milestones),
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.tasks),
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.schedule_blocks),
      (select coalesce(max(updated_at)::text,'') || ':' || count(*) from the_plan.calendar_events)
    )) as fingerprint`);
  return createHash("sha256").update(rows[0]!.fingerprint).digest("hex");
}

async function normalize(pool: Pool, kind: StrategicKind, input: unknown, recordId?: string) {
  if (kind === "dossier") return evaluateDossier(pool, input);
  if (kind === "vision") return vision(input);
  if (kind === "scenario") {
    const simulated = await analyze(pool, input, recordId);
    return { ...simulated, baseline: await baseline(pool), engineVersion: simulated.strategicAnalysis ? 4 : simulated.economicAnalysis ? 3 : simulated.temporalAnalysis ? 2 : 1 };
  }
  if (kind === "indicator") return indicator(input);
  const data = object(input);
  if (kind === "season") {
    const from = date(data.from), to = date(data.to);
    if (to < from) invalid("La fine precede l’inizio.");
    return { from, to, mode: choice(data.mode, ["Focus", "Balance", "Growth", "Recovery", "Transition", "Custom"]),
      priorities: text(data.priorities, 4000), resources: text(data.resources, 4000),
      availability: text(data.availability, 4000), constraints: text(data.constraints, 4000), observations: text(data.observations, 4000) };
  }
  if (kind === "review") return {
    cadence: choice(data.cadence, ["Settimanale", "Mensile", "Trimestrale", "Semestrale", "Annuale", "Personalizzata", "Straordinaria"]),
    date: date(data.date), next: data.next ? date(data.next) : null,
    observations: text(data.observations, 8000), nextActions: text(data.nextActions, 4000),
  };
  return {
    date: date(data.date), context: text(data.context, 4000), reasons: text(data.reasons, 4000),
    alternatives: text(data.alternatives, 4000), evidence: text(data.evidence, 4000), assumptions: text(data.assumptions, 4000),
    risks: text(data.risks, 4000), decision: text(data.decision, 4000, true), expected: text(data.expected, 4000),
    observed: text(data.observed, 4000), lessons: text(data.lessons, 4000),
  };
}

async function analyze(pool: Pool, input: unknown, recordId?: string) {
  const raw = object(input);
  const result: ScenarioData = simulateScenario({
    ...raw,
    temporal: raw.temporalStudy == null ? raw.temporal : {},
    economic: raw.economicStudy == null ? raw.economic : { currency: "EUR" },
    strategic: raw.strategicStudy == null ? raw.strategic : { ...object(raw.strategic ?? {}), change: object(raw.strategic ?? {}).change || "Scenario strategico" },
  }, raw.economicStudy != null && raw.temporalStudy == null && raw.temporal == null ? 1830 : 366);
  let temporalAnalysis;
  if (raw.temporalStudy != null) {
    const study = object(raw.temporalStudy);
    const hypotheses = readTimeHypotheses(study, result.from, result.to);
    let snapshot: TimeSnapshot | undefined;
    if (study.reuse != null) {
      const reuse = object(study.reuse);
      const source = id(text(reuse.id, 36, true));
      if (recordId && source !== recordId) invalid("La fotografia appartiene a un altro scenario.");
      const { rows } = await pool.query<{ snapshot: TimeSnapshot }>(`select data->'temporalAnalysis'->'snapshot' as snapshot
        from the_plan.strategic_records where kind='scenario' and id=$1 and version=$2`, [source, version(reuse.version)]);
      snapshot = rows[0]?.snapshot;
      if (!snapshot) throw new StrategicError(409, "La fotografia salvata è cambiata. Riapri lo scenario.");
      const keys = ["calendar", "preferences", "recurrences", "seasonId"] as const;
      if (snapshot.from !== result.from || snapshot.to !== result.to || keys.some((key) => snapshot!.selection[key] !== hypotheses.selection[key])) {
        invalid("Date o fonti diverse richiedono una nuova fotografia.");
      }
    } else {
      snapshot = await captureTimeSnapshot(pool, result.from, result.to, hypotheses.selection);
    }
    if (study.fingerprint && snapshot.fingerprint !== study.fingerprint) throw new StrategicError(409, "Il piano è cambiato dopo l’importazione. Aggiorna la fotografia e riprova.");
    temporalAnalysis = evaluateTime(snapshot, hypotheses);
  }
  const economicAnalysis = raw.economicStudy == null ? undefined
    : await analyzeEconomicStudy(pool, raw.economicStudy, result.from, result.to, temporalAnalysis?.input.changes.length ?? 0, recordId);
  if (economicAnalysis) result.limitations.splice(1);
  if (raw.strategicStudy != null) {
    const study = object(raw.strategicStudy);
    const input = readImpact(study, temporalAnalysis?.input.changes.length ?? 0, economicAnalysis?.input.changes.length ?? 0);
    let snapshot: ImpactSnapshot;
    if (study.reuse != null) {
      const reuse = object(study.reuse);
      const source = id(text(reuse.id, 36, true));
      if (recordId && source !== recordId) invalid("La fotografia appartiene a un altro scenario.");
      const { rows } = await pool.query<{ snapshot: ImpactSnapshot | null }>(`select r.snapshot->'data'->'strategicAnalysis'->'snapshot' as snapshot
        from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id
        where s.kind='scenario' and s.id=$1 and r.version=$2`, [source, version(reuse.version)]);
      if (!rows[0]?.snapshot) throw new StrategicError(409, "La fotografia strategica non è disponibile.");
      snapshot = rows[0].snapshot;
    } else snapshot = await captureImpactSnapshot(pool);
    if (study.fingerprint && study.fingerprint !== snapshot.fingerprint) throw new StrategicError(409, "Le fonti strategiche sono cambiate. Importa una nuova fotografia.");
    return { ...result, affectedGoals: [], temporalAnalysis, economicAnalysis, strategicAnalysis: evaluateImpact(snapshot, input) };
  }
  if (!result.strategic?.goalId) return { ...result, affectedGoals: [], temporalAnalysis, economicAnalysis, strategicAnalysis: undefined };
  const goal = result.strategic.goalId;
  const { rows } = await pool.query<{ id: string; title: string; revision: string; direct: boolean }>(`
    with recursive affected(id) as (
      select id from the_plan.goals where id=$1 and archived_at is null
      union
      select r.to_goal from the_plan.strategic_goal_relations r
      join affected a on a.id=r.from_goal join the_plan.goals g on g.id=r.to_goal
      where r.kind='dependency' and g.archived_at is null
    ) select g.id,g.title,g.updated_at::text as revision,
      exists(select 1 from the_plan.strategic_goal_relations r where r.from_goal=$1 and r.to_goal=g.id and r.kind='dependency') as direct
    from affected a join the_plan.goals g on g.id=a.id order by (g.id=$1) desc,direct desc,g.title,g.id limit 52`, [goal]);
  if (!rows.length) invalid("L’obiettivo di partenza non è disponibile.");
  if (rows.length === 52) result.limitations.push("Mostrati i primi 50 obiettivi dipendenti.");
  return { ...result, temporalAnalysis, economicAnalysis, strategicAnalysis: undefined, affectedGoals: rows.slice(0, 51).filter((entry) => entry.id !== goal),
    source: { id: rows[0]!.id, revision: rows[0]!.revision, title: rows[0]!.title } };
}

export function registerStrategicRoutes(app: FastifyInstance, pool: Pool) {
  registerStrategicGoals(app, pool, respond);
  app.post("/strategic/decision-lab/evaluate", ({ body }, reply) => respond(reply, () => evaluateDossier(pool, body)));
  app.get("/strategic/impact/snapshot", (_, reply) => respond(reply, () => captureImpactSnapshot(pool)));
  app.get<{ Params: { id: string } }>("/strategic/impact/:id/freshness", ({ params }, reply) => respond(reply, async () => {
    const { rows } = await pool.query<{ fingerprint: string | null }>(`select data->'strategicAnalysis'->'snapshot'->>'fingerprint' as fingerprint
      from the_plan.strategic_records where kind='scenario' and id=$1`, [id(params.id)]);
    if (!rows[0]?.fingerprint) throw new StrategicError(404, "Fotografia strategica non disponibile.");
    return { changed: (await captureImpactSnapshot(pool)).fingerprint !== rows[0].fingerprint };
  }));
  app.get<{ Params: { id: string }; Querystring: { version?: string } }>("/strategic/records/:id", ({ params, query }, reply) => respond(reply, async () => {
    const { rows } = await pool.query(`select r.record_id as id,r.version,r.snapshot->>'title' as title,
      r.snapshot->'data' as data,s.kind,r.snapshot->>'status' as status,s.version as "currentVersion"
      from the_plan.strategic_records s join the_plan.strategic_revisions r on r.record_id=s.id
      where s.id=$1 and r.version=coalesce($2::integer,s.version)`, [id(params.id), query.version ? version(Number(query.version)) : null]);
    if (!rows[0]) throw new StrategicError(404, "Versione non trovata.");
    return rows[0];
  }));
  app.get<{ Params: { id: string } }>("/strategic/economic/:id/freshness", ({ params }, reply) =>
    respond(reply, () => economicFreshness(pool, id(params.id))));
  app.post("/strategic/time/snapshot", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const from = date(raw.from), to = date(raw.to);
    if (to < from || Date.parse(to) - Date.parse(from) > 365 * 86400000) invalid("Scegli un periodo da 1 a 366 giorni.");
    return captureTimeSnapshot(pool, from, to, readSelection(raw.selection));
  }));
  app.get<{ Params: { id: string } }>("/strategic/time/:id/freshness", ({ params }, reply) => respond(reply, async () => {
    const { rows } = await pool.query<{ snapshot: TimeSnapshot }>(`select data->'temporalAnalysis'->'snapshot' as snapshot
      from the_plan.strategic_records where kind='scenario' and id=$1`, [id(params.id)]);
    const saved = rows[0]?.snapshot;
    if (!saved) throw new StrategicError(404, "Fotografia non disponibile.");
    const current = await captureTimeSnapshot(pool, saved.from, saved.to, saved.selection);
    return { changed: current.fingerprint !== saved.fingerprint, capturedAt: saved.capturedAt };
  }));
  app.get<{ Querystring: { from?: string; to?: string } }>("/strategic/balance", ({ query }, reply) => respond(reply, async () => {
    const from = date(query.from), last = date(query.to);
    if (last < from || Date.parse(last) - Date.parse(from) > 365 * 86400000) invalid("Scegli un intervallo da 1 a 366 giorni.");
    const to = plusDay(last, 1);
    const [calendar, preferences] = await Promise.all([
      calendarRows(pool, from, to, null),
      pool.query<TimePreference>(`select id,date::text,weekday,kind,title,left("start"::text,5) as start,
        left("end"::text,5) as end,version from the_plan.time_preferences order by id`),
    ]);
    const routine = expandPreferences(preferences.rows, from, to);
    const available = routine.filter((entry) => entry.kind === "AVAILABLE");
    const busy = calendar.busyIntervals.map((entry) => ({ start: String(entry.startsAt), end: String(entry.endsAt) }));
    const restEvents = calendar.events.filter((entry) => entry.occupancy === "REST" && (entry.startsAt || entry.allDay)).map((entry) => ({ kind: "REST",
      start: entry.startsAt ? new Date(entry.startsAt).toISOString() : romeOccurrenceInstant(entry.date, "00:00"),
      end: entry.endsAt ? new Date(entry.endsAt).toISOString() : romeOccurrenceInstant(plusDay(entry.endDate ?? entry.date, 1), "00:00") }));
    const blocked = [...routine.filter((entry) => entry.kind !== "AVAILABLE"), ...restEvents];
    const minutes = (slots: { start: number; end: number }[]) => Math.round(slots.reduce((sum, item) => sum + item.end - item.start, 0) / 60000);
    const conflictsWithRest = busy.filter((entry) => blocked.some((rule) =>
      (rule.kind === "REST" || rule.kind === "UNAVAILABLE") && Date.parse(entry.start) < Date.parse(rule.end) && Date.parse(entry.end) > Date.parse(rule.start),
    )).length;
    return {
      occupiedMinutes: calendar.occupiedMinutes, conflicts: calendar.conflicts.length, conflictsWithRest,
      declaredMinutes: available.length ? minutes(freeSlots(available, [])) : null,
      freeMinutes: available.length ? minutes(freeSlots(available, [...blocked, ...busy])) : null,
      frequencies: calendar.frequencies.slice(0, 20), partialFrequencies: calendar.frequencies.length > 20,
    };
  }));
  app.get("/strategic/horizon", (_, reply) => respond(reply, () => readHorizon(pool)));
  app.post("/strategic/simulate", ({ body }, reply) => respond(reply, () => analyze(pool, body)));
  app.get<{ Querystring: { kind?: string; offset?: string; goalId?: string; search?: string; summary?: string } }>("/strategic/records", ({ query }, reply) => respond(reply, async () => {
    const kind = choice(query.kind, kinds);
    const offset = Number(query.offset ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000) invalid("Pagina non valida.");
    const projection = query.summary === "1" ? columns.replace(",data,", ", '{}'::jsonb as data,") : columns;
    const { rows } = await pool.query<StrategicRecord>(`select ${projection} from the_plan.strategic_records
      where kind=$1 and ($3::uuid is null or goal_id=$3) and ($4='' or strpos(lower(title),lower($4))>0)
      order by updated_at desc,id limit 51 offset $2`, [kind, offset, query.goalId ? id(query.goalId) : null, text(query.search ?? "", 160)]);
    const fingerprint = kind === "scenario" && query.summary !== "1" && rows.length ? await baseline(pool) : null;
    return { items: rows.slice(0, 50), hasMore: rows.length > 50, fingerprint };
  }));
  app.get<{ Params: { id: string }; Querystring: { before?: string } }>("/strategic/records/:id/history", ({ params, query }, reply) => respond(reply, async () => {
    const before = query.before === undefined ? 2147483647 : version(Number(query.before));
    const { rows } = await pool.query(`select version,snapshot,created_at as "createdAt" from the_plan.strategic_revisions
      where record_id=$1 and version<$2 order by version desc limit 50`, [id(params.id), before]);
    return rows;
  }));
  app.post("/strategic/records", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const kind = choice(raw.kind, kinds);
    const title = text(raw.title, 160, true);
    const data = await normalize(pool, kind, raw.data);
    const goalId = kind === "indicator" ? id(text(raw.goalId, 36, true)) : null;
    const sources = kind === "dossier" ? dossierReferences(data as DecisionDossier) : [];
    const { rows } = await pool.query(`with written as (
      insert into the_plan.strategic_records(kind,title,data,goal_id,status) values ($1,$2,$3,$4,$5) returning *
    ), logged as (
      insert into the_plan.strategic_revisions(record_id,version,snapshot)
      select id,version,to_jsonb(written) from written returning record_id,version
    )${kind === "dossier" ? `, linked as (${pinDossierSources})` : ""} select ${columns} from written`,
    [kind, title, JSON.stringify(data), goalId, "active", ...(kind === "dossier" ? [JSON.stringify(sources)] : [])]);
    return rows[0];
  }, 201));
  app.patch<{ Params: { id: string } }>("/strategic/records/:id", ({ body, params }, reply) => respond(reply, async () => {
    const raw = object(body);
    const recordId = id(params.id);
    const expected = version(raw.version);
    const found = await pool.query<{ kind: StrategicKind; data: DecisionDossier }>("select kind,data from the_plan.strategic_records where id=$1", [recordId]);
    if (!found.rows[0]) throw new StrategicError(404, "Record non trovato.");
    const title = raw.title === undefined ? null : text(raw.title, 160, true);
    const status = raw.status === undefined ? null : choice(raw.status, statuses);
    const dossier = found.rows[0].kind === "dossier";
    const data = raw.data === undefined ? null : await normalize(pool, found.rows[0].kind, raw.data, recordId);
    const sources = dossier ? dossierReferences((data ?? found.rows[0].data) as DecisionDossier) : [];
    if (title === null && status === null && data === null) invalid("Nessuna modifica da salvare.");
    const { rows } = await pool.query(`with written as (
      update the_plan.strategic_records set title=coalesce($3,title),status=coalesce($4,status),data=coalesce($5,data),
        version=version+1,updated_at=clock_timestamp() where id=$1 and version=$2 returning *
    ), logged as (
      insert into the_plan.strategic_revisions(record_id,version,snapshot)
      select id,version,to_jsonb(written) from written returning record_id,version
    )${dossier ? `, linked as (${pinDossierSources})` : ""} select ${columns} from written`,
    [recordId, expected, title, status, data === null ? null : JSON.stringify(data), ...(dossier ? [JSON.stringify(sources)] : [])]);
    if (!rows[0]) throw new StrategicError(409, "Il record è cambiato. Ricarica la versione prima di salvare.");
    return rows[0];
  }));
}
