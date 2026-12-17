import type { Pool, PoolClient } from "pg";
import type { DecisionCondition, DecisionDossier } from "../../../../packages/contracts/strategy/decision-lab.js";
import type { ReviewData, ReviewPlanData, SeasonData, SignalEvaluation, StrategicSignal } from "../../../../packages/contracts/strategy/strategic-life.js";
import { evaluateDossier } from "../decision/dossier.js";
import { captureImpactSnapshot } from "../decision/impact.js";
import { captureEconomicSnapshot } from "../economic/snapshot.js";
import { relationIssues } from "../strategic/goals.js";
import { StrategicError, choice, date, id, invalid, object, version } from "../strategic/validation.js";
import { plusDay } from "../mission/planning.js";
import { captureTimeSnapshot } from "../strategic/timeSnapshot.js";
import { evaluateConditions } from "./conditions.js";
import { evidenceHash, nextDue, today } from "./common.js";
import { indicatorStatuses } from "./indicators.js";
import { economicSituation } from "./situation.js";
import { seasonSituation } from "./seasons.js";

export interface Candidate {
  key: string; origin: StrategicSignal["origin"]; subjectKind: string; subjectId: string | null;
  title: string; reason: string; evidence: Record<string, unknown>;
}
interface Collected { candidates: Candidate[]; groups: Set<string>; unevaluable: SignalEvaluation["unevaluable"]; skipped: string[] }
interface Stored<T> { id: string; version: number; title: string; data: T }

const operatorText = { lt: "<", lte: "≤", eq: "=", gte: "≥", gt: ">" } as const;
const describe = (condition: DecisionCondition) => `${operatorText[condition.operator]} ${String(condition.target)}`;

async function records<T>(pool: Pool, kind: string, limit: number, filter = ""): Promise<Stored<T>[]> {
  const { rows } = await pool.query<Stored<T>>(`select id,version,title,data from the_plan.strategic_records
    where kind=$1 and status='active' ${filter} order by updated_at desc,id limit $2`, [kind, limit]);
  return rows;
}

function conditionCandidates(subjectKind: string, owner: { id: string; title: string }, results: { condition: DecisionCondition; status: string; observed: unknown }[], into: Collected) {
  for (const result of results) {
    if (result.status === "unknown") into.unevaluable.push({ source: `${subjectKind}:${owner.title}`, title: result.condition.title, reason: "Il dato osservato non è disponibile." });
    if (result.status !== "met") continue;
    into.candidates.push({ key: `condition:${subjectKind}:${owner.id}:${result.condition.id}`, origin: "adaptive", subjectKind, subjectId: owner.id,
      title: `Condizione soddisfatta: ${result.condition.title}`,
      reason: `In «${owner.title}» la condizione di rivalutazione è soddisfatta: osservato ${String(result.observed)}, soglia ${describe(result.condition)}.${result.condition.response ? ` Risposta prevista: ${result.condition.response}` : ""}`,
      evidence: { observed: result.observed, operator: result.condition.operator, target: result.condition.target } });
  }
}

