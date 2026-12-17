import { describe, expect, it } from "vitest";
import { parseWorldRoute, worldForArea, worldHref, worlds } from "../../src/worlds/registry";

describe("Sprint 07 · world registry", () => {
  it("discovers worlds from their manifests and maps an area to its world", () => {
    expect(worlds.map((world) => world.id)).toContain("body");
    expect(worldForArea("allenamento-fisico")?.id).toBe("body");
    expect(worldForArea("musica")?.id).toBe("break");
    expect(worldForArea("rap")?.id).toBe("cypher");
    expect(worldForArea("lavoro-mentale")?.id).toBe("mind");
  });

  it("builds and parses world routes", () => {
    expect(worldHref("body", "esercizi", { q: "squat", empty: undefined })).toBe("#/mondo/body/esercizi?q=squat");
    const parsed = parseWorldRoute("#/mondo/body/anatomia/vastus-lateralis?mode=training");
    expect(parsed?.world?.id).toBe("body");
    expect(parsed?.path).toBe("anatomia/vastus-lateralis");
    expect(parsed?.query.get("mode")).toBe("training");
    expect(parseWorldRoute("#/mondo/sconosciuto")?.world).toBeNull();
    expect(parseWorldRoute("#/settori/musica")).toBeNull();
  });
});
