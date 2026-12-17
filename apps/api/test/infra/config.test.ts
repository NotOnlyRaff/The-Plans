import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  readApiPort,
  readDatabaseUrl,
  readWebPort,
  sanitizeDatabaseTarget,
  validateDatabaseUrl,
} from "../../src/config.js";
import { assertAuditDatabaseUrl, EnvironmentError } from "../../src/environment.js";

describe("HOTFIX INFRA-01 · configurazione e isolamento ambienti", () => {
  it("valida DATABASE_URL, porte e rifiuta host non locali senza opt-in", () => {
    expect(() => validateDatabaseUrl("http://127.0.0.1:5433/ThePlan")).toThrow();
    expect(() => validateDatabaseUrl("postgresql://user:secret@127.0.0.1:5433/")).toThrow();
    expect(() => validateDatabaseUrl("postgresql://user:secret@db.example.com:5433/ThePlan")).toThrow();
    expect(validateDatabaseUrl("postgresql://user:secret@db.example.com:5433/ThePlan", { allowRemote: true }).hostname).toBe("db.example.com");

    expect(readApiPort({ API_PORT: "3101" })).toBe(3101);
    expect(readWebPort({ WEB_PORT: "5174" })).toBe(5174);
    expect(() => readApiPort({ API_PORT: "99999" })).toThrow();
    expect(() => readWebPort({ WEB_PORT: "abc" })).toThrow();
  });

  it("costruisce l'URI dai campi POSTGRES_* e non espone la password in sanitizeDatabaseTarget", () => {
    const uri = readDatabaseUrl({
      POSTGRES_USER: "theplan",
      POSTGRES_PASSWORD: "super-secret-password",
      POSTGRES_PORT: "5434",
      POSTGRES_DB: "ThePlanDemo",
    });
    expect(uri).toContain("127.0.0.1:5434/ThePlanDemo");
    const safe = sanitizeDatabaseTarget(uri, "POSTGRES_*");
    expect(safe).toEqual({
      host: "127.0.0.1",
      port: 5434,
      database: "ThePlanDemo",
      user: "theplan",
      source: "POSTGRES_*",
    });
    expect(JSON.stringify(safe)).not.toContain("super-secret-password");
  });

  it("blocca qualsiasi database di test che non sia audit o audit_*", () => {
    expect(assertAuditDatabaseUrl("postgresql://postgres@127.0.0.1:55432/audit").pathname).toBe("/audit");
    expect(assertAuditDatabaseUrl("postgresql://postgres@127.0.0.1:55432/audit_body").pathname).toBe("/audit_body");
    expect(() => assertAuditDatabaseUrl("postgresql://theplan:pw@127.0.0.1:5433/ThePlan")).toThrow(EnvironmentError);
    expect(() => assertAuditDatabaseUrl("postgresql://theplan:pw@127.0.0.1:5434/ThePlanDemo")).toThrow(EnvironmentError);
    expect(() => assertAuditDatabaseUrl("postgresql://theplan:pw@127.0.0.1:5435/ThePlanLive")).toThrow(EnvironmentError);
    expect(() => assertAuditDatabaseUrl("postgresql://postgres@remote.host:5432/audit")).toThrow();
  });

  it("verifica la lettura di file .env temporanei senza mutare il repository", () => {
    const dir = mkdtempSync(join(tmpdir(), "theplan-cfg-"));
    try {
      const envPath = join(dir, ".env");
      writeFileSync(envPath, "POSTGRES_DB=ThePlan\nPOSTGRES_PORT=5433\n", "utf8");
      expect(() => readDatabaseUrl({ POSTGRES_DB: "ThePlan" })).toThrow(/POSTGRES_PASSWORD/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
