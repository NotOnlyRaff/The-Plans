import type { WorldApiModule } from "../registry.js";
import { registerBodyAgent } from "./agent.js";
import { bodyBinaryRoutes, registerBodyRoutes } from "./routes.js";

/** Sprint 07 · THE BODY (owner: the BODY branch). Routes live under `/world/body`. */
export const bodyWorld: WorldApiModule = {
  descriptor: { id: "body", areaId: "allenamento-fisico", title: "THE BODY", codename: "THE BODY", apiPrefix: "/world/body", categories: ["body", "health"] },
  binaryRoutes: bodyBinaryRoutes,
  register(app, pool) {
    registerBodyAgent();
    registerBodyRoutes(app, pool);
  },
};
