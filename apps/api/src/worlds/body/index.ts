import type { WorldApiModule } from "../registry.js";

/** Sprint 07 · THE BODY (owner: the BODY branch). Routes live under `/world/body`. */
export const bodyWorld: WorldApiModule = {
  descriptor: { id: "body", areaId: "allenamento-fisico", title: "THE BODY", codename: "THE BODY", apiPrefix: "/world/body", categories: ["body", "health"] },
  register() {},
};
