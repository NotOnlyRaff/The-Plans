import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import { dbTransaction } from "../db/database.js";
import { httpDatabaseFailure } from "../db/errors.js";
import { integer, money } from "../economic/validation.js";
import { choice, date, id, invalid, object, StrategicError, text, version } from "../strategic/validation.js";
import { registerSavingsAgent } from "./agent.js";
import {
  contribute, correctContribution, createMissionSavings, linkMissionSavings, missionSavings, reverseContribution, SavingsError,
  savingsHistory, savingsOverview, savingsSources, unlinkSavings, updateSavings,
} from "./store.js";

async function respond(reply: FastifyReply, action: () => Promise<unknown>, status = 200) {
  try {
    return reply.code(status).send(await action());
  } catch (reason) {
    if (reason instanceof StrategicError) return reply.code(reason.status).send({ ...(reason instanceof SavingsError ? reason.details : {}), message: reason.message });
    return httpDatabaseFailure(reply, reason, { label: "Operazione di risparmio", conflictMessage: "Il risparmio è cambiato o il collegamento esiste già. Aggiorna e riprova." });
  }
}

function only(value: unknown, keys: readonly string[]) {
  const body = object(value);
  const extra = Object.keys(body).find((key) => !keys.includes(key));
  if (extra) invalid(`Campo non ammesso: ${extra.slice(0, 40)}.`);
  return body;
}
const optionalDay = (value: unknown) => value == null || value === "" ? null : date(value);
const uuid = (value: unknown) => id(text(value, 36, true)).toLowerCase();
const note = (value: unknown) => value == null ? "" : text(value, 500);

export function registerSavingsRoutes(app: FastifyInstance, pool: Pool) {
  registerSavingsAgent();
  const read = <T>(action: (db: PoolClient) => Promise<T>) => dbTransaction(pool, action, { readOnly: true });
  const write = <T>(action: (db: PoolClient) => Promise<T>) => dbTransaction(pool, action);

  app.get("/savings", (_, reply) => respond(reply, () => read(savingsOverview)));
  app.get<{ Querystring: { q?: string } }>("/savings/sources", ({ query }, reply) => respond(reply, async () => {
    const q = text(query.q ?? "", 100);
    return { items: await read((db) => savingsSources(db, q)) };
  }));
  app.get<{ Params: { taskId: string } }>("/savings/mission/:taskId", ({ params }, reply) => respond(reply, async () => {
    const taskId = uuid(params.taskId);
    return { savings: await read((db) => missionSavings(db, taskId)) };
  }));
  app.post<{ Params: { taskId: string } }>("/savings/mission/:taskId", ({ params, body }, reply) => respond(reply, async () => {
    const taskId = uuid(params.taskId);
    if (object(body).positionId !== undefined) {
      const raw = only(body, ["positionId", "version", "targetCents"]);
      const input = { positionId: uuid(raw.positionId), version: version(raw.version), ...(raw.targetCents == null ? {} : { targetCents: money(raw.targetCents, 1) }) };
      return write((db) => linkMissionSavings(db, taskId, input));
    }
    const raw = only(body, ["targetCents", "due", "openingCents"]);
    const input = { targetCents: money(raw.targetCents, 1), due: optionalDay(raw.due), openingCents: raw.openingCents == null ? 0 : money(raw.openingCents) };
    return write((db) => createMissionSavings(db, taskId, input));
  }, 201));
  app.patch<{ Params: { id: string } }>("/savings/:id", ({ params, body }, reply) => respond(reply, async () => {
    const raw = only(body, ["version", "targetCents", "due"]);
    const change = { ...(raw.targetCents === undefined ? {} : { targetCents: money(raw.targetCents, 1) }), ...(raw.due === undefined ? {} : { due: optionalDay(raw.due) }) };
    if (!Object.keys(change).length) invalid("Nessuna modifica indicata.");
    const positionId = uuid(params.id), current = version(raw.version);
    return write((db) => updateSavings(db, positionId, current, change));
  }));
  app.post<{ Params: { id: string } }>("/savings/:id/unlink", ({ params, body }, reply) => respond(reply, async () => {
    const raw = only(body, ["version"]);
    const positionId = uuid(params.id), current = version(raw.version);
    return write((db) => unlinkSavings(db, positionId, current));
  }));
  app.get<{ Params: { id: string }; Querystring: { limit?: string; offset?: string } }>("/savings/:id/contributions", ({ params, query }, reply) => respond(reply, async () => {
    const positionId = uuid(params.id);
    const limit = integer(Number(query.limit ?? 20), 1, 100), offset = integer(Number(query.offset ?? 0), 0, 1_000_000);
    return read((db) => savingsHistory(db, positionId, limit, offset));
  }));
  app.post<{ Params: { id: string } }>("/savings/:id/contributions", ({ params, body }, reply) => respond(reply, async () => {
    const raw = only(body, ["version", "kind", "cents", "day", "note", "sourceEntryId"]);
    const positionId = uuid(params.id), current = version(raw.version);
    const input = { kind: choice(raw.kind, ["deposit", "withdrawal"]), cents: money(raw.cents, 1), day: optionalDay(raw.day), note: note(raw.note),
      sourceEntryId: raw.sourceEntryId == null ? null : uuid(raw.sourceEntryId) };
    return write((db) => contribute(db, positionId, current, input));
  }, 201));
  app.post<{ Params: { id: string } }>("/savings/contributions/:id/correct", ({ params, body }, reply) => respond(reply, async () => {
    const raw = only(body, ["version", "cents", "day", "note"]);
    const change = { ...(raw.cents === undefined ? {} : { cents: money(raw.cents, 1) }), ...(raw.day === undefined ? {} : { day: date(raw.day) }), ...(raw.note === undefined ? {} : { note: note(raw.note) }) };
    const contributionId = uuid(params.id), current = version(raw.version);
    return write((db) => correctContribution(db, contributionId, current, change));
  }));
  app.post<{ Params: { id: string } }>("/savings/contributions/:id/reverse", ({ params, body }, reply) => respond(reply, async () => {
    const raw = only(body, ["version"]);
    const contributionId = uuid(params.id), current = version(raw.version);
    return write((db) => reverseContribution(db, contributionId, current));
  }));
}
