import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { dbTransaction } from "../db/database.js";
import { missionFailure } from "./db.js";
import { focusBranch, focusOverview, focusPage } from "./focusRead.js";
import { areaIds, choice, dateValue, intValue, stringValue, uuidValue } from "./validation.js";

type Query = Record<string, unknown>;

/** Giorno di riferimento esplicito (come `asOf` delle sedute 09.1): serve al collaudo con data controllata. */
const asOf = (value: unknown) => (value === undefined ? undefined : new Date(`${dateValue(value)}T12:00:00Z`));

/** Sprint 09.2 · sola lettura. Le rotte legacy (/tasks, /tasks/stats, /areas/:id/preview) restano invariate. */
export function registerFocusRoutes(app: FastifyInstance, pool: Pool) {
  app.get<{ Querystring: Query }>("/missions/focus", async ({ query }, reply) => {
    try {
      const options = {
        now: asOf(query.asOf),
        areaId: query.areaId === undefined || query.areaId === "" ? null : choice(query.areaId, [...areaIds, "none"] as const, "area"),
        q: query.q === undefined ? "" : stringValue(query.q, "ricerca", 200),
        limit: intValue(Number(query.limit ?? 25), "limite", 1, 100),
        offset: intValue(Number(query.offset ?? 0), "offset", 0, Number.MAX_SAFE_INTEGER),
      };
      return await dbTransaction(pool, (db) => focusPage(db, options), { readOnly: true });
    } catch (error) { return missionFailure(reply, error); }
  });
  app.get<{ Params: { id: string }; Querystring: Query }>("/missions/focus/:id/steps", async ({ params, query }, reply) => {
    try {
      const id = uuidValue(params.id);
      const now = asOf(query.asOf);
      return await dbTransaction(pool, (db) => focusBranch(db, id, now), { readOnly: true });
    } catch (error) { return missionFailure(reply, error); }
  });
  app.get<{ Querystring: Query }>("/missions/overview", async ({ query }, reply) => {
    try {
      const now = asOf(query.asOf);
      return await dbTransaction(pool, (db) => focusOverview(db, { now }), { readOnly: true });
    } catch (error) { return missionFailure(reply, error); }
  });
}
