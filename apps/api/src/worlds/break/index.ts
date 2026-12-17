import type { WorldApiModule } from "../registry.js";
import { registerBreakAgent } from "./agent.js";
import { breakBinaryRoutes, registerBreakAudioRoutes } from "./audio.js";
import { breakCoverBinaryRoutes, registerBreakCoverRoutes } from "./covers.js";
import { registerBreakLegacyRoutes } from "./legacy-routes.js";
import { registerBreakRoutes } from "./routes.js";

export const breakWorld: WorldApiModule = {
  descriptor: {
    id: "break", areaId: "musica", title: "THE BREAK", codename: "Roots. Rhythm. Soul.",
    apiPrefix: "/world/break", categories: ["break", "missions", "calendar"],
  },
  binaryRoutes: [...breakBinaryRoutes, ...breakCoverBinaryRoutes],
  register(app, pool) {
    registerBreakAgent();
    registerBreakRoutes(app, pool);
    registerBreakLegacyRoutes(app, pool);
    registerBreakAudioRoutes(app, pool);
    registerBreakCoverRoutes(app, pool);
  },
};
