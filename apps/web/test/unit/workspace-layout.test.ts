import { describe, expect, it } from "vitest";
import {
  clampProjectionRect,
  computeArrangedRects,
  createWorkspaceLayout,
  projectionRect,
  workspaceReducer,
} from "../../src/cosmic/command/workspaceLayout";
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
  it("parte con una sola tab Missioni ampia e centrata e apre i 4 pilastri", () => {
    const initial = createWorkspaceLayout();
    expect(initial.order).toEqual(["priorities"]);
    expect(initial.active).toBe("priorities");
    expect(initial.windows.priorities.status).toBe("open");
    expect(initial.windows.timeline.status).toBe("closed");

    const initRect = projectionRect(initial, "priorities", viewport);
    expect(initRect.width).toBeGreaterThanOrEqual(viewport.width * 0.56);
    expect(initRect.width).toBeLessThanOrEqual(viewport.width * 0.70);

    const withTimeline = workspaceReducer(initial, { type: "open", id: "timeline" });
    const modules = workspaceReducer(withTimeline, { type: "open", id: "modules" });
    const allOpen = workspaceReducer(modules, { type: "open", id: "jarvis" });
    expect(allOpen.order).toEqual(["priorities", "timeline", "modules", "jarvis"]);
    expect(allOpen.active).toBe("jarvis");

    const closed = workspaceReducer(allOpen, { type: "close", id: "jarvis" });
    expect(closed.windows.jarvis.status).toBe("closed");
    expect(closed.order).toEqual(["priorities", "timeline", "modules"]);
    expect(closed.active).toBe("modules");
  });

  it("porta la proiezione selezionata sopra le altre e la recupera dal dock", () => {
    const twoOpen = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" });
    const active = workspaceReducer(twoOpen, { type: "activate", id: "priorities" });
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

  it("dispone automaticamente le tab aperte senza sovrapposizioni con l'azione arrange", () => {
    // 1 tab → centrata e ampia
    const oneArranged = workspaceReducer(createWorkspaceLayout(), { type: "arrange", viewport });
    const r1 = projectionRect(oneArranged, "priorities", viewport);
    expect(r1.width).toBeGreaterThanOrEqual(800);
    expect(Math.abs((r1.x + r1.width / 2) - viewport.width / 2)).toBeLessThan(2);

    // 2 tab → affiancate 50/50 senza sovrapposizioni, azzerando Focus
    const twoFocused = workspaceReducer(
      workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" }),
      { type: "focus", id: "timeline" },
    );
    const twoArranged = workspaceReducer(twoFocused, { type: "arrange", viewport });
    expect(twoArranged.focus).toBeNull();
    const leftRect = projectionRect(twoArranged, "priorities", viewport);
    const rightRect = projectionRect(twoArranged, "timeline", viewport);
    expect(leftRect.x + leftRect.width).toBeLessThan(rightRect.x);
    expect(Math.abs(leftRect.width - rightRect.width)).toBeLessThan(2);

    // 3 tab → colonna primaria sinistra + due impilate a destra, nessuna sovrapposizione
    const threeMap = computeArrangedRects(["priorities", "timeline", "jarvis"], viewport);
    const a = threeMap.get("priorities")!;
    const b = threeMap.get("timeline")!;
    const c = threeMap.get("jarvis")!;
    expect(a.x + a.width).toBeLessThan(b.x);
    expect(b.y + b.height).toBeLessThan(c.y);

    // 4 tab → griglia 2×2
    const fourMap = computeArrangedRects(["priorities", "timeline", "jarvis", "modules"], viewport);
    expect(fourMap.size).toBe(4);
    expect(fourMap.get("priorities")!.x + fourMap.get("priorities")!.width).toBeLessThan(fourMap.get("timeline")!.x);
    expect(fourMap.get("priorities")!.y + fourMap.get("priorities")!.height).toBeLessThan(fourMap.get("jarvis")!.y);
  });

  it("mantiene la geometria di Overview al passaggio da e verso Focus", () => {
    const layout = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" });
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
    const withTimeline = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" });
    const layout = workspaceReducer(withTimeline, {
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
    const withTimeline = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" });
    const moved = workspaceReducer(withTimeline, {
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

  it("la Chat è una proiezione centrale e ampia; un layout salvato prima della Chat si carica e la ritrova chiusa", () => {
    const withChat = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "chat" });
    const rect = projectionRect(withChat, "chat", viewport);
    expect(rect.width).toBeGreaterThanOrEqual(viewport.width * 0.6);
    expect(Math.abs(rect.x + rect.width / 2 - viewport.width / 2)).toBeLessThan(2);

    const storage = memoryStorage();
    const legacy = createWorkspaceLayout();
    const { chat: _chat, ...windows } = legacy.windows;
    void _chat;
    storage.setItem("the-plan.workspace-layout.v1", JSON.stringify({ version: 1, layout: { ...legacy, windows } }));
    const loaded = loadWorkspaceLayout(storage);
    expect(loaded.windows.chat.status).toBe("closed");
    expect(loaded.windows.priorities.status).toBe("open");
  });

  it("riaprendo il Reattore torna l'ultima vista usata (Missioni dopo la Chat, oppure la Chat)", () => {
    const storage = memoryStorage();
    let layout = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "chat" });
    layout = workspaceReducer(layout, { type: "open", id: "priorities" });
    saveWorkspaceLayout(layout, storage);
    expect(loadWorkspaceLayout(storage).active).toBe("priorities");

    layout = workspaceReducer(layout, { type: "activate", id: "chat" });
    saveWorkspaceLayout(layout, storage);
    const reopened = loadWorkspaceLayout(storage);
    expect(reopened.active).toBe("chat");
    expect(reopened.windows.chat.status).toBe("open");
  });
});
