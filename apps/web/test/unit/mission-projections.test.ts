// Sprint 03.4.4 · Holographic Mission Architect: mission projections in the workspace layout.
import { describe, expect, it } from "vitest";
import { allProjectionIds, createWorkspaceLayout, missionProjectionId, projectionRect, projectionStatus, workspaceReducer } from "../../src/cosmic/command/workspaceLayout";
import { loadWorkspaceLayout, saveWorkspaceLayout } from "../../src/cosmic/command/workspaceStorage";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const viewport = { width: 1440, height: 900 };

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
}

describe("proiezioni missione", () => {
  it("apre più missioni insieme e non duplica quella già aperta: la porta in primo piano", () => {
    const one = workspaceReducer(createWorkspaceLayout(), { type: "openMission", taskId: a, title: "A", origin: { kind: "projection", id: "priorities" } });
    const two = workspaceReducer(one, { type: "openMission", taskId: b, title: "B", origin: null });
    expect(Object.keys(two.missions)).toEqual([a, b]);
    expect(two.active).toBe(missionProjectionId(b));
    expect(two.order.slice(-2)).toEqual([missionProjectionId(a), missionProjectionId(b)]);
    // Different default geometry: the second projection cascades instead of covering the first.
    expect(projectionRect(two, missionProjectionId(b), viewport).x).toBeGreaterThan(projectionRect(two, missionProjectionId(a), viewport).x);

    const again = workspaceReducer(two, { type: "openMission", taskId: a, origin: { kind: "route", route: "#/tasks?area=lavoro" } });
    expect(Object.keys(again.missions)).toHaveLength(2);
    expect(again.active).toBe(missionProjectionId(a));
    expect(again.order.at(-1)).toBe(missionProjectionId(a));
    expect(again.order.filter((id) => id === missionProjectionId(a))).toHaveLength(1);
    expect(again.missions[a]).toMatchObject({ title: "A", origin: { kind: "route", route: "#/tasks?area=lavoro" } });
  });

  it("minimizza, ripristina e chiude una missione senza toccare le altre", () => {
    let layout = workspaceReducer(createWorkspaceLayout(), { type: "openMission", taskId: a, title: "A", origin: null });
    layout = workspaceReducer(layout, { type: "openMission", taskId: b, title: "B", origin: null });
    const minimized = workspaceReducer(layout, { type: "minimize", id: missionProjectionId(b) });
    expect(projectionStatus(minimized, missionProjectionId(b))).toBe("minimized");
    expect(minimized.active).toBe(missionProjectionId(a));
    const restored = workspaceReducer(minimized, { type: "open", id: missionProjectionId(b) });
    expect(projectionStatus(restored, missionProjectionId(b))).toBe("open");
    expect(restored.active).toBe(missionProjectionId(b));

    const closed = workspaceReducer(restored, { type: "close", id: missionProjectionId(b) });
    expect(closed.missions[b]).toBeUndefined();
    expect(closed.order).not.toContain(missionProjectionId(b));
    expect(closed.missions[a]?.status).toBe("open");
    expect(allProjectionIds(closed)).toContain(missionProjectionId(a));
    // A closed mission is not reopened by the generic open action: only openMission brings it back.
    expect(workspaceReducer(closed, { type: "open", id: missionProjectionId(b) })).toBe(closed);
  });

  it("sposta, ridimensiona e mette in Focus una missione come le altre proiezioni", () => {
    const layout = workspaceReducer(createWorkspaceLayout(), { type: "openMission", taskId: a, title: "A", origin: null });
    const moved = workspaceReducer(layout, { type: "setRect", id: missionProjectionId(a), rect: { x: 100, y: 120, width: 300, height: 320 }, viewport, mode: "resize" });
    expect(projectionRect(moved, missionProjectionId(a), viewport)).toEqual({ x: expect.closeTo(100), y: expect.closeTo(120), width: expect.closeTo(300), height: expect.closeTo(320) });
    const focused = workspaceReducer(moved, { type: "focus", id: missionProjectionId(a) });
    expect(focused.focus).toBe(missionProjectionId(a));
    expect(workspaceReducer(focused, { type: "overview" }).missions).toEqual(moved.missions);
    expect(workspaceReducer(focused, { type: "missionTitle", taskId: a, title: "A rinominata" }).missions[a]?.title).toBe("A rinominata");
  });

  it("ricorda le missioni aperte, accetta layout salvati prima dello sprint e scarta quelli non validi", () => {
    let layout = workspaceReducer(createWorkspaceLayout(), { type: "openMission", taskId: a, title: "A", origin: { kind: "route", route: "#/settori/lavoro?panel=tasks" } });
    layout = workspaceReducer(layout, { type: "openMission", taskId: b, title: "B", origin: { kind: "projection", id: missionProjectionId(a) } });
    layout = workspaceReducer(layout, { type: "minimize", id: missionProjectionId(a) });
    const storage = memoryStorage();
    saveWorkspaceLayout(layout, storage);
    expect(loadWorkspaceLayout(storage)).toEqual(layout);

    const legacy = { ...createWorkspaceLayout() } as Partial<ReturnType<typeof createWorkspaceLayout>>;
    delete legacy.missions;
    expect(loadWorkspaceLayout({ getItem: () => JSON.stringify({ version: 1, layout: legacy }), setItem: () => {} })).toEqual(createWorkspaceLayout());

    const orphan = { ...layout, order: [...layout.order, missionProjectionId("33333333-3333-4333-8333-333333333333")] };
    expect(loadWorkspaceLayout({ getItem: () => JSON.stringify({ version: 1, layout: orphan }), setItem: () => {} })).toEqual(createWorkspaceLayout());
    const external = { ...layout, missions: { ...layout.missions, [a]: { ...layout.missions[a], origin: { kind: "route", route: "https://example.com" } } } };
    expect(loadWorkspaceLayout({ getItem: () => JSON.stringify({ version: 1, layout: external }), setItem: () => {} })).toEqual(createWorkspaceLayout());
  });

  it("il reset chiude le missioni proiettate", () => {
    const layout = workspaceReducer(createWorkspaceLayout(), { type: "openMission", taskId: a, title: "A", origin: null });
    expect(workspaceReducer(layout, { type: "reset" }).missions).toEqual({});
  });
});
