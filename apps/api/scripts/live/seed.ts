import type { Pool } from "pg";
import { createApp } from "../../src/app.js";

/**
 * Sprint 05.8 · pochi dati sintetici per i passi del collaudo live (mai dati personali), creati una sola volta tramite le API.
 * Il ricordo nasce NON condiviso: la condivisione con l'account ChatGPT la concede il proprietario durante il collaudo.
 */
export async function seedLiveTest(pool: Pool) {
  const done = await pool.query("select 1 from live_meta.environment where key='seed-v1'");
  if (done.rowCount) return { added: 0 };
  const app = createApp({ checkDatabase: () => pool.query("select 1"), pool, environment: "live", databaseName: "ThePlanLive" });
  try {
    const call = async (method: "POST", url: string, payload: object) => {
      const response = await app.inject({ method, url, payload, headers: { host: "127.0.0.1" } });
      if (response.statusCode >= 300) throw new Error(`${method} ${url}: ${response.statusCode} ${response.body.slice(0, 200)}`);
      return response.json();
    };
    await call("POST", "/tasks", { title: "[COLLAUDO] Ripassare il capitolo 3 di analisi", estimatedMinutes: 45 });
    await call("POST", "/tasks", { title: "[COLLAUDO] Preparare la presentazione di prova", estimatedMinutes: 60 });
    await call("POST", "/memory", { kind: "preference", content: "[COLLAUDO] Preferisco studiare nel tardo pomeriggio, dopo le 17." });
    await pool.query("insert into live_meta.environment(key,value) values('seed-v1', now()::text) on conflict (key) do nothing");
    return { added: 3 };
  } finally { await app.close(); }
}
