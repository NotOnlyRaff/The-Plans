
import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { safeRelease, safeRollback } from "../db/errors.js";
import type { EconomicAccount, EconomicEntry, EconomicFlow, EconomicPosition, EconomicSelection, EconomicSnapshot } from "../../../../packages/contracts/strategy/economic.js";
import { invalid } from "../strategic/validation.js";
import { occurrences } from "./dates.js";
import { accountColumns, entryColumns, positionColumns, positionListColumns } from "./store.js";

function canonical(value: unknown) {
  return JSON.stringify(value, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

async function accountsAt(db: PoolClient, from: string, ids: string[]) {
  return (await db.query<EconomicAccount & { openingCents: number | null }>(`
    select a.id,a.title,a.kind,a.version,
      case when o.id is not null then (o.cents + coalesce(m.delta,0))::float8 end as "openingCents"
    from the_plan.economic_accounts a
    left join lateral (select id,day,cents from the_plan.economic_entries
      where account_id=a.id and kind='observation' and state='actual' and day<$1
      order by day desc,id limit 1) o on true
    left join lateral (select sum(case
      when kind='income' or (kind='transfer' and to_account_id=a.id) then cents else -cents end) as delta
      from the_plan.economic_entries where o.id is not null and day>o.day and day<$1 and state='actual'
      and kind in ('income','expense','transfer') and (account_id=a.id or to_account_id=a.id)) m on true
    where cardinality($2::uuid[])=0 or a.id=any($2)
    order by a.id limit 501`, [from, ids])).rows;
}

export function materialize(rows: EconomicEntry[], from: string, to: string, accountIds: string[], warnings: string[]) {
  const overrides = new Set(rows.filter((item) => item.sourceId).map((item) => item.sourceId + ":" + item.occurrenceDay));
  const result: EconomicFlow[] = [];
  const allowed = new Set(accountIds);
  const aggregates = rows.filter((item) => item.kind.startsWith("aggregate-") && item.state !== "cancelled" && !allowed.size);
  const sources = new Map(rows.map((item) => [item.id, item]));
  const overlays = new Map<string, EconomicFlow[]>();
  const reconciledBudget = new Map<string, number>();
  let count = 0;
  let partial = false;
  function covers(kind: EconomicFlow["kind"], state: EconomicEntry["state"], category: string, day: string) {
    return aggregates.find((item) => item.kind === "aggregate-" + kind && (item.state === state ||
      (state !== "actual" && item.state !== "actual")) &&
      item.category === category && day >= item.day && day <= item.until!);
  }
  for (const row of rows) {
    if (row.state === "cancelled" || row.kind === "observation" || row.kind.startsWith("aggregate-")) continue;
    if (allowed.size && !(row.accountId && allowed.has(row.accountId)) && !(row.toAccountId && allowed.has(row.toAccountId))) continue;
    const kind = row.kind as EconomicFlow["kind"];
    const source = row.sourceId ? sources.get(row.sourceId) : undefined;
    if (row.state === "actual" && source && row.occurrenceDay) {
      const budget = covers(kind, "planned", source.category, row.occurrenceDay);
      if (budget) reconciledBudget.set(budget.id, (reconciledBudget.get(budget.id) ?? 0) + row.cents);
    }
    for (const day of occurrences(row.day, row.cadence, row.until, from, to)) {
      const key = row.id + ":" + day;
      if (!row.sourceId && overrides.has(key)) continue;
      if (++count > 10000) invalid("Troppi flussi nel periodo. Restringi le date.");
      const flow: EconomicFlow = { key, entryId: row.id, title: row.title, day, cents: row.cents, state: row.state, kind,
        accountId: row.accountId, toAccountId: row.toAccountId, positionId: row.positionId, category: row.category };
      const aggregate = covers(kind, row.state, row.category, day);
      if (aggregate) {
        const list = overlays.get(aggregate.id) ?? [];
        list.push(flow); overlays.set(aggregate.id, list);
      } else result.push(flow);
    }
  }
  for (const aggregate of aggregates) {
    const list = overlays.get(aggregate.id) ?? [];
    const detail = list.reduce((sum, flow) => sum + flow.cents, reconciledBudget.get(aggregate.id) ?? 0);
    result.push(...list);
    if (aggregate.day < from || aggregate.until! > to) { partial = true; continue; }
    if (detail > aggregate.cents) {
      warnings.push("Dettaglio superiore all’aggregato «" + aggregate.title + "». Usato il dettaglio noto. Verifica l’aggregato.");
      continue;
    }
    if (detail === aggregate.cents) continue;
    result.push({ key: aggregate.id + ":" + aggregate.until, entryId: aggregate.id, title: aggregate.title + " · residuo aggregato",
      day: aggregate.until!, kind: aggregate.kind === "aggregate-income" ? "income" : "expense", state: aggregate.state,
      cents: aggregate.cents - detail, category: aggregate.category, accountId: null, toAccountId: null, positionId: null, periodStart: aggregate.day });
  }
  if (partial) warnings.push("I periodi tagliati mostrano solo il dettaglio noto. La quota aggregata del periodo parziale è sconosciuta.");
  if (allowed.size) warnings.push("Gli aggregati consolidati non sono attribuiti ai singoli conti selezionati.");
  return result.sort((a, b) => a.day.localeCompare(b.day) || a.key.localeCompare(b.key));
}

export async function captureEconomicSnapshot(pool: Pool, from: string, to: string, selection: EconomicSelection): Promise<EconomicSnapshot> {
  const db = await pool.connect();
  let failure: unknown;
  try {
    await db.query("begin isolation level repeatable read read only");
    const accounts = selection.ledger ? await accountsAt(db, from, selection.accountIds) : [];
    if (accounts.length > 500) invalid("Troppi conti: seleziona un sottoinsieme.");
    if (selection.ledger && selection.accountIds.length && accounts.length !== selection.accountIds.length) invalid("Uno dei conti selezionati non esiste.");
    const source = selection.ledger ? (await db.query<EconomicEntry>(`select ${entryColumns} from the_plan.economic_entries
      where ((day <= $2 and (day >= $1 or cadence <> 'once' and (until is null or until >= $1) or until >= $1))
      or (source_id is not null and occurrence_day between $1 and $2))
      and (cardinality($3::uuid[])=0 or account_id=any($3) or to_account_id=any($3))
      order by id limit 10001`, [from, to, selection.accountIds])).rows : [];
    if (source.length > 10000) invalid("Troppe fonti economiche. Restringi il periodo.");
    const positions = selection.positions ? (await db.query<EconomicPosition>(`select ${positionColumns} from the_plan.economic_positions order by id limit 501`)).rows : [];
    if (positions.length > 500) invalid("Troppe posizioni economiche nella fotografia.");
    const warnings: string[] = [];
    const openingCents = accounts.length && accounts.every((item) => item.openingCents !== null)
      ? accounts.reduce((sum, item) => sum + item.openingCents!, 0) : null;
    if ((openingCents !== null && !Number.isSafeInteger(openingCents)) || accounts.some((item) => item.openingCents !== null && !Number.isSafeInteger(item.openingCents))) invalid("Il saldo supera la precisione supportata.");
    if (openingCents === null) warnings.push("Liquidità iniziale incompleta. Serve una rilevazione precedente al periodo per tutti i conti selezionati o un’ipotesi esplicita.");
    if (source.some((entry) => entry.kind === "observation" && entry.state === "actual")) warnings.push("I saldi osservati nel periodo sono riferimenti di riconciliazione. La proiezione non li applica come movimenti.");
    const flows = materialize(source, from, to, selection.accountIds, warnings);
    const data = { version: 1 as const, currency: "EUR" as const, from, to, selection, accounts, openingCents, positions, flows, warnings };
    const fingerprint = createHash("sha256").update(canonical({ ...data, sources: source })).digest("hex");
    await db.query("commit");
    return { ...data, fingerprint, capturedAt: new Date().toISOString() };
  } catch (reason) {
    failure = reason;
    await safeRollback(db);
    throw reason;
  } finally {
    safeRelease(db, failure);
  }
}

export async function listEconomicRecords<K extends "accounts" | "positions">(pool: Pool, entity: K, limit: number, offset: number) {
  const cols = entity === "accounts" ? accountColumns : positionListColumns;
  return (await pool.query<K extends "accounts" ? EconomicAccount : EconomicPosition>(
    `select ${cols} from the_plan.economic_${entity} order by title,id limit $1 offset $2`, [limit, offset])).rows;
}
