import type { Pool } from "pg";
import type { DecisionDossier } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { DecisionJournalData, DossierOutcome, RecordLinks } from "../../../../packages/contracts/strategy/strategic-life.js";
import { evaluateDossier } from "../decision/dossier.js";
import { decisionRef } from "../decision/validation.js";
import { choice, date, id, invalid, object, StrategicError, text, version } from "../strategic/validation.js";
import { today } from "./common.js";
import { readStandaloneConditions } from "./conditions.js";

const fields = ["context", "reasons", "alternatives", "evidence", "assumptions", "risks", "expected", "observed", "lessons"] as const;

/**
 * Validates a journal entry. The text fields describe what was known and decided at the time and are kept as written:
 * the linked dossier is a pinned revision, so the information of that moment never changes when today's data does.
 */
export async function readDecision(pool: Pool, value: unknown): Promise<{ data: DecisionJournalData; links: { id: string; version: number; role: string }[] }> {
  const raw = object(value);
  const dossier = decisionRef(raw.dossier);
  if (dossier) {
    const found = await pool.query("select 1 from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id where r.record_id=$1 and r.version=$2 and s.kind='dossier'",
      [dossier.id, dossier.version]);
    if (!found.rowCount) throw new StrategicError(409, "La versione del dossier non è disponibile.");
  }
  const texts = Object.fromEntries(fields.map((field) => [field, text(raw[field] ?? "", 4000)])) as Record<(typeof fields)[number], string>;
  const data: DecisionJournalData = {
    date: date(raw.date), ...texts, decision: text(raw.decision, 4000, true), dossier,
    reevaluation: readStandaloneConditions(raw.reevaluation),
    expectedAt: raw.expectedAt == null || raw.expectedAt === "" ? null : date(raw.expectedAt),
    outcomeStatus: raw.outcomeStatus === undefined ? "pending" : choice(raw.outcomeStatus, ["pending", "as-expected", "partial", "different", "unknown"]),
  };
  return { data, links: dossier ? [{ ...dossier, role: "dossier" }] : [] };
}

/** A journal entry that points to a dossier version and copies nothing else from it. */
export async function decisionFromDossier(pool: Pool, value: unknown) {
  const raw = object(value);
  const dossierId = id(text(raw.dossierId, 36, true)), dossierVersion = version(raw.version);
  const { rows } = await pool.query<{ title: string; data: DecisionDossier }>(`select r.snapshot->>'title' as title,r.snapshot->'data' as data
    from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id
    where r.record_id=$1 and r.version=$2 and s.kind='dossier'`, [dossierId, dossierVersion]);
  const dossier = rows[0];
  if (!dossier) throw new StrategicError(404, "Versione del dossier non trovata.");
  const decision = (dossier.data.decision || dossier.data.conclusion || "").trim();
  if (!decision) invalid("Il dossier non riporta ancora una decisione o una conclusione da registrare.");
  const title = raw.title === undefined ? dossier.title : text(raw.title, 160, true);
  return { title, data: { date: today(), decision, dossier: { id: dossierId, version: dossierVersion } } };
}

const key = (rows: { id: string; status: string; observed: unknown }[]) => JSON.stringify(rows.map((row) => [row.id, row.status, row.observed]));
const scores = (dossier: DecisionDossier) => Object.fromEntries(dossier.result.matrix.map((row) => [row.id, row.score]));

/** The outcome recorded in a dossier revision against what the same dossier says if evaluated today. The archived one is never overwritten. */
export async function dossierOutcome(pool: Pool, recordId: string, requested: number | null): Promise<DossierOutcome> {
  const { rows } = await pool.query<{ id: string; version: number; currentVersion: number; createdAt: string; data: DecisionDossier }>(`
    select r.record_id as id,r.version,s.version as "currentVersion",r.created_at as "createdAt",r.snapshot->'data' as data
    from the_plan.strategic_revisions r join the_plan.strategic_records s on s.id=r.record_id
    where s.id=$1 and s.kind='dossier' and r.version=coalesce($2::integer,s.version)`, [recordId, requested]);
  const row = rows[0];
  if (!row) throw new StrategicError(404, "Dossier non trovato.");
  const archived = { conditions: row.data.result?.conditions ?? [], scores: row.data.result ? scores(row.data) : {} };
  try {
    const current = await evaluateDossier(pool, row.data);
    const now = { conditions: current.result.conditions, scores: scores(current) };
    return { id: row.id, version: row.version, currentVersion: row.currentVersion, archivedAt: row.createdAt, archived, current: now,
      changed: key(archived.conditions) !== key(now.conditions) || JSON.stringify(archived.scores) !== JSON.stringify(now.scores), unavailable: null };
  } catch (error) {
    return { id: row.id, version: row.version, currentVersion: row.currentVersion, archivedAt: row.createdAt, archived, current: null, changed: false,
      unavailable: error instanceof StrategicError ? error.message : "Una fonte del dossier non è disponibile." };
  }
}

export async function recordLinks(pool: Pool, recordId: string, requested: number | null): Promise<RecordLinks> {
  const params = [recordId, requested];
  const [outbound, inbound] = await Promise.all([
    pool.query(`select s.id,l.target_version as version,s.kind,s.title,l.role from the_plan.strategic_links l join the_plan.strategic_records s on s.id=l.target_id
      where l.owner_id=$1 and ($2::integer is null or l.owner_version=$2)
      union all select s.id,d.source_version,s.kind,s.title,'source' from the_plan.strategic_decision_sources d join the_plan.strategic_records s on s.id=d.source_id
      where d.dossier_id=$1 and ($2::integer is null or d.dossier_version=$2) order by title limit 100`, params),
    pool.query(`select s.id,l.owner_version as version,s.kind,s.title,l.role from the_plan.strategic_links l join the_plan.strategic_records s on s.id=l.owner_id
      where l.target_id=$1 and ($2::integer is null or l.target_version=$2)
      union all select s.id,d.dossier_version,s.kind,s.title,'source' from the_plan.strategic_decision_sources d join the_plan.strategic_records s on s.id=d.dossier_id
      where d.source_id=$1 and ($2::integer is null or d.source_version=$2) order by title limit 100`, params),
  ]);
  return { outbound: outbound.rows, inbound: inbound.rows };
}
