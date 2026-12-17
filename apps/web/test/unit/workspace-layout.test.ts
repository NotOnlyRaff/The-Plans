import { describe, expect, it } from "vitest";
import { clampProjectionRect, createWorkspaceLayout, projectionRect, workspaceReducer } from "../../src/cosmic/command/workspaceLayout";
import { loadWorkspaceLayout, saveWorkspaceLayout } from "../../src/cosmic/command/workspaceStorage";

const viewport = { width: 1440, height: 900 };

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe("workspace olografico", () => {
  it("apre quattro moduli e chiude quello attivo recuperando il precedente", () => {
    const modules = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "modules" });
    const allOpen = workspaceReducer(modules, { type: "open", id: "jarvis" });
    expect(allOpen.order).toEqual(["priorities", "timeline", "modules", "jarvis"]);
    expect(allOpen.active).toBe("jarvis");

    const closed = workspaceReducer(allOpen, { type: "close", id: "jarvis" });
    expect(closed.windows.jarvis.status).toBe("closed");
    expect(closed.order).toEqual(["priorities", "timeline", "modules"]);
    expect(closed.active).toBe("modules");
  });

  it("porta la proiezione selezionata sopra le altre e la recupera dal dock", () => {
    const active = workspaceReducer(createWorkspaceLayout(), { type: "activate", id: "priorities" });
    expect(active.order).toEqual(["timeline", "priorities"]);
    expect(active.active).toBe("priorities");

    const minimized = workspaceReducer(active, { type: "minimize", id: "priorities" });
    expect(minimized.windows.priorities.status).toBe("minimized");
    expect(minimized.active).toBe("timeline");
    expect(minimized.order).toContain("priorities");
    expect(workspaceReducer(minimized, { type: "activate", id: "priorities" })).toBe(minimized);

    const restored = workspaceReducer(minimized, { type: "open", id: "priorities" });
    expect(restored).toEqual(active);
  });

  it("mantiene la geometria di Overview al passaggio da e verso Focus", () => {
    const layout = createWorkspaceLayout();
    const focused = workspaceReducer(layout, { type: "focus", id: "priorities" });
    expect(focused.active).toBe("priorities");
    expect(focused.focus).toBe("priorities");
    expect(workspaceReducer(focused, { type: "overview" })).toMatchObject({
      focus: null,
      windows: layout.windows,
    });
    expect(workspaceReducer(focused, { type: "close", id: "priorities" }).focus).toBeNull();
    expect(workspaceReducer(focused, { type: "open", id: "timeline" }).focus).toBeNull();
  });

  it("vincola il drag e mantiene fisso l'angolo opposto al resize", () => {
    const moved = clampProjectionRect({ x: -350, y: 1200, width: 400, height: 320 }, viewport);
    expect(moved).toEqual({ x: 16, y: 460, width: 400, height: 320 });

    const resized = clampProjectionRect({ ...moved, width: 2800, height: 30 }, viewport, "resize");
    expect(resized).toEqual({ x: 16, y: 460, width: 1408, height: 270 });
  });

  it("mantiene la finestra raggiungibile dopo una riduzione del viewport", () => {
    const layout = workspaceReducer(createWorkspaceLayout(), {
      type: "setRect",
      id: "timeline",
      rect: { x: 880, y: 470, width: 500, height: 305 },
      viewport,
    });

    const small = { width: 390, height: 460 };
    const rect = projectionRect(layout, "timeline", small);
    expect(rect.width).toBeGreaterThanOrEqual(248);
    expect(rect.height).toBeGreaterThanOrEqual(270);
    expect(rect.x + rect.width).toBeLessThan(small.width);
    expect(rect.y + rect.height).toBeLessThan(small.height);
    expect(projectionRect(layout, "timeline", viewport)).toEqual({
      x: expect.closeTo(880),
      y: expect.closeTo(470),
      width: expect.closeTo(500),
      height: expect.closeTo(305),
    });
  });

  it("ricorda geometria, minimizzazione, ordine e modulo attivo e persiste il reset", () => {
    const moved = workspaceReducer(createWorkspaceLayout(), {
      type: "setRect",
      id: "timeline",
      rect: { x: 850, y: 270, width: 462, height: 375 },
      viewport,
    });
    const hidden = workspaceReducer(moved, { type: "minimize", id: "timeline" });
    const layout = workspaceReducer(hidden, { type: "focus", id: "modules" });
    const storage = memoryStorage();

    saveWorkspaceLayout(layout, storage);
    expect(loadWorkspaceLayout(storage)).toEqual(layout);
    saveWorkspaceLayout(workspaceReducer(layout, { type: "reset" }), storage);
    expect(loadWorkspaceLayout(storage)).toEqual(createWorkspaceLayout());
  });

  it("apre la disposizione iniziale con preferenze non leggibili o non valide", () => {
    const malformed = {
      getItem: () => JSON.stringify({ version: 1, layout: { ...createWorkspaceLayout(), order: ["timeline", "timeline"] } }),
      setItem: () => { throw new Error("storage non disponibile"); },
    };
    expect(loadWorkspaceLayout(malformed)).toEqual(createWorkspaceLayout());
    expect(() => saveWorkspaceLayout(createWorkspaceLayout(), malformed)).not.toThrow();
  });

  it("apre le superfici strategiche come proiezioni e carica un layout salvato prima del Sprint 06.4", () => {
    const opened = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "reviews" });
    expect(opened.windows.reviews.status).toBe("open");
    expect(opened.order.at(-1)).toBe("reviews");
    const rect = projectionRect(opened, "reviews", viewport);
    expect(rect.width).toBeGreaterThan(400);

    const legacy = createWorkspaceLayout();
    const { horizon, indicators, seasons, reviews, scenarios, economic, ...before } = legacy.windows;
    void horizon; void indicators; void seasons; void reviews; void scenarios; void economic;
    const { "decision-lab": removed, ...old } = before;
    void removed;
    const storage = { getItem: () => JSON.stringify({ version: 1, layout: { ...legacy, windows: old } }), setItem: () => undefined };
    expect(loadWorkspaceLayout(storage)).toEqual(createWorkspaceLayout());
  });
});
