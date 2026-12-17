import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { evaluateMigrationRows, MigrationManifestError, readJournalManifest } from "../../src/db/migrations.js";

describe("HOTFIX INFRA-01 · protezione migrazioni e integrità journal", () => {
  it("verifica l'integrità del journal Drizzle canonico del repository", () => {
    const entries = readJournalManifest();
    expect(entries.length).toBeGreaterThanOrEqual(27);
    expect(entries[0]?.tag).toBe("0000_foundation");
    expect(entries.some((entry) => entry.tag === "0026_world_cypher")).toBe(true);
    for (let i = 0; i < entries.length; i += 1) {
      expect(entries[i]!.idx).toBe(i);
      expect(entries[i]!.hash).toMatch(/^[a-f0-9]{64}$/u);
    }
  });

  it("rileva indici duplicati o file SQL mancanti nel journal", () => {
    const dir = mkdtempSync(join(tmpdir(), "theplan-mig-test-"));
    try {
      mkdirSync(join(dir, "meta"), { recursive: true });
      writeFileSync(join(dir, "0000_init.sql"), "select 1;\n", "utf8");
      writeFileSync(
        join(dir, "meta", "_journal.json"),
        JSON.stringify({
          version: "7",
          dialect: "postgresql",
          entries: [
            { idx: 0, version: "7", when: 1, tag: "0000_init" },
            { idx: 0, version: "7", when: 2, tag: "0001_dup" },
          ],
        }),
      );
      expect(() => readJournalManifest(dir)).toThrow(MigrationManifestError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("distingue correttamente empty, pending, ahead, mismatch e up_to_date", () => {
    const entries = readJournalManifest();
    const appliedAll = entries.map((e, i) => ({ id: i + 1, hash: e.hash, created_at: e.when }));

    expect(evaluateMigrationRows(entries, { hasAppSchema: false, hasMigrationsTable: false, applied: [] }).state).toBe("empty");

    expect(evaluateMigrationRows(entries, { hasAppSchema: true, hasMigrationsTable: false, applied: [] }).state).toBe("mismatch");

    const pending = evaluateMigrationRows(entries, {
      hasAppSchema: true,
      hasMigrationsTable: true,
      applied: appliedAll.slice(0, -2),
    });
    expect(pending.state).toBe("pending");
    expect(pending.pendingTags).toEqual(entries.slice(-2).map((e) => e.tag));

    const ahead = evaluateMigrationRows(entries, {
      hasAppSchema: true,
      hasMigrationsTable: true,
      applied: [...appliedAll, { id: 99, hash: "abc", created_at: 999 }],
    });
    expect(ahead.state).toBe("ahead");

    const badHash = [...appliedAll];
    badHash[0] = { ...badHash[0]!, hash: "tampered" };
    expect(evaluateMigrationRows(entries, { hasAppSchema: true, hasMigrationsTable: true, applied: badHash }).state).toBe("mismatch");

    expect(
      evaluateMigrationRows(entries, { hasAppSchema: true, hasMigrationsTable: true, applied: appliedAll, missingCoreTables: ["body_programs"] }).state,
    ).toBe("mismatch");

    expect(
      evaluateMigrationRows(entries, { hasAppSchema: true, hasMigrationsTable: true, applied: appliedAll, missingCoreTables: [] }).state,
    ).toBe("up_to_date");
  });
});
