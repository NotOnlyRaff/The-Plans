export interface HealthResponse {
  status: "ok";
}

export type ReadinessResponse = { status: "ready" } | { status: "unavailable" };
