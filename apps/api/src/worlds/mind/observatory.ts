import type {
  MindCheckin,
  MindCrossWorldSignal,
  MindObservatoryMetricSummary,
  MindObservatoryReport,
} from "@the-plan/contracts/world-mind";
import {
  cleanTags,
  conflict,
  expectedVersion,
  invalid,
  notFound,
  objectValue,
  optionalId,
  optionalIsoTimestamp,
  optionalScore,
  text,
  uuidValue,
  type Queryable,
} from "./common.js";
import { getEntry } from "./entries.js";
import { getVaultSummary } from "./vault.js";

/**
 * Sprint 07.F · Mental Observatory Engine.
 * Lightweight deterministic aggregation over voluntary annotations.
 * Never fabricates missing data, never computes an overall mental-health score, never diagnoses, never claims causation.
 */
const CHECKIN_COLUMNS = `c.id, c.recorded_at as "recordedAt", c.emotions, c.energy, c.stress, c.sleep_quality as "sleepQuality",
  c.focus, c.rest, c.mental_load as "mentalLoad", c.motivation, c.context_note as "contextNote",
  c.entry_id as "entryId", e.title as "entryTitle", c.share_with_jarvis as "shareWithJarvis",
  c.version, c.created_at as "createdAt", c.updated_at as "updatedAt"`;

const METRIC_SPECS: readonly { key: MindObservatoryMetricSummary["key"]; label: string }[] = [
  { key: "energy", label: "Energia percepita" },
  { key: "stress", label: "Stress percepito" },
  { key: "sleepQuality", label: "Qualità del sonno" },
  { key: "focus", label: "Concentrazione" },
  { key: "rest", label: "Riposo" },
  { key: "mentalLoad", label: "Carico mentale" },
  { key: "motivation", label: "Motivazione" },
];

/** Pure deterministic summary over check-ins: easily testable and 100% transparent. */
export function summarizeCheckins(checkins: readonly MindCheckin[], days: number): Omit<MindObservatoryReport, "crossWorldAuthorized" | "crossWorldSignals"> {
  const metrics: MindObservatoryMetricSummary[] = METRIC_SPECS.map(({ key, label }) => {
    const vals = checkins.map((c) => c[key]).filter((v): v is number => typeof v === "number");
    if (vals.length === 0) {
      return { key, label, count: 0, average: null, min: null, max: null };
    }
    const sum = vals.reduce((acc, v) => acc + v, 0);
    return {
      key,
      label,
      count: vals.length,
      average: Math.round((sum / vals.length) * 10) / 10,
      min: Math.min(...vals),
      max: Math.max(...vals),
    };
  });

  const emotionCounts = new Map<string, { emotion: string; count: number }>();
  for (const c of checkins) {
    for (const rawEmotion of c.emotions) {
      const normalized = rawEmotion.trim().toLowerCase();
      if (!normalized) continue;
      const prev = emotionCounts.get(normalized);
      if (prev) prev.count += 1;
      else emotionCounts.set(normalized, { emotion: rawEmotion.trim(), count: 1 });
    }
  }
  const emotionDistribution = [...emotionCounts.values()].sort((a, b) => b.count - a.count || a.emotion.localeCompare(b.emotion));

  // Strictly descriptive recurrences (never causal claims, never clinical statements).
  const recurrences: string[] = [];
  if (checkins.length >= 2) {
    const topEmotion = emotionDistribution[0];
    if (topEmotion && topEmotion.count >= 2) {
      recurrences.push(`Emozione annotata più spesso nel periodo: «${topEmotion.emotion}» (${topEmotion.count} volte su ${checkins.length} check-in).`);
    }
    const highLoadDays = checkins.filter((c) => c.mentalLoad !== null && c.mentalLoad >= 4);
    if (highLoadDays.length >= 2) {
      const withLowRest = highLoadDays.filter((c) => c.rest !== null && c.rest <= 2).length;
      if (withLowRest >= 2) {
        recurrences.push(`In ${withLowRest} annotazioni su ${highLoadDays.length} con carico mentale ≥ 4/5 hai segnalato anche riposo ≤ 2/5 (co-occorrenza descrittiva, non causale).`);
      }
    }
    const withGoodSleep = checkins.filter((c) => c.sleepQuality !== null && c.sleepQuality >= 4 && c.energy !== null && c.energy >= 4).length;
    if (withGoodSleep >= 2) {
      recurrences.push(`In ${withGoodSleep} annotazioni del periodo qualità del sonno ≥ 4/5 ed energia ≥ 4/5 compaiono insieme.`);
    }
  }

  return {
    days,
    totalCheckins: checkins.length,
    checkins: [...checkins],
    metrics,
    emotionDistribution,
    recurrences,
    note: "Riepilogo descrittivo delle sole annotazioni volontarie registrate. Nessun punteggio complessivo e nessuna diagnosi.",
  };
}