/** Gathers what deserves a second look right now. Reads only: nothing here modifies the plan. */
export async function collectCandidates(pool: Pool, now = today(), includeEconomy = true): Promise<Collected> {
  const out: Collected = { candidates: [], groups: new Set(), unevaluable: [], skipped: [] };
  const run = async (group: string, work: () => Promise<void>, label: string) => {
    try { const before = out.candidates.length; await work(); void before; out.groups.add(group); }
    catch (error) {
      if (error instanceof StrategicError && error.status < 500) out.skipped.push(`${label}: ${error.message}`);
      else out.skipped.push(`${label}: valutazione non disponibile.`);
    }
  };
  const plans = await records<ReviewPlanData>(pool, "review-plan", 20);
  const adaptive = plans.some((plan) => plan.data.adaptive);

  await run("periodic", async () => {
    for (const plan of plans.filter((entry) => entry.data.periodic)) {
      const { rows } = await pool.query<{ date: string }>(`select data->>'date' as date from the_plan.strategic_records
        where kind='review' and data->>'planId'=$1 and data->>'phase'='completed' order by data->>'date' desc limit 1`, [plan.id]);
      const due = rows[0] ? nextDue(plan.data.cadence, rows[0].date, plan.data.intervalDays) : plan.data.anchor;
      if (due && now >= due) out.candidates.push({ key: `periodic:${plan.id}:${due}`, origin: "periodic", subjectKind: "review-plan", subjectId: plan.id,
        title: `Revisione ${plan.data.cadence.toLowerCase()} prevista`,
        reason: `La revisione «${plan.title}» era prevista dal ${due}${rows[0] ? `, dopo l’ultima conclusa il ${rows[0].date}` : ""}.`,
        evidence: { due, last: rows[0]?.date ?? null, cadence: plan.data.cadence } });
    }
  }, "Revisioni periodiche");

  await run("checkpoint", async () => {
    const reviews = await records<ReviewData>(pool, "review", 100);
    const latest = reviews.reduce((best, entry) => entry.data.phase !== "draft" && entry.data.date > best ? entry.data.date : best, "");
    for (const review of reviews) {
      if (review.data.phase === "draft") continue;
      const points = review.data.checkpoints?.length ? review.data.checkpoints : review.data.next ? [{ id: "next", date: review.data.next, title: "Prossimo checkpoint" }] : [];
      for (const point of points) if (point.date <= now && latest < point.date) out.candidates.push({
        key: `checkpoint:${review.id}:${point.id}:${point.date}`, origin: "checkpoint", subjectKind: "review", subjectId: review.id,
        title: `Checkpoint raggiunto: ${point.title}`, reason: `Dopo la revisione «${review.title}» era previsto un nuovo controllo il ${point.date}. Nessuna revisione successiva lo ha considerato.`,
        evidence: { date: point.date, review: review.id } });
    }
    const decisions = await records<{ expectedAt?: string | null; outcomeStatus?: string; decision?: string }>(pool, "decision", 100);
    for (const entry of decisions) if (entry.data.expectedAt && entry.data.expectedAt <= now && (!entry.data.outcomeStatus || entry.data.outcomeStatus === "pending")) {
      out.candidates.push({ key: `decision:${entry.id}:${entry.data.expectedAt}`, origin: "checkpoint", subjectKind: "decision", subjectId: entry.id,
        title: `Esito da verificare: ${entry.title}`, reason: `Dal ${entry.data.expectedAt} è atteso l’esito di questa decisione, ma non è stato registrato.`, evidence: { expectedAt: entry.data.expectedAt } });
    }
  }, "Checkpoint");
  if (!adaptive) return out;

  await run("condition", async () => {
    for (const dossier of await records<DecisionDossier>(pool, "dossier", 30)) {
      if (!dossier.data.conditions?.length) continue;
      try {
        const conditions = includeEconomy ? dossier.data.conditions : dossier.data.conditions.filter((condition) => !condition.source.startsWith("economic-"));
        const current = await evaluateDossier(pool, includeEconomy ? dossier.data : {
          ...dossier.data, conditions, alternatives: dossier.data.alternatives.map((alternative) => ({ ...alternative, scenario: null })), sensitivity: null,
        });
        conditionCandidates("dossier", dossier, current.result.conditions.map((entry) => ({
          condition: dossier.data.conditions.find((item) => item.id === entry.id)!, status: entry.status, observed: entry.observed })), out);
        for (const risk of dossier.data.risks ?? []) if (risk.status !== "closed" && risk.checkpoint && risk.checkpoint <= now) out.candidates.push({
          key: `risk:${dossier.id}:${risk.id}:${risk.checkpoint}`, origin: "adaptive", subjectKind: "dossier", subjectId: dossier.id,
          title: `Rischio da riesaminare: ${risk.title}`, reason: `Il checkpoint del rischio previsto per il ${risk.checkpoint} è stato raggiunto in «${dossier.title}».`,
          evidence: { checkpoint: risk.checkpoint, status: risk.status, impact: risk.impact } });
      } catch {
        out.unevaluable.push({ source: `dossier:${dossier.title}`, title: dossier.title, reason: "Una fonte collegata non è più disponibile." });
      }
    }
    for (const entry of await records<{ reevaluation?: DecisionCondition[] }>(pool, "decision", 60)) {
      if (entry.data.reevaluation?.length) conditionCandidates("decision", entry, await evaluateConditions(pool, entry.data.reevaluation), out);
    }
    for (const entry of await records<SeasonData>(pool, "season", 20)) {
      if (entry.data.reevaluation?.length) conditionCandidates("season", entry, await evaluateConditions(pool, entry.data.reevaluation), out);
    }
  }, "Condizioni di rivalutazione");

  await run("indicator", async () => {
    for (const item of (await indicatorStatuses(pool)).items) {
      if (item.evidence === "missing" && item.mode === "quantitative") out.unevaluable.push({ source: `indicator:${item.goalTitle}`, title: item.title, reason: "Informazione mancante: manca il valore corrente." });
      item.thresholds.forEach((entry, index) => { if (entry.status === "met") out.candidates.push({
        key: `indicator:${item.id}:threshold:${index}`, origin: "adaptive", subjectKind: "indicator", subjectId: item.id,
        title: `Soglia dell’indicatore: ${item.title}`,
        reason: `«${item.title}» (${item.goalTitle}) vale ${item.current} ${item.unit}: soglia ${operatorText[entry.operator]} ${entry.value} raggiunta.${entry.response ? ` ${entry.response}` : ""}`,
        evidence: { current: item.current, threshold: entry.value, operator: entry.operator } }); });
      if (item.stale) out.candidates.push({ key: `indicator:${item.id}:stale:${item.nextExpected ?? "never"}`, origin: "adaptive", subjectKind: "indicator", subjectId: item.id,
        title: `Rilevazione scaduta: ${item.title}`, reason: `«${item.title}» doveva essere rilevato ${item.every === "week" ? "ogni settimana" : "ogni mese"}${item.measuredAt ? `: ultima rilevazione il ${item.measuredAt}` : ": nessuna rilevazione registrata"}.`,
        evidence: { measuredAt: item.measuredAt, nextExpected: item.nextExpected } });
      if (item.goalOverdue) out.candidates.push({ key: `indicator:${item.id}:overdue:${item.goalTargetDate}`, origin: "adaptive", subjectKind: "indicator", subjectId: item.id,
        title: `Data dell’obiettivo superata: ${item.goalTitle}`, reason: `La data prevista (${item.goalTargetDate}) è passata e l’indicatore «${item.title}» non indica il traguardo raggiunto.`,
        evidence: { targetDate: item.goalTargetDate, reached: item.reached } });
    }
  }, "Indicatori");

  await run("relation", async () => {
    for (const issue of await relationIssues(pool)) if (issue.code !== "conflicting-pair") out.candidates.push({
      key: `relation:${issue.code}:${issue.from}:${issue.to}:${issue.kind}`, origin: "adaptive", subjectKind: "goal", subjectId: issue.from,
      title: issue.code === "delayed-prerequisite" ? "Un prerequisito è in ritardo" : issue.code === "inactive-prerequisite" ? "Un prerequisito è sospeso"
        : issue.code === "archived-reference" ? "Riferimento obsoleto" : "Dipendenze circolari", reason: issue.message, evidence: { code: issue.code } });
    const { rows } = await pool.query<{ id: string; title: string; target: string }>(`select id,title,target_date::text as target from the_plan.goals
      where archived_at is null and status in ('PLANNED','ACTIVE') and target_date < $1::date order by target_date limit 50`, [now]);
    for (const goal of rows) out.candidates.push({ key: `goal:${goal.id}:overdue:${goal.target}`, origin: "adaptive", subjectKind: "goal", subjectId: goal.id,
      title: `Data superata: ${goal.title}`, reason: `La data indicativa o precisa dell’obiettivo (${goal.target}) è passata e l’obiettivo non è raggiunto, sospeso o archiviato. Puoi spostarla, sospenderlo o cambiare direzione.`,
      evidence: { targetDate: goal.target } });
  }, "Obiettivi e relazioni");

  await run("season", async () => {
    for (const season of await records<SeasonData>(pool, "season", 10)) {
      if (season.data.to < now) out.candidates.push({ key: `season:${season.id}:ended`, origin: "adaptive", subjectKind: "season", subjectId: season.id,
        title: `Stagione conclusa: ${season.title}`, reason: `Il periodo della stagione si è concluso il ${season.data.to} e la stagione è ancora attiva.`, evidence: { to: season.data.to } });
      else if (season.data.from <= now && season.data.rules?.length) {
        const situation = await seasonSituation(pool, season.id, includeEconomy);
        for (const result of situation.rules) if (result.status === "unmet") out.candidates.push({
          key: `season:${season.id}:rule:${result.rule.id}`, origin: "adaptive", subjectKind: "season", subjectId: season.id,
          title: `Regola della stagione non rispettata: ${result.rule.title}`,
          reason: `In «${season.title}» la regola «${result.rule.title}» non è soddisfatta: osservato ${result.observed}.`, evidence: { observed: result.observed, value: result.rule.value } });
        for (const reason of situation.unavailable) out.unevaluable.push({ source: `season:${season.title}`, title: season.title, reason });
      }
    }
  }, "Stagioni");

  await run("source", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { rows } = await pool.query<{ id: string; title: string; pinned: number; current: number; data: Record<string, any> }>(`
      select distinct s.id,s.title,d.source_version as pinned,s.version as current,s.data
      from the_plan.strategic_decision_sources d
      join the_plan.strategic_records dos on dos.id=d.dossier_id and dos.version=d.dossier_version and dos.kind='dossier' and dos.status='active'
      join the_plan.strategic_records s on s.id=d.source_id and s.kind='scenario' and s.status='active' order by s.id limit 10`);
    let impact: string | null = null;
    for (const scenario of rows) {
      if (scenario.current > scenario.pinned) out.candidates.push({ key: `source:${scenario.id}:version:${scenario.current}`, origin: "adaptive", subjectKind: "scenario", subjectId: scenario.id,
        title: `Scenario aggiornato: ${scenario.title}`, reason: `Un dossier usa la versione V${scenario.pinned} ma lo scenario è alla V${scenario.current}.`, evidence: { pinned: scenario.pinned, current: scenario.current } });
      const time = scenario.data.temporalAnalysis?.snapshot, economy = scenario.data.economicAnalysis?.snapshot, strategy = scenario.data.strategicAnalysis?.snapshot;
      const changed: string[] = [];
      try {
        if (time && (await captureTimeSnapshot(pool, time.from, time.to, time.selection)).fingerprint !== time.fingerprint) changed.push("tempo");
        if (includeEconomy && economy && (await captureEconomicSnapshot(pool, economy.from, economy.to, economy.selection)).fingerprint !== economy.fingerprint) changed.push("economia");
        if (strategy) { impact ??= (await captureImpactSnapshot(pool)).fingerprint; if (impact !== strategy.fingerprint) changed.push("strategia"); }
      } catch { out.unevaluable.push({ source: `scenario:${scenario.title}`, title: scenario.title, reason: "Non è stato possibile confrontare la fotografia con i dati correnti." }); }
      if (changed.length) out.candidates.push({ key: `source:${scenario.id}:snapshot:${scenario.current}`, origin: "adaptive", subjectKind: "scenario", subjectId: scenario.id,
        title: `Fotografia obsoleta: ${scenario.title}`, reason: `I dati di ${changed.join(", ")} sono cambiati dopo la fotografia usata dallo scenario utilizzato da un dossier.`, evidence: { changed } });
    }
  }, "Fotografie degli scenari");

  if (includeEconomy) await run("economy", async () => {
    const economy = await economicSituation(pool, now, plusDay(now, 90));
    if (economy.original.firstBelowReserve) out.candidates.push({ key: `economy:reserve:${economy.original.firstBelowReserve}`, origin: "adaptive", subjectKind: "economy", subjectId: null,
      title: "La riserva economica viene superata", reason: `Con i movimenti registrati la liquidità scende sotto la riserva dichiarata dal ${economy.original.firstBelowReserve}.`,
      evidence: { day: economy.original.firstBelowReserve, reserveCents: economy.reserveCents } });
    else if (economy.original.minimum === null) out.unevaluable.push({ source: "economy", title: "Liquidità prossimi 90 giorni", reason: "Manca una rilevazione dei saldi: la soglia economica non è valutabile." });
  }, "Soglie economiche");
  return out;
}

