import type { DataEnvironment, ReadinessState } from "./environment.js";

export interface HealthResponse {
  status: "ok";
}

export type ReadinessResponse = {
  status: "ready" | "unavailable";
  state?: ReadinessState;
  environment?: DataEnvironment;
  database?: string | null;
  pendingMigrations?: number;
  message?: string;
  checkedAt?: string;
};

export type * from "./environment.js";
export type * from "./missions.js";
export type * from "./recurrence.js";
export type * from "./worlds.js";
export type * from "./temporal.js";
export type * from "./ai.js";
export type * from "./world-registry.js";

export * from "./planning.js";
