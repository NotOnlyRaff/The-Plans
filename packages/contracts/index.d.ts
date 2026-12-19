import type { DataEnvironment, ReadinessState } from "./core/environment.js";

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

export type * from "./core/environment.js";
export type * from "./core/missions.js";
export type * from "./core/recurrence.js";
export type * from "./core/focus.js";
export type * from "./core/worlds.js";
export type * from "./core/temporal.js";
export type * from "./jarvis/ai.js";
export type * from "./worlds/world-registry.js";

export * from "./core/planning.js";
