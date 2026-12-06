export interface HealthResponse {
  status: "ok";
}

export type ReadinessResponse = { status: "ready" } | { status: "unavailable" };

/** Sprint 03.5 · which universe the API is serving: the personal one or the isolated demo. */
export interface EnvironmentResponse {
  mode: "personal" | "demo";
}
export type * from "./missions.js";
export type * from "./recurrence.js";
export type * from "./worlds.js";
export type * from "./temporal.js";
export type * from "./ai.js";

export * from "./planning.js";