export async function getCheckin(db: Queryable, id: string, lock = false): Promise<MindCheckin> {
  const { rows } = await db.query<MindCheckin>(
    `select ${CHECKIN_COLUMNS}
     from the_plan.mind_checkins c
     left join the_plan.mind_entries e on e.id = c.entry_id and e.deleted_at is null
     where c.id = $1${lock ? " for update of c" : ""}`,
    [uuidValue(id)],
  );
  if (!rows[0]) notFound("Check-in");
  return rows[0];
}

export async function createCheckin(db: Queryable, raw: unknown): Promise<MindCheckin> {
  const body = objectValue(raw);
  const emotions = cleanTags(body.emotions, 12, 32);
  const energy = optionalScore(body.energy, "Energia");
  const stress = optionalScore(body.stress, "Stress");
  const sleepQuality = optionalScore(body.sleepQuality, "Sonno");
  const focus = optionalScore(body.focus, "Concentrazione");
  const rest = optionalScore(body.rest, "Riposo");
  const mentalLoad = optionalScore(body.mentalLoad, "Carico mentale");
  const motivation = optionalScore(body.motivation, "Motivazione");
  const contextNote = text(body.contextNote, "contesto", 2000);
  const entryId = optionalId(body.entryId);
  if (entryId) await getEntry(db, entryId);
  const recordedAt = optionalIsoTimestamp(body.recordedAt, "data check-in") ?? new Date().toISOString();
  const shareWithJarvis = body.shareWithJarvis === true;

  const hasAnySignal = emotions.length > 0 || contextNote.trim().length > 0 ||
    [energy, stress, sleepQuality, focus, rest, mentalLoad, motivation].some((v) => v !== null);
  if (!hasAnySignal) {
    invalid("Compila almeno un'emozione, una percezione o una breve nota di contesto.");
  }

  const { rows } = await db.query<{ id: string }>(
    `insert into the_plan.mind_checkins
      (recorded_at, emotions, energy, stress, sleep_quality, focus, rest, mental_load, motivation, context_note, entry_id, share_with_jarvis)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     returning id`,
    [recordedAt, emotions, energy, stress, sleepQuality, focus, rest, mentalLoad, motivation, contextNote, entryId, shareWithJarvis],
  );
  return getCheckin(db, rows[0]!.id);
}

export async function updateCheckin(db: Queryable, id: string, raw: unknown): Promise<MindCheckin> {
  const body = objectValue(raw);
  const current = await getCheckin(db, id, true);
  if (current.version !== expectedVersion(body)) {
    conflict("Questo check-in è stato aggiornato altrove.", current);
  }
  const emotions = body.emotions === undefined ? current.emotions : cleanTags(body.emotions, 12, 32);
  const energy = body.energy === undefined ? current.energy : optionalScore(body.energy, "Energia");
  const stress = body.stress === undefined ? current.stress : optionalScore(body.stress, "Stress");
  const sleepQuality = body.sleepQuality === undefined ? current.sleepQuality : optionalScore(body.sleepQuality, "Sonno");
  const focus = body.focus === undefined ? current.focus : optionalScore(body.focus, "Concentrazione");
  const rest = body.rest === undefined ? current.rest : optionalScore(body.rest, "Riposo");
  const mentalLoad = body.mentalLoad === undefined ? current.mentalLoad : optionalScore(body.mentalLoad, "Carico mentale");
  const motivation = body.motivation === undefined ? current.motivation : optionalScore(body.motivation, "Motivazione");
  const contextNote = body.contextNote === undefined ? current.contextNote : text(body.contextNote, "contesto", 2000);
  const entryId = body.entryId === undefined ? current.entryId : optionalId(body.entryId);
  if (entryId) await getEntry(db, entryId);
  const recordedAt = body.recordedAt === undefined ? current.recordedAt : (optionalIsoTimestamp(body.recordedAt, "data check-in") ?? current.recordedAt);
  const shareWithJarvis = body.shareWithJarvis === undefined ? current.shareWithJarvis : body.shareWithJarvis === true;

  await db.query(
    `update the_plan.mind_checkins
     set recorded_at=$2, emotions=$3, energy=$4, stress=$5, sleep_quality=$6, focus=$7, rest=$8,
         mental_load=$9, motivation=$10, context_note=$11, entry_id=$12, share_with_jarvis=$13,
         version = version + 1, updated_at = now()
     where id = $1`,
    [id, recordedAt, emotions, energy, stress, sleepQuality, focus, rest, mentalLoad, motivation, contextNote, entryId, shareWithJarvis],
  );
  return getCheckin(db, id);
}

