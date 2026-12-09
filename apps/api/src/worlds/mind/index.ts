import type { WorldApiModule } from "../registry.js";
import { registerMindAgent } from "./agent.js";
import { registerMindRoutes } from "./routes.js";

export const mindWorld: WorldApiModule = {
  descriptor: {
    id: "mind",
    areaId: "lavoro-mentale",
    title: "THE MIND",
    codename: "THE MIND",
    apiPrefix: "/world/mind",
    categories: ["mind"],
  },
  binaryRoutes: [/^\/world\/mind\/entries\/[0-9a-f-]{36}\/files$/iu],
  register(app, pool) {
    registerMindAgent();
    registerMindRoutes(app, pool);
  },
};
