
import type { Pool } from "pg";
import type { EconomicSnapshot } from "../../../../packages/contracts/strategy/economic.js";
import { id, invalid, object, StrategicError, text, version } from "../strategic/validation.js";
import { evaluateEconomy } from "./projection.js";
import { captureEconomicSnapshot } from "./snapshot.js";
import { hypotheses } from "./validation.js";

export async function analyzeEconomicStudy(pool: Pool, value: unknown, from: string, to: string, timeChanges: number, recordId?: string) {
  const raw = object(value);
  const input = hypotheses(raw, from, to);
  if (input.links.some((link) => link.timeChange >= timeChanges || link.economicChange >= input.changes.length)) {
    invalid("Un collegamento tra tempo ed economia punta a una modifica non presente.");
  }
  let snapshot: EconomicSnapshot;
  if (raw.reuse != null) {
    const reuse = object(raw.reuse);
    const source = id(text(reuse.id, 36, true));
    if (recordId && source !== recordId) invalid("La fotografia appartiene a un altro scenario.");
    const { rows } = await pool.query<{ snapshot: EconomicSnapshot | null }>(`select data->'economicAnalysis'->'snapshot' as snapshot
      from the_plan.strategic_records where kind='scenario' and id=$1 and version=$2`, [source, version(reuse.version)]);
    const stored = rows[0]?.snapshot;
    if (!stored) throw new StrategicError(409, "La fotografia salvata è cambiata. Riapri lo scenario.");
    const expected = input.selection;
    const selected = stored.selection;
    if (stored.from !== from || stored.to !== to || expected.ledger !== selected.ledger || expected.positions !== selected.positions ||
      expected.accountIds.join(",") !== selected.accountIds.join(",")) invalid("Date o fonti diverse richiedono una nuova fotografia economica.");
    snapshot = stored;
  } else snapshot = await captureEconomicSnapshot(pool, from, to, input.selection);
  if (raw.fingerprint && snapshot.fingerprint !== raw.fingerprint) throw new StrategicError(409, "I dati economici sono cambiati dopo l’importazione.");
  return evaluateEconomy(snapshot, input);
}

export async function economicFreshness(pool: Pool, scenarioId: string) {
  const { rows } = await pool.query<{ snapshot: EconomicSnapshot | null }>(
    "select data->'economicAnalysis'->'snapshot' as snapshot from the_plan.strategic_records where kind='scenario' and id=$1", [scenarioId]);
  const prior = rows[0]?.snapshot;
  if (!prior) throw new StrategicError(404, "Fotografia economica non disponibile.");
  const current = await captureEconomicSnapshot(pool, prior.from, prior.to, prior.selection);
  return { changed: current.fingerprint !== prior.fingerprint, capturedAt: prior.capturedAt };
}
