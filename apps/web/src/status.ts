import type { DataEnvironment, EnvironmentResponse, HealthResponse, ReadinessResponse, ReadinessState } from "@the-plan/contracts";

export type ServiceStatus = "checking" | "available" | "unavailable" | "unknown";

export interface SystemStatus {
  api: ServiceStatus;
  database: ServiceStatus;
}

export interface SystemDiagnostics extends SystemStatus {
  databaseState: ReadinessState | "checking" | "unknown";
  environment?: DataEnvironment;
  environmentLabel?: string;
  databaseName?: string | null;
  pendingMigrations?: number;
  message?: string;
  checkedAt?: string;
}

interface ProbeOutcome {
  service: ServiceStatus;
  readyPayload?: ReadinessResponse;
}

async function probeHealth(signal: AbortSignal): Promise<ServiceStatus> {
  try {
    const response = await fetch("/api/health", { signal, cache: "no-store" });
    if (response.status !== 200) return "unavailable";
    const body = (await response.json().catch(() => null)) as Partial<HealthResponse> | null;
    return body?.status === "ok" ? "available" : "unavailable";
  } catch {
    return "unavailable";
  }
}

async function probeReady(signal: AbortSignal): Promise<ProbeOutcome> {
  try {
    const response = await fetch("/api/ready", { signal, cache: "no-store" });
    if (response.status !== 200 && response.status !== 503) {
      return { service: "unknown" };
    }
    const body = (await response.json().catch(() => null)) as (ReadinessResponse & { code?: string }) | null;
    if (!body || typeof body !== "object" || !("status" in body)) {
      return { service: "unknown" };
    }
    if (body.code === "api_unreachable") {
      return { service: "unknown" };
    }
    if (response.status === 200 && body.status === "ready") {
      return { service: "available", readyPayload: body };
    }
    if (response.status === 503 && body.status === "unavailable") {
      return { service: "unavailable", readyPayload: body };
    }
    return { service: "unknown" };
  } catch {
    return { service: "unknown" };
  }
}

export async function readSystemStatus(signal: AbortSignal): Promise<SystemStatus> {
  const [api, ready] = await Promise.all([probeHealth(signal), probeReady(signal)]);
  return { api, database: api === "unavailable" ? "unknown" : ready.service };
}

export async function readSystemDiagnostics(signal: AbortSignal): Promise<SystemDiagnostics> {
  const [api, ready, env] = await Promise.all([
    probeHealth(signal),
    probeReady(signal),
    fetch("/api/environment", { signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<EnvironmentResponse>) : null))
      .catch(() => null),
  ]);

  if (api === "unavailable") {
    return {
      api: "unavailable",
      database: "unknown",
      databaseState: "unknown",
      message: "L'API locale di THE PLAN non risponde. Verifica che il server API sia avviato (es. pnpm dev o pnpm doctor).",
    };
  }

  const payload = ready.readyPayload;
  const databaseState: SystemDiagnostics["databaseState"] =
    ready.service === "available"
      ? "ready"
      : payload?.state ?? (ready.service === "unavailable" ? "unreachable" : "unknown");

  return {
    api,
    database: ready.service,
    databaseState,
    environment: payload?.environment ?? env?.mode,
    environmentLabel: env?.label,
    databaseName: payload?.database !== undefined ? payload.database : env?.database,
    pendingMigrations: payload?.pendingMigrations,
    message: payload?.message,
    checkedAt: payload?.checkedAt,
  };
}
