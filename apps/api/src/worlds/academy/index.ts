import type { WorldApiModule } from "../registry.js";
import { registerAcademyAgent } from "./agent.js";
import { academyBinaryRoutes, registerAcademyRoutes } from "./routes.js";

/** Sprint 07 · THE ACADEMY, the Book of Knowledge. Routes live under `/world/academy`; area `universita`. */
export const academyWorld: WorldApiModule = {
  descriptor: { id: "academy", areaId: "universita", title: "THE ACADEMY", codename: "THE ACADEMY", apiPrefix: "/world/academy", categories: ["academy"] },
  binaryRoutes: academyBinaryRoutes,
  register(app, pool) {
    registerAcademyAgent();
    registerAcademyRoutes(app, pool);
  },
};
