import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { createApp } from "../../src/app.js";

const unavailablePool = { query: () => { throw new Error("Il test non deve interrogare il database."); } } as unknown as Pool;

describe("validazione della Fase A temporale", () => {
  it("rifiuta un intervallo di calendario senza offset esplicito", async () => {
    const app = createApp({ checkDatabase: async () => undefined, pool: unavailablePool });
    try {
      const response = await app.inject({ method: "GET", url: "/calendar?from=2026-03-29T01:00&to=2026-03-30T01:00" });
      expect(response.statusCode).toBe(400);
    } finally { await app.close(); }
  });

  it("rifiuta blocchi con fine precedente all'inizio senza scrivere dati", async () => {
    const app = createApp({ checkDatabase: async () => undefined, pool: unavailablePool });
    try {
      const response = await app.inject({
        method: "POST", url: "/schedule-blocks",
        payload: {
          taskId: "11111111-1111-4111-8111-111111111111",
          startsAt: "2026-03-29T12:00:00+02:00",
          endsAt: "2026-03-29T11:00:00+02:00",
        },
      });
      expect(response.statusCode).toBe(400);
    } finally { await app.close(); }
  });
});
