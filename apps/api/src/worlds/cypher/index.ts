import type { WorldApiModule } from "../registry.js";
import { registerCypherAgent } from "./agent.js";
import { registerCypherRoutes } from "./routes.js";

export const cypherWorld: WorldApiModule = {
  descriptor: {
    id: "cypher", areaId: "rap", title: "THE CYPHER", codename: "THE CYPHER",
    apiPrefix: "/world/cypher", categories: ["cypher", "areas", "missions", "calendar"],
  },
  binaryRoutes: [/^\/world\/cypher\/takes$/u],
  register(app, pool) {
    registerCypherAgent();
    registerCypherRoutes(app, pool);
  },
};
