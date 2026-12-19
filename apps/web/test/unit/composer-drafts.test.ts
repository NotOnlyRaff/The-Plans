import { describe, expect, it } from "vitest";
import { ComposerDrafts, composerDraftsStorageKey, readStoredDrafts } from "../../src/jarvis/composerDrafts";

/** Sprint 09.4 · F · bozza del composer conservata per conversazione e per account, anche dopo la ricarica. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(), key: () => null, get length() { return data.size; },
    raw: data,
  };
}

describe("bozze del composer", () => {
  it("sopravvivono a una nuova istanza (ricarica) con le stesse chiavi", () => {
    const store = memoryStorage();
    const first = new ComposerDrafts(store as unknown as Storage);
    first.set("conv:abc", "Sposta la seduta di giovedì");
    first.set("new:studio", "Prepara una scheda");
    const reloaded = new ComposerDrafts(store as unknown as Storage);
    expect(reloaded.get("conv:abc")).toBe("Sposta la seduta di giovedì");
    expect(reloaded.get("new:studio")).toBe("Prepara una scheda");
  });

  it("una bozza inviata o svuotata sparisce anche dall'archivio", () => {
    const store = memoryStorage();
    const drafts = new ComposerDrafts(store as unknown as Storage);
    drafts.set("conv:abc", "testo");
    drafts.delete("conv:abc");
    expect(store.raw.has(composerDraftsStorageKey)).toBe(false);
    expect(new ComposerDrafts(store as unknown as Storage).size).toBe(0);
  });

  it("ignora voci scadute, chiavi estranee e archivi illeggibili", () => {
    const now = Date.UTC(2026, 11, 19);
    const store = memoryStorage({ [composerDraftsStorageKey]: JSON.stringify({
      "conv:ok": { text: "valida", at: now - 1000 },
      "conv:old": { text: "vecchia", at: now - 40 * 24 * 3600 * 1000 },
      "altro": { text: "estranea", at: now },
      "new:vuota": { text: "   ", at: now },
    }) });
    expect([...readStoredDrafts(store as unknown as Storage, now).keys()]).toEqual(["conv:ok"]);
    expect(readStoredDrafts(memoryStorage({ [composerDraftsStorageKey]: "{rotto" }) as unknown as Storage).size).toBe(0);
  });

  it("uno spazio pieno non blocca la scrittura: la bozza resta in memoria", () => {
    const full = { ...memoryStorage(), setItem: () => { throw new DOMException("pieno", "QuotaExceededError"); } };
    const drafts = new ComposerDrafts(full as unknown as Storage);
    drafts.set("conv:x", "ancora qui");
    expect(drafts.get("conv:x")).toBe("ancora qui");
  });
});
