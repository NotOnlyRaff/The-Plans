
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
import { choice, date, id, invalid, kinds, object, statuses, StrategicError, text, version, vision } from "./validation.js";
import type { ReviewData, ReviewSnapshot } from "../../../../packages/contracts/strategic-life.js";
import { readIndicator, indicatorStatuses } from "../life/indicators.js";
import { checkSeasonReferences, readSeason, seasonSituation } from "../life/seasons.js";
import { captureWorkspace, readReview, readReviewPlan, reviewLinks } from "../life/reviews.js";
import { decisionFromDossier, dossierOutcome, readDecision, recordLinks } from "../life/journal.js";
import { evaluateSignals, listSignals, markReviewed, updateSignal } from "../life/signals.js";
import { lifeSections, readStrategicLife } from "../life/context.js";
import { readGuidedAnalysis } from "./guided.js";
import type { StrategicLifeSection } from "../../../../packages/contracts/strategic-life.js";
import type { PoolClient } from "pg";

const columns = 'id,kind,goal_id as "goalId",title,status,data,version,updated_at as "updatedAt"';
const columns2 = columns;
export interface WriteSpec {
  insert?: { kind: StrategicKind; title: string; goalId: string | null };
  update?: { id: string; expected: number; title: string | null; status: string | null };
  prepared: Prepared; pinDossier?: { id: string; version: number }[] | null;
}
/** One transaction: record, revision, pinned sources and links either all exist or none does. */
async function writeRecord(pool: Pool, spec: WriteSpec) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const row = await writeRecordWith(client, spec);
    await client.query("commit");
    return row;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

/** Same write inside a transaction owned by the caller (Sprint 06.5 · confirmation of strategic proposals). */
export async function writeRecordWith(client: Pick<PoolClient, "query">, spec: WriteSpec) {
  {
    const { prepared } = spec;
    const written = spec.insert
      ? await client.query<StrategicRecord>(`insert into the_plan.strategic_records(kind,title,data,goal_id,status) values ($1,$2,$3,$4,'active') returning ${columns2}`,
        [spec.insert.kind, spec.insert.title, JSON.stringify(prepared.data), spec.insert.goalId])
      : await client.query<StrategicRecord>(`update the_plan.strategic_records set title=coalesce($3,title),status=coalesce($4,status),data=coalesce($5,data),
          version=version+1,updated_at=clock_timestamp() where id=$1 and version=$2 returning ${columns2}`,
        [spec.update!.id, spec.update!.expected, spec.update!.title, spec.update!.status, prepared.data === null ? null : JSON.stringify(prepared.data)]);
    const row = written.rows[0];
    if (!row) throw new StrategicError(409, "Il record è cambiato. Ricarica la versione prima di salvare.");
    await client.query("insert into the_plan.strategic_revisions(record_id,version,snapshot) select id,version,to_jsonb(r) from the_plan.strategic_records r where id=$1", [row.id]);
    const pins = spec.pinDossier ?? (spec.insert?.kind === "dossier" ? dossierReferences(prepared.data as DecisionDossier) : null);
    if (pins?.length) await client.query(`insert into the_plan.strategic_decision_sources(dossier_id,dossier_version,source_id,source_version)
      select $1,$2,s.id,s.version from jsonb_to_recordset($3::jsonb) as s(id uuid, version integer)`, [row.id, row.version, JSON.stringify(pins)]);
    if (prepared.links.length) await client.query(`insert into the_plan.strategic_links(owner_id,owner_version,target_id,target_version,role)
      select $1,$2,l.id,l.version,l.role from jsonb_to_recordset($3::jsonb) as l(id uuid, version integer, role text) on conflict do nothing`, [row.id, row.version, JSON.stringify(prepared.links)]);
    await prepared.after?.(client as PoolClient, row);
    return row;
  }
}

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

export interface Prepared {
  data: unknown; links: { id: string; version: number; role: string }[];
  after?: (db: PoolClient, record: { id: string; version: number }) => Promise<void>;
}

export async function normalize(pool: Pool, kind: StrategicKind, input: unknown, recordId?: string, existing?: unknown): Promise<Prepared> {
  if (kind === "dossier") return { data: await evaluateDossier(pool, input), links: [] };
  if (kind === "vision") {
    const data = vision(input);
    if (data.goalIds.length) {
      const found = await pool.query("select id from the_plan.goals where id=any($1::uuid[])", [data.goalIds]);
      if (found.rowCount !== data.goalIds.length) throw new StrategicError(409, "Un obiettivo collegato alla visione non è più disponibile.");
    }
    return { data, links: [] };
  }
  if (kind === "scenario") {
    const simulated = await analyze(pool, input, recordId);
    return { data: { ...simulated, baseline: await baseline(pool), engineVersion: simulated.strategicAnalysis ? 4 : simulated.economicAnalysis ? 3 : simulated.temporalAnalysis ? 2 : 1 }, links: [] };
  }
  if (kind === "indicator") return { data: readIndicator(input), links: [] };
  if (kind === "season") {
    const data = readSeason(input);
    await checkSeasonReferences(pool, data);
    return { data, links: [] };
  }
  if (kind === "review-plan") return { data: readReviewPlan(input), links: [] };
  if (kind === "decision") return readDecision(pool, input);
  if (kind === "analysis") return readGuidedAnalysis(pool, input);
  const prepared = await readReview(pool, input, (existing ?? null) as ReviewData | null);
  const data = prepared.data;
  if (!prepared.capture) return { data, links: [] };
  const workspace = await captureWorkspace(pool, data.period);
  const { previous, diff, signalEvaluation, ...snapshot } = workspace;
  void previous; void signalEvaluation;
  data.snapshot = snapshot as ReviewSnapshot;
  data.diff = diff;
  if (!data.period) data.period = snapshot.period;
  return { data, links: reviewLinks(data.snapshot), after: (db, record) => markReviewed(db, data.signalKeys, record.id) };
}

