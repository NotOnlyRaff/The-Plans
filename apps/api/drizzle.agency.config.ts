import { defineConfig } from "drizzle-kit";

/** Sprint 05.3 · branch Agency: genera le migrazioni con lo schema condiviso più agency-schema.ts (file condivisi invariati). */
export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/db/schema.ts", "./src/db/agency-schema.ts"],
  out: "./drizzle",
});
