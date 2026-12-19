import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { AiError } from "../errors.js";
import type { AiRuntime } from "../runtime.js";
import { readSetting, writeSetting } from "../store.js";
import { listRuns, parseAgentSettings, readAgentSettings } from "./agent.js";
import { listPermissions, setPermission } from "./permissions.js";
import { capabilityProfile } from "./protocol.js";
import { chatConfirmationPrefix, confirmProposal, createStrategyProposal, editProposal, getProposal, listOperations, listProposals, rejectProposal } from "./proposals.js";
import { readDimensions, strategicAdvisor, strategicModes } from "./strategic.js";
import { effectivePermissions } from "./permissions.js";
import type { StrategicMode } from "@the-plan/contracts/agent";
import { toolCatalog } from "./tools.js";
import { conversationOutcomes } from "./outcomes.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
export function parseUuid(value: unknown, label = "Identificatore") {
  if (typeof value !== "string" || !uuid.test(value)) throw new AiError("invalid_id", `${label} non valido.`, { httpStatus: 400 });
  return value.toLowerCase();
}
const optionalUuid = (value: unknown) => value === undefined || value === "" ? undefined : parseUuid(value);

type Respond = (reply: FastifyReply, action: () => Promise<unknown>, status?: number) => Promise<unknown>;
type Params = { Params: { id: string }; Querystring: Record<string, string | undefined> };

/** Rotte operative dell'Agency: autorizzazioni, limiti, catalogo strumenti, esecuzioni, proposte e conferme esplicite. */
export function registerAgencyRoutes(app: FastifyInstance, pool: Pool, runtime: AiRuntime, respond: Respond) {
  const env = () => runtime.environment;

  app.get("/ai/agent/tools", (_request, reply) => respond(reply, async () => toolCatalog()));
  app.get("/ai/agent/capabilities", (_request, reply) => respond(reply, async () => [...runtime.providers.keys()].map(capabilityProfile)));
  app.get("/ai/agent/permissions", (_request, reply) => respond(reply, async () => { await runtime.ready; return listPermissions(pool, env()); }));
  app.put("/ai/agent/permissions", (request, reply) => respond(reply, async () => { await runtime.ready; return setPermission(pool, env(), request.body); }));
  app.get("/ai/agent/settings", (_request, reply) => respond(reply, () => readAgentSettings(pool)));
  app.put("/ai/agent/settings", (request, reply) => respond(reply, async () => {
    const next = parseAgentSettings(request.body, await readAgentSettings(pool));
    const stored = await readSetting<object>(pool, "agent_settings", {});
    await writeSetting(pool, "agent_settings", { ...stored, ...next });
    return readAgentSettings(pool);
  }));
  app.get<Params>("/ai/agent/runs", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    return listRuns(pool, env(), optionalUuid(request.query.conversationId) ?? null, runtime.startedAt);
  }));

  /** Sprint 09.4 · permessi mancanti incontrati dalle risposte della conversazione: il riquadro della chat sopravvive alla ricarica. */
  app.get<Params>("/ai/conversations/:id/outcomes", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    return conversationOutcomes(pool, env(), parseUuid(request.params.id, "Conversazione"));
  }));
  app.get<Params>("/ai/proposals", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    const limit = request.query.limit === undefined ? undefined : Number(request.query.limit);
    if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 100)) throw new AiError("invalid_filter", "Limite fra 1 e 100.", { httpStatus: 400 });
    return listProposals(pool, env(), { status: request.query.status, conversationId: optionalUuid(request.query.conversationId), limit });
  }));
  app.get<Params>("/ai/proposals/:id", (request, reply) => respond(reply, async () => { await runtime.ready; return getProposal(pool, env(), parseUuid(request.params.id)); }));
  app.patch<Params>("/ai/proposals/:id", (request, reply) => respond(reply, async () => { await runtime.ready; return editProposal(pool, env(), parseUuid(request.params.id), request.body); }));
  /** Conferma esplicita del proprietario: unica via verso le scritture canoniche. Un messaggio in chat non lo è mai. */
  app.post<Params>("/ai/proposals/:id/confirm", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    // Sprint 08.4 · le chiavi `chat-…` sono riservate alla conferma scritta nella chat (derivate dal messaggio dell'utente).
    const confirmationKey = (request.body as { confirmationKey?: unknown } | null)?.confirmationKey;
    if (typeof confirmationKey === "string" && confirmationKey.startsWith(chatConfirmationPrefix)) throw new AiError("invalid_confirmation", "Chiave di conferma riservata.", { httpStatus: 400 });
    return confirmProposal(pool, env(), parseUuid(request.params.id), request.body);
  }));
  app.post<Params>("/ai/proposals/:id/reject", (request, reply) => respond(reply, async () => { await runtime.ready; return rejectProposal(pool, env(), parseUuid(request.params.id), request.body); }));
  /**
   * Sprint 06.5 · local Strategic Advisor: deterministic, no AI call, nothing leaves the computer. It still honours the
   * owner's local consultation permissions (`read.*`), so a revoked category is not read here either.
   */
  app.get<Params>("/ai/strategic/advisor", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    const mode = (request.query.mode ?? "advisor") as StrategicMode;
    if (!strategicModes.includes(mode)) throw new AiError("invalid_strategic", "Modalità strategica non valida.", { httpStatus: 400 });
    const day = /^\d{4}-\d{2}-\d{2}$/u;
    const from = request.query.from ?? new Date().toISOString().slice(0, 10);
    const to = request.query.to ?? new Date(Date.parse(from + "T00:00:00Z") + 30 * 86400000).toISOString().slice(0, 10);
    if (!day.test(from) || !day.test(to) || to <= from) throw new AiError("invalid_period", "Periodo non valido.", { httpStatus: 400 });
    const permissions = await effectivePermissions(pool, env(), null);
    return strategicAdvisor(pool, permissions, { mode, dimensions: readDimensions(request.query.dimensions), from, to });
  }));
  /** Owner-initiated strategic proposal (e.g. "apply this scenario"): same validation, preview and confirmation as JARVIS proposals. */
  app.post("/ai/strategic/proposals", (request, reply) => respond(reply, async () => {
    await runtime.ready;
    const body = (request.body ?? {}) as { title?: unknown; rationale?: unknown; operations?: unknown; scenario?: { id?: unknown; version?: unknown; accountId?: unknown } | null; analysisId?: unknown };
    const scenario = body.scenario ? { id: parseUuid(body.scenario.id, "Scenario"), version: Number(body.scenario.version), accountId: body.scenario.accountId ? parseUuid(body.scenario.accountId, "Conto") : null } : null;
    if (scenario && (!Number.isInteger(scenario.version) || scenario.version < 1)) throw new AiError("invalid_scenario", "Versione dello scenario non valida.", { httpStatus: 400 });
    return createStrategyProposal(pool, { environment: env(), origin: "owner", conversationId: null, runId: null, connectionId: null }, {
      title: typeof body.title === "string" ? body.title : "", rationale: typeof body.rationale === "string" ? body.rationale : "",
      operations: body.operations as never, scenario, analysisId: body.analysisId ? parseUuid(body.analysisId, "Analisi") : null,
    });
  }, 201));
  app.get<Params>("/ai/operations", (request, reply) => respond(reply, async () => { await runtime.ready; return listOperations(pool, env(), optionalUuid(request.query.proposalId)); }));
}
