import type { WorldApiModule } from "../registry.js";
import { registerBriefcaseAgent } from "./agent.js";
import { registerBriefcaseFinanceRoutes } from "./finance.js";
import { registerBriefcaseRoutes } from "./routes.js";

export const briefcaseWorld: WorldApiModule = {
  descriptor: {
    id: "briefcase", areaId: "lavoro", title: "THE BRIEFCASE", codename: "The Architect",
    apiPrefix: "/world/briefcase", categories: ["briefcase", "areas", "missions", "economy"],
  },
  register(app, pool) {
    registerBriefcaseAgent();
    registerBriefcaseRoutes(app, pool);
    registerBriefcaseFinanceRoutes(app, pool);
  },
};