export async function deleteCheckin(db: Queryable, id: string): Promise<{ deleted: true }> {
  const res = await db.query("delete from the_plan.mind_checkins where id = $1", [uuidValue(id)]);
  if (!res.rowCount) notFound("Check-in");
  return { deleted: true };
}

/** Optional read-only cross-world summary when explicitly enabled in Inner Vault. Never creates dependencies. */
async function readAuthorizedCrossWorldSignals(db: Queryable, days: number): Promise<MindCrossWorldSignal[]> {
  const signals: MindCrossWorldSignal[] = [];

  const safeCount = async (query: string, params: unknown[]): Promise<number | null> => {
    try {
      const { rows } = await db.query<{ n: string }>(query, params);
      return Number(rows[0]?.n ?? 0);
    } catch {
      return null;
    }
  };

  const [temporalCount, bodyCount, academyCount, briefcaseCount, strategicCount] = await Promise.all([
    safeCount(`select count(*)::text as n from the_plan.schedule_blocks where starts_at >= now() - make_interval(days => $1) and status <> 'CANCELLED'`, [days]),
    safeCount(`select count(*)::text as n from the_plan.body_sessions where started_at >= now() - make_interval(days => $1)`, [days]),
    safeCount(`select count(*)::text as n from the_plan.academy_study_sessions where started_at >= now() - make_interval(days => $1)`, [days]),
    safeCount(`select count(*)::text as n from the_plan.briefcase_records where updated_at >= now() - make_interval(days => $1) and archived_at is null`, [days]),
    safeCount(`select count(*)::text as n from the_plan.strategic_records where kind = 'decision' and status <> 'archived'`, []),
  ]);

  if (temporalCount !== null && temporalCount > 0) {
    signals.push({ world: "temporal", label: "Temporal Command", count: temporalCount, summary: `${temporalCount} blocchi pianificati negli ultimi ${days} giorni.` });
  }
  if (bodyCount !== null && bodyCount > 0) {
    signals.push({ world: "body", label: "THE BODY", count: bodyCount, summary: `${bodyCount} sessioni fisiche registrate negli ultimi ${days} giorni.` });
  }
  if (academyCount !== null && academyCount > 0) {
    signals.push({ world: "academy", label: "THE ACADEMY", count: academyCount, summary: `${academyCount} sessioni di studio registrate negli ultimi ${days} giorni.` });
  }
  if (briefcaseCount !== null && briefcaseCount > 0) {
    signals.push({ world: "briefcase", label: "THE BRIEFCASE", count: briefcaseCount, summary: `${briefcaseCount} attività o note professionali aggiornate nel periodo.` });
  }
  if (strategicCount !== null && strategicCount > 0) {
    signals.push({ world: "strategic", label: "Strategic Life Planner", count: strategicCount, summary: `${strategicCount} decisioni strategiche attive collegabili ai tuoi valori.` });
  }

  return signals;
}

export async function getObservatoryReport(db: Queryable, daysRaw?: string): Promise<MindObservatoryReport> {
  const parsedDays = Number(daysRaw);
  const days = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 365 ? Math.round(parsedDays) : 30;

  const [{ rows }, vault] = await Promise.all([
    db.query<MindCheckin>(
      `select ${CHECKIN_COLUMNS}
       from the_plan.mind_checkins c
       left join the_plan.mind_entries e on e.id = c.entry_id and e.deleted_at is null
       where c.recorded_at >= now() - make_interval(days => $1)
       order by c.recorded_at desc
       limit 200`,
      [days],
    ),
    getVaultSummary(db),
  ]);

  const base = summarizeCheckins(rows, days);
  const crossWorldSignals = vault.allowCrossWorldSignals ? await readAuthorizedCrossWorldSignals(db, days) : [];

  return {
    ...base,
    crossWorldAuthorized: vault.allowCrossWorldSignals,
    crossWorldSignals,
  };
}