const columns = `id,key,origin,subject_kind as "subjectKind",subject_id as "subjectId",title,reason,evidence,status,seen_count as "seenCount",
  first_seen_at as "firstSeenAt",last_seen_at as "lastSeenAt",snoozed_until::text as "snoozedUntil",handled_at as "handledAt",review_id as "reviewId",version`;

/** Persists the candidates. A key is one signal for as long as the condition lasts: no duplicates, rinvii kept, cleared when the condition goes away. */
export async function persistSignals(pool: Pool, collected: Collected, now = today()): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(84782704)");
    const { rows } = await client.query<{ id: string; key: string; status: string; evidenceHash: string; snoozedUntil: string | null }>(
      `select id,key,status,evidence_hash as "evidenceHash",snoozed_until::text as "snoozedUntil" from the_plan.strategic_signals where status<>'cleared' or last_seen_at > now() - interval '120 days'`);
    const existing = new Map(rows.map((row) => [row.key, row]));
    const present = new Set<string>();
    for (const candidate of collected.candidates) {
      if (present.has(candidate.key)) continue;
      present.add(candidate.key);
      const hash = evidenceHash(candidate.evidence);
      const known = existing.get(candidate.key);
      const payload = [candidate.title, candidate.reason, JSON.stringify(candidate.evidence), hash];
      if (!known) {
        await client.query(`insert into the_plan.strategic_signals(key,origin,subject_kind,subject_id,title,reason,evidence,evidence_hash)
          values ($1,$2,$3,$4,$5,$6,$7,$8)`, [candidate.key, candidate.origin, candidate.subjectKind, candidate.subjectId, ...payload]);
        continue;
      }
      const reopen = known.status === "cleared" || (known.status === "snoozed" && known.snoozedUntil !== null && known.snoozedUntil <= now)
        || ((known.status === "dismissed" || known.status === "reviewed") && known.evidenceHash !== hash);
      await client.query(`update the_plan.strategic_signals set title=$2,reason=$3,evidence=$4,evidence_hash=$5,last_seen_at=now(),seen_count=seen_count+1,
        status=case when $6 then 'open' else status end,snoozed_until=case when $6 then null else snoozed_until end,
        handled_at=case when $6 then null else handled_at end,review_id=case when $6 then null else review_id end,
        first_seen_at=case when $7 then now() else first_seen_at end,version=version+case when $6 then 1 else 0 end where id=$1`,
      [known.id, ...payload.slice(0, 2), payload[2], hash, reopen, known.status === "cleared"]);
    }
    for (const row of rows) {
      const group = row.key.split(":")[0]!;
      if (!present.has(row.key) && row.status !== "cleared" && collected.groups.has(group)) {
        await client.query("update the_plan.strategic_signals set status='cleared',last_seen_at=now(),version=version+1 where id=$1", [row.id]);
      }
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function listSignals(db: Pool | PoolClient, statuses: string[] = ["open"], limit = 100): Promise<StrategicSignal[]> {
  const { rows } = await db.query<StrategicSignal>(`select ${columns} from the_plan.strategic_signals where status=any($1::text[])
    order by case origin when 'periodic' then 0 when 'checkpoint' then 1 else 2 end,first_seen_at,id limit $2`, [statuses, limit]);
  return rows;
}

let last: { at: number; result: SignalEvaluation } | null = null;
/** Evaluated on access. Repeated opens within a few seconds share the result; `force` always recomputes. */
export async function evaluateSignals(pool: Pool, force = false): Promise<SignalEvaluation> {
  if (!force && last && Date.now() - last.at < 15000) return { ...last.result, open: await listSignals(pool) };
  const collected = await collectCandidates(pool);
  await persistSignals(pool, collected);
  const counts = await pool.query<{ status: string; count: number }>("select status,count(*)::int as count from the_plan.strategic_signals group by status");
  const count = (status: string) => counts.rows.find((row) => row.status === status)?.count ?? 0;
  const result: SignalEvaluation = { evaluatedAt: new Date().toISOString(), open: await listSignals(pool), snoozed: count("snoozed"), dismissed: count("dismissed"),
    unevaluable: collected.unevaluable.slice(0, 50), skipped: collected.skipped };
  last = { at: Date.now(), result };
  return result;
}
export const resetSignalCache = () => { last = null; };

export async function updateSignal(pool: Pool, signalId: string, input: unknown): Promise<StrategicSignal> {
  const body = object(input);
  const action = choice(body.action, ["snooze", "dismiss", "reopen"]);
  const expected = version(body.version);
  const until = action === "snooze" ? date(body.until) : null;
  if (until && (until <= today() || until > plusDay(today(), 366))) invalid("Scegli una data futura entro un anno.");
  const { rows } = await pool.query<StrategicSignal>(`update the_plan.strategic_signals set
      status=case $3 when 'snooze' then 'snoozed' when 'dismiss' then 'dismissed' else 'open' end,
      snoozed_until=$4::date,handled_at=case $3 when 'reopen' then null else now() end,version=version+1
    where id=$1 and version=$2 and status<>'cleared' returning ${columns}`, [id(signalId), expected, action, until]);
  if (!rows[0]) throw new StrategicError(409, "La segnalazione è cambiata. Aggiorna l’elenco.");
  resetSignalCache();
  return rows[0];
}

export async function markReviewed(db: Pick<PoolClient, "query">, keys: string[], reviewId: string) {
  if (!keys.length) return;
  await db.query(`update the_plan.strategic_signals set status='reviewed',handled_at=now(),review_id=$2,version=version+1
    where key=any($1::text[]) and status in ('open','snoozed')`, [keys, reviewId]);
  resetSignalCache();
}
