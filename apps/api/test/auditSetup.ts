import { assertAuditDatabaseUrl } from "../src/environment.js";

const TEST_DB_VARS = [
  "THE_PLAN_TEST_DATABASE_URL",
  "THE_PLAN_ECONOMIC_TEST_DATABASE_URL",
  "THE_PLAN_DECISION_TEST_DATABASE_URL",
  "THE_PLAN_LIFE_TEST_DATABASE_URL",
  "THE_PLAN_STRATEGIC_TEST_DATABASE_URL",
  "THE_PLAN_BRIEFCASE_TEST_DATABASE_URL",
  "THE_PLAN_BREAK_TEST_DATABASE_URL",
  "THE_PLAN_CYPHER_TEST_DATABASE_URL",
  "THE_PLAN_MIND_TEST_DATABASE_URL",
] as const;

for (const name of TEST_DB_VARS) {
  const value = process.env[name];
  if (value) {
    assertAuditDatabaseUrl(value, name);
  }
}

if (process.env.DATABASE_URL) {
  assertAuditDatabaseUrl(process.env.DATABASE_URL, "DATABASE_URL");
}
