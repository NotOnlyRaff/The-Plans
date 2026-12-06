
import type { Pool, PoolClient } from "pg";
import type { EconomicAccount, EconomicEntry, EconomicPosition } from "../../../../packages/contracts/economic.js";
import { invalid, StrategicError } from "../strategic/validation.js";
import { occurrences } from "./dates.js";

export const accountColumns = "id,title,kind,version";
export const positionColumns = `id,title,kind,version,goal_id as "goalId",cents::float8,target_cents::float8 as "targetCents",
 due::text,date_precision as "datePrecision",initial_cents::float8 as "initialCents",monthly_cents::float8 as "monthlyCents",
 first_due::text as "firstDue",nominal_bps as "nominalBps",apr_bps as "aprBps",fees_cents::float8 as "feesCents"`;
export const entryColumns = `id,title,kind,version,state,cents::float8,day::text,until::text,cadence,category,
 account_id as "accountId",to_account_id as "toAccountId",source_id as "sourceId",occurrence_day::text as "occurrenceDay",
 goal_id as "goalId",project_id as "projectId",task_id as "taskId",position_id as "positionId"`;
type Entities = { accounts: EconomicAccount; entries: EconomicEntry; positions: EconomicPosition };
export type Entity = keyof Entities;
export const columns = { accounts: accountColumns, entries: entryColumns, positions: positionColumns };

type EconomicWrite = { [K in Entity]: { entity: K; value: Omit<Entities[K], "id" | "version"> } }[Entity];
export async function writeEconomic(pool: Pool, input: EconomicWrite, change?: { id: string; version: number }) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const saved = await writeEconomicWith(db, input, change);
    await db.query("commit");
    return saved;
  } catch (reason) {
    await db.query("rollback");
    throw reason;
  } finally { db.release(); }
}

/** Same write in a transaction owned by the caller (Sprint 06.5 · strategic proposals add planned flows atomically). */
export async function writeEconomicWith(db: PoolClient, input: EconomicWrite, change?: { id: string; version: number }) {
  const { entity, value } = input;
  {
    await db.query("select pg_advisory_xact_lock(84782706)");
    if (entity === "entries") await checkEntry(db, value, change?.id);
    if (change) {
      const current = (await db.query<{ kind: string; version: number }>(`select kind,version from the_plan.economic_${entity} where id=$1`, [change.id])).rows[0];
      if (!current || current.version !== change.version) throw new StrategicError(409, "Il record è cambiato. Ricaricalo prima di salvare.");
      if (current.kind !== value.kind && entity !== "accounts") invalid("Il tipo di un record esistente non può cambiare.");
    }
    const keys = Object.keys(value).map((key) => key.replace(/[A-Z]/gu, (letter) => "_" + letter.toLowerCase()));
    const args = Object.values(value);
    const params = keys.map((_, index) => "$" + (index + 1));
    const statement = change
      ? `update the_plan.economic_${entity} set ${keys.map((key, index) => key + "=" + params[index]).join(",")},version=version+1 where id=$${args.length + 1} and version=$${args.length + 2}`
      : `insert into the_plan.economic_${entity}(${keys.join(",")}) values(${params.join(",")})`;
    const { rows } = await db.query<Entities[Entity]>(`${statement} returning ${columns[entity]}`, change ? [...args, change.id, change.version] : args);
    if (!rows[0]) throw new StrategicError(409, "Il record è cambiato. Ricaricalo prima di salvare.");
    const saved = rows[0];
    await db.query("insert into the_plan.economic_revisions(entity,record_id,version,snapshot) values($1,$2,$3,$4)",
      [entity, saved.id, saved.version, JSON.stringify(saved)]);
    return saved;
  }
}

async function checkEntry(db: PoolClient, entry: Omit<EconomicEntry, "id" | "version">, recordId?: string) {
  if (entry.kind === "observation" && entry.state !== "cancelled") {
    const { rowCount } = await db.query(`select 1 from the_plan.economic_entries
      where kind='observation' and state='actual' and account_id=$1 and day=$2 and id is distinct from $3::uuid`, [entry.accountId, entry.day, recordId ?? null]);
    if (rowCount) throw new StrategicError(409, "Esiste già un saldo per quel conto e giorno. Modifica la rilevazione.");
  }
  if (entry.kind.startsWith("aggregate-") && entry.state !== "cancelled") {
    const { rowCount } = await db.query(`select 1 from the_plan.economic_entries where kind=$1
      and (state=$2 or (state in ('planned','estimated') and $2 in ('planned','estimated'))) and category=$3
      and day <= $4 and until >= $5 and id is distinct from $6::uuid`, [entry.kind, entry.state, entry.category, entry.until, entry.day, recordId ?? null]);
    if (rowCount) throw new StrategicError(409, "Un aggregato della stessa categoria e stato copre già parte del periodo.");
  }
  if (entry.sourceId) {
    const { rows } = await db.query<EconomicEntry>(`select ${entryColumns} from the_plan.economic_entries where id=$1`, [entry.sourceId]);
    const source = rows[0];
    const day = entry.occurrenceDay!;
    if (recordId === entry.sourceId || !source || source.sourceId || !["planned", "estimated"].includes(source.state) ||
      source.kind !== entry.kind || source.accountId !== entry.accountId || source.toAccountId !== entry.toAccountId ||
      source.positionId !== entry.positionId || !Array.from(occurrences(source.day, source.cadence, source.until, day, day)).length) {
      invalid("La previsione da riconciliare non corrisponde al movimento o alla data.");
    }
  }
  if (recordId) {
    const { rows } = await db.query<EconomicEntry>(`select ${entryColumns} from the_plan.economic_entries where source_id=$1`, [recordId]);
    for (const child of rows) {
      const day = child.occurrenceDay!;
      const consistent = !entry.sourceId && entry.accountId === child.accountId && entry.toAccountId === child.toAccountId &&
        entry.positionId === child.positionId && ["planned", "estimated", "cancelled"].includes(entry.state);
      const stillOccurs = Array.from(occurrences(entry.day, entry.cadence, entry.until, day, day)).length > 0;
      if (!consistent || (!stillOccurs && child.state !== "actual")) {
        throw new StrategicError(409, "La modifica invaliderebbe una riconciliazione o un’eccezione esistente.");
      }
    }
  }
  if (entry.positionId) {
    const { rows } = await db.query<{ kind: EconomicPosition["kind"] }>("select kind from the_plan.economic_positions where id=$1", [entry.positionId]);
    if (!(rows[0]?.kind === "debt" && entry.kind === "expense") && !(rows[0]?.kind === "receivable" && entry.kind === "income")) {
      invalid("Il movimento non corrisponde al debito o credito collegato.");
    }
  }
}
