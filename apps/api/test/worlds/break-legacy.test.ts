import { describe, expect, it } from "vitest";
import { legacyCatalog } from "../../src/worlds/break/data/legacy-catalog.js";
import { maxLegacyBytes, parseLegacyImport } from "../../src/worlds/break/legacy-import.js";
import { legacyItemId } from "../../src/worlds/break/legacy-routes.js";

const synthetic = {
  checks: { "w0-0-t0": true, track0: false, "t-audit": true },
  notes: { "w0-0": "Appunto sintetico <testo>" },
  weeks: [{ id: "w-audit", module: "Modulo di prova", title: "Settimana audit", goal: "Obiettivo sintetico",
    tasks: [{ id: "w-audit-t0", text: "Attività interna" }] }],
  extraTasks: { "w-audit": [{ id: "t-audit", text: "Attività extra" }] },
  resources: [{ id: "custom-audit", type: "Video", title: "Risorsa audit", url: "https://example.org/audit",
    image: "", author: "", desc: "Descrizione sintetica" }],
  journal: [{ id: "journal-audit", title: "Diario audit", category: "Beat", date: "8/12/2026", text: "Diario sintetico" }],
  edits: { "w0-0": { title: "Titolo personalizzato", goal: "Obiettivo personalizzato" }, "w0-0-t1": { removed: true }, "t-audit": { text: "Titolo aggiornato" } },
};
const backup = (state: unknown = synthetic) => JSON.stringify({ format: "the-break-v1", state });
const html = (state: unknown) => `<!DOCTYPE html><html><script>throw new Error("Never run");</script><script id="embedded-state" type="application/json">${JSON.stringify(state).replace(/</gu, "\\u003c")}</script></html>`;

describe("THE BREAK · catalogo originale e importazione legacy", () => {
  it("preserva i conteggi e gli identificativi della fonte", () => {
    const { disciplines, modules, periods, resources, albums, assignments, glossary, routes } = legacyCatalog;
    const weeks = modules.flatMap((module) => module.weeks);
    const tasks = weeks.flatMap((week) => week.tasks);
    expect([disciplines.length, modules.length, weeks.length, tasks.length, periods.length, resources.length,
      albums.length, assignments.length, glossary.length, routes.length]).toEqual([5, 9, 24, 123, 8, 22, 15, 5, 90, 10]);
    expect(modules.map((module) => module.weeks.length)).toEqual([2, 3, 3, 4, 3, 3, 2, 3, 1]);
    expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length);
    expect(tasks[0]?.id).toBe("w0-0-t0");
    expect(resources[0]?.id).toBe("r0");
    expect(assignments[0]?.id).toBe("track0");
  });
  it("mantiene checks falsi, appunti, posizione, override e tombstone", () => {
    const parsed = parseLegacyImport(backup());
    const rows = new Map(parsed.records.map((item) => [item.legacyId, item]));
    expect(rows.size).toBe(12);
    expect(rows.get("progress:track0")?.data).toEqual({ entityId: "track0", checked: false });
    expect(rows.get("progress:w0-0")?.body).toBe("Appunto sintetico <testo>");
    expect(rows.get("task:t-audit")?.data).toMatchObject({ weekId: "w-audit", extra: true, position: "0" });
    expect(rows.get("task:w-audit-t0")?.data).toMatchObject({ weekId: "w-audit", extra: false, position: "0" });
    expect(rows.get("override:w0-0-t1")?.data).toMatchObject({ removed: true, targetKind: "task" });
    expect(rows.get("journal:journal-audit")?.data.date).toBe("8/12/2026");
    expect(parsed.warnings).toEqual([]);
  });
  it("estrae soltanto JSON dalla copia HTML e preserva riferimenti orfani", () => {
    const parsed = parseLegacyImport(html({ notes: { "missing-id": "</script> non eseguito" } }));
    expect(parsed.source).toBe("html");
    expect(parsed.records[0]).toMatchObject({ body: "</script> non eseguito", data: { unresolved: true } });
    expect(parsed.warnings).toHaveLength(1);
    expect(() => parseLegacyImport('<script id="embedded-state" type="text/javascript">alert(1)</script>')).toThrow("application/json");
    expect(() => parseLegacyImport(html({}) + html({}))).toThrow("unico");
  });
  it("rifiuta formato, chiavi, contenuti e dimensioni non validi", () => {
    expect(() => parseLegacyImport('{"format":"unknown","state":{}}')).toThrow("the-break-v1");
    expect(() => parseLegacyImport('{"format":"the-break-v1","state":{"checks":{"__proto__":true}}}')).toThrow("checks");
    expect(() => parseLegacyImport(backup({ checks: { "w0-0-t0": "true" } }))).toThrow("check");
    expect(() => parseLegacyImport(backup({ resources: [{ ...synthetic.resources[0], url: "javascript:alert(0)" }] }))).toThrow("URL");
    expect(() => parseLegacyImport(backup({ resources: [{ ...synthetic.resources[0], url: "https://example.org?token=private" }] }))).toThrow("URL");
    expect(() => parseLegacyImport(backup({ resources: [{ ...synthetic.resources[0], url: "http://127.0.0.1" }] }))).toThrow("URL");
    expect(() => parseLegacyImport(backup({ weeks: null }))).toThrow("weeks");
    expect(() => parseLegacyImport("x".repeat(maxLegacyBytes + 1))).toThrow("768 KiB");
  });
  it("deduplica copie identiche e segnala identificativi con contenuti divergenti", () => {
    const row = synthetic.resources[0]!;
    expect(parseLegacyImport(backup({ resources: [row, row] })).records).toHaveLength(1);
    expect(() => parseLegacyImport(backup({ resources: [row, { ...row, title: "Duplicato" }] }))).toThrow("contenuti diversi");
    expect(parseLegacyImport(backup()).digest).toBe(parseLegacyImport(backup()).digest);
    expect(legacyItemId("task:t-audit")).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
    expect(legacyItemId("task:t-audit")).not.toBe(legacyItemId("progress:t-audit"));
  });
});
