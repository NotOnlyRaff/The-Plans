import { describe, expect, it } from "vitest";
import {
  clampProjectionRect,
  computeArrangedRects,
  createWorkspaceLayout,
  projectionRect,
  reservedBottomBand,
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

describe("workspace olografico (Direction B · JARVIS permanente)", () => {
  it("parte sulla superficie permanente JARVIS con moduli chiusi e li apre sopra la fascia composer", () => {
    const initial = createWorkspaceLayout();
    expect(initial.order).toEqual([]);
    expect(initial.active).toBeNull();
    expect(initial.windows.priorities.status).toBe("closed");
    expect(initial.windows.timeline.status).toBe("closed");

    const withMissions = workspaceReducer(initial, { type: "open", id: "priorities" });
    expect(withMissions.order).toEqual(["priorities"]);
    expect(withMissions.active).toBe("priorities");
    expect(withMissions.windows.priorities.status).toBe("open");

    const initRect = projectionRect(withMissions, "priorities", viewport);
    expect(initRect.width).toBeGreaterThanOrEqual(viewport.width * 0.54);
    expect(initRect.width).toBeLessThanOrEqual(viewport.width * 0.70);
    // Riserva la fascia inferiore al composer permanente e al Dock
    expect(initRect.y + initRect.height).toBeLessThanOrEqual(viewport.height - reservedBottomBand(viewport));

    const withTimeline = workspaceReducer(withMissions, { type: "open", id: "timeline" });
    const horizon = workspaceReducer(withTimeline, { type: "open", id: "horizon" });
    const allOpen = workspaceReducer(horizon, { type: "open", id: "jarvis" });
    expect(allOpen.order).toEqual(["priorities", "timeline", "horizon", "jarvis"]);
    expect(allOpen.active).toBe("jarvis");

    const closed = workspaceReducer(allOpen, { type: "close", id: "jarvis" });
    expect(closed.windows.jarvis.status).toBe("closed");
    expect(closed.order).toEqual(["priorities", "timeline", "horizon"]);
    expect(closed.active).toBe("horizon");
  });

  it("porta la proiezione selezionata sopra le altre e la recupera dal dock", () => {
    const withMissions = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "priorities" });
    const twoOpen = workspaceReducer(withMissions, { type: "open", id: "timeline" });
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

  it("dispone automaticamente le tab aperte senza sovrapposizioni sopra la fascia composer con arrange", () => {
    const withMissions = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "priorities" });
    const oneArranged = workspaceReducer(withMissions, { type: "arrange", viewport });
    const r1 = projectionRect(oneArranged, "priorities", viewport);
    expect(r1.width).toBeGreaterThanOrEqual(800);
    expect(Math.abs((r1.x + r1.width / 2) - viewport.width / 2)).toBeLessThan(2);
    expect(r1.y + r1.height).toBeLessThanOrEqual(viewport.height - reservedBottomBand(viewport));

    const twoFocused = workspaceReducer(
      workspaceReducer(withMissions, { type: "open", id: "timeline" }),
      { type: "focus", id: "timeline" },
    );
    const twoArranged = workspaceReducer(twoFocused, { type: "arrange", viewport });
    expect(twoArranged.focus).toBeNull();
    const leftRect = projectionRect(twoArranged, "priorities", viewport);
    const rightRect = projectionRect(twoArranged, "timeline", viewport);
    expect(leftRect.x + leftRect.width).toBeLessThan(rightRect.x);
    expect(Math.abs(leftRect.width - rightRect.width)).toBeLessThan(2);

    const threeMap = computeArrangedRects(["priorities", "timeline", "jarvis"], viewport);
    const a = threeMap.get("priorities")!;
    const b = threeMap.get("timeline")!;
    const c = threeMap.get("jarvis")!;
    expect(a.x + a.width).toBeLessThan(b.x);
    expect(b.y + b.height).toBeLessThan(c.y);

    const fourMap = computeArrangedRects(["priorities", "timeline", "jarvis", "horizon"], viewport);
    expect(fourMap.size).toBe(4);
    expect(fourMap.get("priorities")!.x + fourMap.get("priorities")!.width).toBeLessThan(fourMap.get("timeline")!.x);
    expect(fourMap.get("priorities")!.y + fourMap.get("priorities")!.height).toBeLessThan(fourMap.get("jarvis")!.y);
  });

  it("mantiene la geometria di Overview al passaggio da e verso Focus", () => {
    const withMissions = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "priorities" });
    const layout = workspaceReducer(withMissions, { type: "open", id: "timeline" });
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

  it("vincola il drag sopra la fascia composer e mantiene fisso l'angolo opposto al resize", () => {
    const moved = clampProjectionRect({ x: -350, y: 1200, width: 400, height: 320 }, viewport);
    const maxBottom = viewport.height - reservedBottomBand(viewport);
    expect(moved).toEqual({ x: 16, y: maxBottom - 320, width: 400, height: 320 });

    const resized = clampProjectionRect({ ...moved, width: 2800, height: 30 }, viewport, "resize");
    expect(resized).toEqual({ x: 16, y: maxBottom - 320, width: 1408, height: 250 });
  });

  it("mantiene la finestra raggiungibile dopo una riduzione del viewport", () => {
    const withTimeline = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "timeline" });
    const layout = workspaceReducer(withTimeline, {
      type: "setRect",
      id: "timeline",
      rect: { x: 880, y: 340, width: 500, height: 305 },
      viewport,
    });

    const small = { width: 390, height: 460 };
    const rect = projectionRect(layout, "timeline", small);
    expect(rect.width).toBeGreaterThanOrEqual(248);
    expect(rect.height).toBeGreaterThanOrEqual(250);
    expect(rect.x + rect.width).toBeLessThan(small.width);
    expect(rect.y + rect.height).toBeLessThan(small.height);
    expect(projectionRect(layout, "timeline", viewport)).toEqual({
      x: expect.closeTo(880),
      y: expect.closeTo(340),
      width: expect.closeTo(500),
      height: expect.closeTo(305),
    });
  });

  it("ricorda geometria, minimizzazione, ordine e modulo attivo e persiste il reset", () => {
    const withMissions = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "priorities" });
    const withTimeline = workspaceReducer(withMissions, { type: "open", id: "timeline" });
    const moved = workspaceReducer(withTimeline, {
      type: "setRect",
      id: "timeline",
      rect: { x: 850, y: 270, width: 462, height: 375 },
      viewport,
    });
    const hidden = workspaceReducer(moved, { type: "minimize", id: "timeline" });
    const layout = workspaceReducer(hidden, { type: "focus", id: "horizon" });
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

  it("migra un vecchio layout con chat aperta come finestra: produce una sola chat e conserva le geometrie degli altri moduli", () => {
    const storage = memoryStorage();
    const base = createWorkspaceLayout();
    const savedMissionsRect = { x: 0.1, y: 0.08, width: 0.45, height: 0.55 };
    const legacy = {
      ...base,
      windows: {
        ...base.windows,
        priorities: { status: "open" as const, rect: savedMissionsRect },
        chat: { status: "open" as const, rect: { x: 0.18, y: 0.1, width: 0.64, height: 0.72 } },
      },
      order: ["priorities", "chat"],
      active: "chat",
      focus: null,
    };
    storage.setItem("the-plan.workspace-layout.v1", JSON.stringify({ version: 1, layout: legacy }));

    const loaded = loadWorkspaceLayout(storage);
    expect(loaded.windows.chat).toEqual({ status: "closed", rect: null });
    expect(loaded.order).toEqual(["priorities"]);
    expect(loaded.active).toBe("priorities");
    expect(loaded.windows.priorities).toEqual({ status: "open", rect: savedMissionsRect });
  });

  // Sprint 09.0 · conversione stabile: dopo il primo caricamento il layout salvato non contiene più la chat e un secondo
  // caricamento dà lo stesso risultato, con due moduli dalle geometrie distinte e Focus sulla vecchia chat azzerato.
  it("un vecchio layout con chat in Focus e due moduli si converte una volta sola e resta stabile", () => {
    const storage = memoryStorage();
    const base = createWorkspaceLayout();
    const missionsRect = { x: 0.05, y: 0.1, width: 0.35, height: 0.5 };
    const timelineRect = { x: 0.5, y: 0.15, width: 0.4, height: 0.45 };
    storage.setItem("the-plan.workspace-layout.v1", JSON.stringify({ version: 1, layout: {
      ...base,
      windows: { ...base.windows, priorities: { status: "open", rect: missionsRect }, timeline: { status: "open", rect: timelineRect },
        jarvis: { status: "minimized", rect: null }, chat: { status: "open", rect: { x: 0.3, y: 0.1, width: 0.4, height: 0.6 } } },
      order: ["priorities", "timeline", "jarvis", "chat"], active: "chat", focus: "chat",
    } }));
    const first = loadWorkspaceLayout(storage);
    expect(first).toMatchObject({ order: ["priorities", "timeline", "jarvis"], active: "timeline", focus: null });
    expect(first.windows.chat).toEqual({ status: "closed", rect: null });
    expect(first.windows.priorities.rect).toEqual(missionsRect);
    expect(first.windows.timeline.rect).toEqual(timelineRect);
    saveWorkspaceLayout(first, storage);
    expect(loadWorkspaceLayout(storage)).toEqual(first);
    const entered = workspaceReducer(first, { type: "enterChat" });
    expect(entered).toMatchObject({ active: null, focus: null, order: [] });
    expect(entered.windows.timeline.rect).toEqual(timelineRect);
  });

  it("activateChat porta avanti la chat preservando i moduli montati; enterChat riporta alla chat conservando le geometrie salvate", () => {
    const withMissions = workspaceReducer(createWorkspaceLayout(), { type: "open", id: "priorities" });
    const moved = workspaceReducer(withMissions, {
      type: "setRect",
      id: "priorities",
      rect: { x: 120, y: 90, width: 620, height: 480 },
      viewport,
    });
    const chatFront = workspaceReducer(moved, { type: "activateChat" });
    expect(chatFront.active).toBeNull();
    expect(chatFront.focus).toBeNull();
    // Il modulo resta montato ("open") per non perdere ricerche/bozze mentre si torna alla chat
    expect(chatFront.windows.priorities.status).toBe("open");

    // Riapertura ordinaria del Reattore: entra sulla chat, chiude i moduli ma conserva la geometria salvata
    const entered = workspaceReducer(moved, { type: "enterChat" });
    expect(entered.active).toBeNull();
    expect(entered.windows.priorities.status).toBe("closed");
    expect(entered.windows.priorities.rect).toEqual(moved.windows.priorities.rect);

    const reopenedMissions = workspaceReducer(entered, { type: "open", id: "priorities" });
    expect(projectionRect(reopenedMissions, "priorities", viewport)).toEqual({
      x: expect.closeTo(120),
      y: expect.closeTo(90),
      width: expect.closeTo(620),
      height: expect.closeTo(480),
    });
  });

  // Sprint 09.4 · Moduli 3D è ritirato: un layout salvato con «modules» si carica senza perdere le altre finestre.
  it("carica un layout con Moduli 3D aperto e attivo: Moduli sparisce, l'attiva diventa l'ultima finestra aperta", () => {
    const storage = memoryStorage();
    const base = createWorkspaceLayout();
    const missionsRect = { x: 0.05, y: 0.1, width: 0.35, height: 0.5 };
    const taskId = "0b7f3c1e-2a4d-4c8e-9f10-1234567890ab";
    storage.setItem("the-plan.workspace-layout.v1", JSON.stringify({ version: 1, layout: {
      ...base,
      windows: { ...base.windows, priorities: { status: "open", rect: missionsRect }, timeline: { status: "minimized", rect: null },
        modules: { status: "open", rect: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } } },
      missions: { [taskId]: { status: "open", rect: null, title: "Portfolio", origin: null, slot: 0 } },
      order: ["priorities", `mission:${taskId}`, "timeline", "modules"], active: "modules", focus: "modules",
    } }));
    const loaded = loadWorkspaceLayout(storage);
    expect(loaded).toMatchObject({ order: ["priorities", `mission:${taskId}`, "timeline"], active: `mission:${taskId}`, focus: null });
    expect(Object.keys(loaded.windows)).not.toContain("modules");
    expect(loaded.windows.priorities).toEqual({ status: "open", rect: missionsRect });
    expect(loaded.windows.timeline.status).toBe("minimized");
    expect(loaded.missions[taskId]?.title).toBe("Portfolio");
    saveWorkspaceLayout(loaded, storage);
    expect(loadWorkspaceLayout(storage)).toEqual(loaded);
  });

  it("carica un layout con Moduli 3D minimizzato in mezzo all'ordine e lascia invariata l'attiva", () => {
    const storage = memoryStorage();
    const base = createWorkspaceLayout();
    storage.setItem("the-plan.workspace-layout.v1", JSON.stringify({ version: 1, layout: {
      ...base,
      windows: { ...base.windows, priorities: { status: "open", rect: null }, jarvis: { status: "open", rect: null }, modules: { status: "minimized", rect: null } },
      order: ["priorities", "modules", "jarvis"], active: "jarvis", focus: null,
    } }));
    expect(loadWorkspaceLayout(storage)).toMatchObject({ order: ["priorities", "jarvis"], active: "jarvis", focus: null });
  });

  it("un id sconosciuto non ritirato continua a invalidare il layout salvato", () => {
    const base = createWorkspaceLayout();
    const storage = { getItem: () => JSON.stringify({ version: 1, layout: { ...base, windows: { ...base.windows, ignoto: { status: "open", rect: null } }, order: ["ignoto"], active: "ignoto" } }), setItem: () => undefined };
    expect(loadWorkspaceLayout(storage)).toEqual(createWorkspaceLayout());
  });
});
