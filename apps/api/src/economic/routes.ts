
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { romeDate } from "../mission/recurrence.js";
import { choice, id, object, version, StrategicError } from "../strategic/validation.js";
import { amortize } from "./debt.js";
import { nextDay, range } from "./dates.js";
import { evaluateEconomy } from "./projection.js";
import { captureEconomicSnapshot, listEconomicRecords } from "./snapshot.js";
import { columns, writeEconomic } from "./store.js";
import { account, entry, integer, position, selection } from "./validation.js";

async function respond(reply: FastifyReply, action: () => Promise<unknown>, status = 200) {
  try {
    return reply.code(status).send(await action());
  } catch (reason) {
    if (reason instanceof StrategicError) return reply.code(reason.status).send({ message: reason.message });
    const sql = (reason as { code?: string } | null)?.code;
    if (sql === "23503" || sql === "23505" || sql === "23514") return reply.code(409).send({ message: "I collegamenti o i dati economici non sono compatibili." });
    if (sql === "42P01") return reply.code(503).send({ message: "Applica la migrazione dello schema economico all’ambiente selezionato." });
    throw reason;
  }
}
function sumKnown(values: (number | null)[]) {
  return values.some((value) => value === null) ? null : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}
export function registerEconomicRoutes(app: FastifyInstance, pool: Pool) {
  app.post("/economic/snapshot", ({ body }, reply) => respond(reply, async () => {
    const raw = object(body);
    const [from, to] = range(raw.from, raw.to);
    return captureEconomicSnapshot(pool, from, to, selection(raw.selection));
  }));
  app.get("/economic/overview", (_, reply) => respond(reply, async () => {
    const today = romeDate(new Date());
    const from = today.slice(0, 7) + "-01";
    const next = new Date(Date.parse(from));
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = nextDay(next.toISOString().slice(0, 10), -1);
    const all = { ledger: true, positions: true, accountIds: [] };
    const [month, present] = await Promise.all([
      captureEconomicSnapshot(pool, from, last, all),
      captureEconomicSnapshot(pool, nextDay(today), nextDay(today, 30), all),
    ]);
    const analysis = evaluateEconomy(month, { selection: all, opening: null, reserveCents: null, mode: "macro", grouping: "month", changes: [], debts: [], links: [] });
    const recorded = analysis.prudent;
    const liquid = present.openingCents;
    const receivable = sumKnown(present.positions.filter((row) => row.kind === "receivable").map((row) => row.cents));
    const debts = sumKnown(present.positions.filter((row) => row.kind === "debt").map((row) => row.cents));
    const earmarked = sumKnown(present.positions.filter((row) => row.kind === "savings").map((row) => row.cents));
    const reserve = analysis.reserveCents;
    const reserveUnknown = present.positions.some((row) => row.kind === "reserve" && (row.targetCents ?? row.cents) === null);
    const assets = liquid === null || receivable === null ? null : liquid + receivable;
    const nextFlows = present.flows.filter((flow) => flow.state !== "actual").slice(0, 20);
    const inconsistencies = month.warnings.filter((warning) => !warning.startsWith("Liquidità iniziale"));
    return { from, to: last, today, liquid, receivable, assets, debts, earmarked, reserve,
      free: liquid === null || earmarked === null || reserveUnknown ? null : Math.max(0, liquid - earmarked - (reserve ?? 0)),
      netWorth: assets === null || debts === null ? null : assets - debts, accounts: present.accounts,
      actualIncome: recorded.actualIncome, actualExpense: recorded.actualExpense, expectedIncome: recorded.expectedIncome, expectedExpense: recorded.expectedExpense,
      expectedSaving: recorded.expectedIncome + recorded.actualIncome - recorded.expectedExpense - recorded.actualExpense,
      categories: recorded.byCategory, upcoming: nextFlows,
      warnings: [...present.warnings, ...inconsistencies, "Patrimonio limitato ai conti e ai crediti registrati. Il risparmio stimato riflette solo flussi e budget registrati."],
    };
  }));
  app.get<{ Querystring: { offset?: string }; Params: { entity: string } }>("/economic/:entity", ({ params, query }, reply) => respond(reply, async () => {
    const entity = choice(params.entity, ["accounts", "entries", "positions"]);
    const offset = integer(Number(query.offset ?? 0), 0, 1000000);
    const rows = entity === "entries" ? (await pool.query(`select ${columns.entries} from the_plan.economic_entries
      order by day desc,id limit $1 offset $2`, [51, offset])).rows
      : await listEconomicRecords(pool, entity, 51, offset);
    return { items: rows.slice(0, 50), hasMore: rows.length > 50 };
  }));
  app.get<{ Params: { entity: string; id: string }; Querystring: { before?: string } }>("/economic/:entity/:id/history", ({ params, query }, reply) => respond(reply, async () => {
    const entity = choice(params.entity, ["accounts", "entries", "positions"]);
    const before = query.before === undefined ? 2147483647 : version(Number(query.before));
    return (await pool.query("select version,snapshot,at from the_plan.economic_revisions where entity=$1 and record_id=$2 and version<$3 order by version desc limit 50",
      [entity, id(params.id), before])).rows;
  }));
  app.get<{ Params: { id: string } }>("/economic/debt/:id/amortization", ({ params }, reply) => respond(reply, async () => {
    const row = (await pool.query(`select ${columns.positions} from the_plan.economic_positions where id=$1 and kind='debt'`, [id(params.id)])).rows[0];
    if (!row) throw new StrategicError(404, "Debito non disponibile.");
    return amortize(row);
  }));
  app.get<{ Params: { id: string } }>("/economic/goal/:id/savings", ({ params }, reply) => respond(reply, async () => {
    const { rows } = await pool.query(`select ${columns.positions} from the_plan.economic_positions where goal_id=$1`, [id(params.id)]);
    return rows[0] ?? null;
  }));
  for (const entity of ["accounts", "entries", "positions"] as const) {
    function save(body: unknown, change?: { id: string; version: number }) {
      if (entity === "accounts") return writeEconomic(pool, { entity, value: account(body) }, change);
      if (entity === "entries") return writeEconomic(pool, { entity, value: entry(body) }, change);
      return writeEconomic(pool, { entity, value: position(body) }, change);
    }
    app.post("/economic/" + entity, ({ body }, reply) => respond(reply, () => save(body), 201));
    app.patch<{ Params: { id: string } }>("/economic/" + entity + "/:id", ({ body, params }, reply) => respond(reply, () =>
      save(body, { id: id(params.id), version: version(object(body).version) })));
  }
}
