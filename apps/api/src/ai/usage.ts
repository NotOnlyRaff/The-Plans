import type { AiLimits, AiPriceList, AiProviderId, AiUsageConnectionSummary, AiUsageResponse, AiUsageRow, AiConnection } from "@the-plan/contracts";
import type { Pool, PoolClient } from "pg";
import { AiError, billingLink, usageLink } from "./errors.js";
import type { TokenUsage } from "./responses.js";
import { emptyLimits, listConnections, readSetting, readSettings } from "./store.js";

type Db = Pick<Pool | PoolClient, "query">;

/** Stima locale: listino configurato dall'utente (USD per 1M token). Mai presentata come addebito. */
export function estimateCost(priceList: AiPriceList, model: string | null, usage: TokenUsage | null): number | null {
  if (!model || !usage || usage.inputTokens === null || usage.outputTokens === null) return null;
  const price = priceList.models[model];
  if (!price) return null;
  const cached = Math.min(usage.cachedTokens ?? 0, usage.inputTokens);
  const cachedPrice = price.cachedInput ?? price.input;
  const cost = ((usage.inputTokens - cached) * price.input + cached * cachedPrice + usage.outputTokens * price.output) / 1_000_000;
  return Math.round(cost * 1e6) / 1e6;
}

export async function recordUsage(db: Db, event: {
  connectionId: string | null; connectionLabel: string | null; provider: AiProviderId; model: string | null; conversationId: string | null;
  messageId: string | null; outcome: string; usage: TokenUsage | null; rateLimit: Record<string, string> | null; priceList: AiPriceList | null;
  /** Sprint 05.3 · `metadata` (elenco modelli) è registrato a parte e non conta nelle soglie delle richieste. */
  callKind?: "inference" | "metadata"; runId?: string | null;
}) {
  const cost = event.priceList && event.provider === "openai-api" ? estimateCost(event.priceList, event.model, event.usage) : null;
  await db.query(
    `insert into the_plan.ai_usage_events(connection_id,connection_label,provider,model,conversation_id,message_id,outcome,input_tokens,output_tokens,cached_tokens,reasoning_tokens,estimated_cost_usd,price_list_date,rate_limit,call_kind,run_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
    [event.connectionId, event.connectionLabel, event.provider, event.model, event.conversationId, event.messageId, event.outcome,
      event.usage?.inputTokens ?? null, event.usage?.outputTokens ?? null, event.usage?.cachedTokens ?? null, event.usage?.reasoningTokens ?? null,
      cost, cost !== null ? event.priceList?.updatedOn ?? null : null, event.rateLimit ? JSON.stringify(event.rateLimit) : null, event.callKind ?? "inference", event.runId ?? null],
  );
}

const dayStart = "(date_trunc('day', now() at time zone 'Europe/Rome') at time zone 'Europe/Rome')";
const monthStart = "(date_trunc('month', now() at time zone 'Europe/Rome') at time zone 'Europe/Rome')";

export async function monthStartDate(db: Db): Promise<Date> {
  const { rows } = await db.query<{ start: Date }>(`select ${monthStart} as start`);
  return rows[0]!.start;
}

interface Totals { requests_today: number; requests_month: number; input_month: number; output_month: number; cost_month: string | null; unpriced: number }

async function totals(db: Db, connectionId: string): Promise<Totals> {
  const { rows } = await db.query<Totals>(
    `select count(*) filter (where created_at >= ${dayStart})::int as requests_today,
            count(*) filter (where created_at >= ${monthStart})::int as requests_month,
            coalesce(sum(input_tokens) filter (where created_at >= ${monthStart}),0)::int as input_month,
            coalesce(sum(output_tokens) filter (where created_at >= ${monthStart}),0)::int as output_month,
            sum(estimated_cost_usd) filter (where created_at >= ${monthStart}) as cost_month,
            count(*) filter (where created_at >= ${monthStart} and provider = 'openai-api' and input_tokens is not null and estimated_cost_usd is null)::int as unpriced
     from the_plan.ai_usage_events where connection_id = $1 and call_kind = 'inference'`,
    [connectionId],
  );
  return rows[0]!;
}

/** Blocco duro alle soglie della connessione, verificato prima di ogni invio. */
export async function assertWithinLimits(db: Db, connection: Pick<AiConnection, "id" | "label">) {
  const limits = { ...emptyLimits, ...(await readSetting<Record<string, AiLimits>>(db, "limits", {}))[connection.id] };
  const t = await totals(db, connection.id);
  const tokens = t.input_month + t.output_month;
  const cost = t.cost_month === null ? 0 : Number(t.cost_month);
  const reason = blockedReason(limits, t.requests_today, tokens, cost);
  if (reason) throw new AiError("local_limit", `${reason} Modifica le soglie nelle impostazioni per continuare.`, { httpStatus: 429 });
}

function blockedReason(limits: AiLimits, requestsToday: number, tokens: number, cost: number) {
  if (limits.maxRequestsPerDay !== null && requestsToday >= limits.maxRequestsPerDay) return `Soglia locale raggiunta: ${requestsToday} richieste oggi (massimo ${limits.maxRequestsPerDay}).`;
  if (limits.maxTokensPerMonth !== null && tokens >= limits.maxTokensPerMonth) return `Soglia locale raggiunta: ${tokens} token nel mese (massimo ${limits.maxTokensPerMonth}).`;
  if (limits.maxEstimatedCostPerMonth !== null && cost >= limits.maxEstimatedCostPerMonth) return `Soglia locale raggiunta: costo stimato ${cost.toFixed(4)} USD nel mese (massimo ${limits.maxEstimatedCostPerMonth}).`;
  return null;
}

const billingOf = (provider: AiProviderId) => provider === "openai-chatgpt-plan" ? "chatgpt-subscription" : provider === "openai-api" ? "openai-api-credit" : "none";

export async function usageReport(db: Db, providers: AiProviderId[]): Promise<AiUsageResponse> {
  const settings = await readSettings(db);
  const connections = await listConnections(db, providers);
  const summaries: AiUsageConnectionSummary[] = [];
  for (const connection of connections) {
    const t = await totals(db, connection.id);
    const limits = { ...emptyLimits, ...settings.limits[connection.id] };
    const tokens = t.input_month + t.output_month;
    const cost = t.cost_month === null ? null : Number(t.cost_month);
    const recorded = await readSetting<{ amountUsd: number; checkedAt: string } | null>(db, `recorded_costs:${connection.id}`, null);
    const warnings: string[] = [];
    if (limits.warnRequestsPerDay !== null && t.requests_today >= limits.warnRequestsPerDay) warnings.push(`Avviso: ${t.requests_today} richieste oggi (soglia ${limits.warnRequestsPerDay}).`);
    if (limits.warnTokensPerMonth !== null && tokens >= limits.warnTokensPerMonth) warnings.push(`Avviso: ${tokens} token nel mese (soglia ${limits.warnTokensPerMonth}).`);
    if (limits.warnEstimatedCostPerMonth !== null && (cost ?? 0) >= limits.warnEstimatedCostPerMonth) warnings.push(`Avviso: costo stimato ${(cost ?? 0).toFixed(4)} USD nel mese (soglia ${limits.warnEstimatedCostPerMonth}).`);
    if (connection.provider === "openai-api") {
      warnings.push("Limite di spesa del progetto OpenAI non verificabile da THE PLAN: controlla che sia impostato in OpenAI (Billing → Limits).");
      if (limits.maxEstimatedCostPerMonth === null && limits.maxTokensPerMonth === null) warnings.push("Nessun blocco locale configurato per questa connessione a consumo.");
      if (t.unpriced > 0) warnings.push("Alcuni modelli usati non sono nel listino: la stima è incompleta.");
      if (!settings.priceList.updatedOn) warnings.push("Listino prezzi senza data: le stime non sono affidabili.");
    }
    const lastRate = connection.provider === "openai-api"
      ? (await db.query<{ rate_limit: Record<string, string> | null }>("select rate_limit from the_plan.ai_usage_events where connection_id = $1 and rate_limit is not null order by created_at desc limit 1", [connection.id])).rows[0]?.rate_limit ?? null
      : null;
    summaries.push({
      connectionId: connection.id, label: connection.label, provider: connection.provider, billing: billingOf(connection.provider),
      requestsToday: t.requests_today, requestsMonth: t.requests_month, inputTokensMonth: t.input_month, outputTokensMonth: t.output_month,
      estimatedCostMonthUsd: connection.provider === "openai-api" ? cost ?? 0 : null,
      recordedCostMonthUsd: recorded?.amountUsd ?? null, recordedCostCheckedAt: recorded?.checkedAt ?? null,
      limits, warnings, blocked: blockedReason(limits, t.requests_today, tokens, cost ?? 0), rateLimit: lastRate,
    });
  }
  const recent = await db.query<{ id: string; created_at: Date; connection_id: string | null; connection_label: string | null; provider: AiProviderId; model: string | null; outcome: string; input_tokens: number | null; output_tokens: number | null; estimated_cost_usd: string | null }>(
    "select id,created_at,connection_id,connection_label,provider,model,outcome,input_tokens,output_tokens,estimated_cost_usd from the_plan.ai_usage_events where provider = any($1) order by created_at desc limit 50",
    [providers],
  );
  return {
    connections: summaries,
    recent: recent.rows.map((row): AiUsageRow => ({
      id: row.id, createdAt: row.created_at.toISOString(), connectionId: row.connection_id, connectionLabel: row.connection_label, provider: row.provider,
      model: row.model, outcome: row.outcome, inputTokens: row.input_tokens, outputTokens: row.output_tokens,
      estimatedCostUsd: row.estimated_cost_usd === null ? null : Number(row.estimated_cost_usd),
    })),
    priceListUpdatedOn: settings.priceList.updatedOn,
    unavailable: [
      { label: "Quota residua dell'abbonamento ChatGPT", link: usageLink },
      { label: "Crediti promozionali OpenAI", link: billingLink },
      { label: "Crediti acquistati OpenAI", link: billingLink },
      { label: "Addebiti reali OpenAI", link: billingLink },
    ],
  };
}