export async function analyze(pool: Pool, input: unknown, recordId?: string) {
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
  app.get<{ Querystring: { archived?: string } }>("/strategic/horizon", ({ query }, reply) => respond(reply, () => readHorizon(pool, null, query.archived === "1")));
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
  app.get<{ Querystring: { goalId?: string } }>("/strategic/indicators", ({ query }, reply) => respond(reply, () => indicatorStatuses(pool, query.goalId ? id(query.goalId) : null)));
  app.get<{ Params: { id: string } }>("/strategic/seasons/:id/situation", ({ params }, reply) => respond(reply, () => seasonSituation(pool, id(params.id))));
  app.get<{ Querystring: { from?: string; to?: string } }>("/strategic/review/workspace", ({ query }, reply) => respond(reply, async () => {
    const period = query.from || query.to ? { from: date(query.from), to: date(query.to) } : null;
    if (period && period.to < period.from) invalid("La fine del periodo precede l’inizio.");
    const [workspace, signalEvaluation] = [await captureWorkspace(pool, period), await evaluateSignals(pool)];
    return { ...workspace, signalEvaluation };
  }));
  app.post<{ Querystring: { force?: string } }>("/strategic/signals/evaluate", ({ query }, reply) => respond(reply, () => evaluateSignals(pool, query.force === "1")));
  app.get<{ Querystring: { status?: string } }>("/strategic/signals", ({ query }, reply) => respond(reply, async () => {
    const statuses = (query.status ?? "open").split(",").map((entry) => choice(entry, ["open", "snoozed", "dismissed", "cleared", "reviewed"] as const));
    return { items: await listSignals(pool, statuses) };
  }));
  app.patch<{ Params: { id: string } }>("/strategic/signals/:id", ({ body, params }, reply) => respond(reply, () => updateSignal(pool, params.id, body)));
  app.get<{ Params: { id: string }; Querystring: { version?: string } }>("/strategic/records/:id/links", ({ params, query }, reply) =>
    respond(reply, () => recordLinks(pool, id(params.id), query.version ? version(Number(query.version)) : null)));
  app.get<{ Params: { id: string }; Querystring: { version?: string } }>("/strategic/dossiers/:id/outcome", ({ params, query }, reply) =>
    respond(reply, () => dossierOutcome(pool, id(params.id), query.version ? version(Number(query.version)) : null)));
  app.post("/strategic/decision-journal/from-dossier", ({ body }, reply) => respond(reply, async () => {
    const draft = await decisionFromDossier(pool, body);
    const prepared = await normalize(pool, "decision", { ...draft.data, context: "", reasons: "", alternatives: "", evidence: "", assumptions: "", risks: "", expected: "", observed: "", lessons: "" });
    return writeRecord(pool, { insert: { kind: "decision", title: draft.title, goalId: null }, prepared });
  }, 201));
  app.get<{ Querystring: { sections?: string } }>("/strategic/life/context", ({ query }, reply) => respond(reply, () =>
    readStrategicLife(pool, query.sections ? query.sections.split(",").map((entry) => choice(entry, lifeSections) as StrategicLifeSection) : lifeSections)));
  app.post("/strategic/records", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const kind = choice(raw.kind, kinds);
    const title = text(raw.title, 160, true);
    const prepared = await normalize(pool, kind, raw.data);
    const goalId = kind === "indicator" ? id(text(raw.goalId, 36, true)) : null;
    return writeRecord(pool, { insert: { kind, title, goalId }, prepared });
  }, 201));
  app.patch<{ Params: { id: string } }>("/strategic/records/:id", ({ body, params }, reply) => respond(reply, async () => {
    const raw = object(body);
    const recordId = id(params.id);
    const expected = version(raw.version);
    const found = await pool.query<{ kind: StrategicKind; data: unknown }>("select kind,data from the_plan.strategic_records where id=$1", [recordId]);
    if (!found.rows[0]) throw new StrategicError(404, "Record non trovato.");
    const title = raw.title === undefined ? null : text(raw.title, 160, true);
    const status = raw.status === undefined ? null : choice(raw.status, statuses);
    const prepared = raw.data === undefined ? null : await normalize(pool, found.rows[0].kind, raw.data, recordId, found.rows[0].data);
    if (title === null && status === null && prepared === null) invalid("Nessuna modifica da salvare.");
    const dossier = found.rows[0].kind === "dossier";
    return writeRecord(pool, { update: { id: recordId, expected, title, status }, prepared: prepared ?? { data: null, links: [] },
      pinDossier: dossier ? dossierReferences((prepared?.data ?? found.rows[0].data) as DecisionDossier) : null });
  }));

}
