import type { HealthResponse, ReadinessResponse } from "@the-plan/contracts";

export type ServiceStatus = "checking" | "available" | "unavailable" | "unknown";

export interface SystemStatus {
  api: ServiceStatus;
  database: ServiceStatus;
}

async function check(
  path: string,
  expectedCode: number,
  expectedStatus: HealthResponse["status"] | ReadinessResponse["status"],
  signal: AbortSignal,
) {
  try {
    const response = await fetch(path, { signal, cache: "no-store" });
    if (response.status !== expectedCode && response.status !== 503) {
      return;
    }

    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("status" in body)) {
      return;
    }

    if (response.status === expectedCode && body.status === expectedStatus) {
      return "available";
    }
    if (response.status === 503 && body.status === "unavailable") {
      return "unavailable";
    }
  } catch {
    return;
  }
}

export async function readSystemStatus(signal: AbortSignal): Promise<SystemStatus> {
  const [api, database] = await Promise.all([
    check("/api/health", 200, "ok", signal),
    check("/api/ready", 200, "ready", signal),
  ]);

  return { api: api ?? "unavailable", database: database ?? "unknown" };
}
