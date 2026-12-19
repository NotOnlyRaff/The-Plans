import { describe, expect, it } from "vitest";
import type { AiConversationSummary } from "@the-plan/contracts";
import {
  closeChatInStrip,
  draftKeyFor,
  ensureChatInStrip,
  initialOpenChatIds,
  loadOpenChats,
  openChatIn,
  resolveOpenTabs,
  saveOpenChats,
} from "../../src/jarvis/openChats";

function makeSummary(id: string, title: string, overrides: Partial<AiConversationSummary> = {}): AiConversationSummary {
  return {
    id,
    title,
    connectionId: "conn-a",
    messageCount: 2,
    generating: false,
    createdAt: "2026-12-18T10:00:00.000Z",
    updatedAt: "2026-12-18T10:00:00.000Z",
    ...overrides,
  };
}

describe("JARVIS · striscia conversazioni aperte e bozze per chat", () => {
  it("isola le bozze per conversazione e per nuova chat di ogni account", () => {
    expect(draftKeyFor("conn-a", "chat-1")).toBe("conv:chat-1");
    expect(draftKeyFor("conn-a", "chat-2")).toBe("conv:chat-2");
    expect(draftKeyFor("conn-a", null)).toBe("new:conn-a");
    expect(draftKeyFor("conn-b", null)).toBe("new:conn-b");
  });

  it("evita duplicati riaprendo una conversazione già nella striscia e mantiene posizioni stabili durante lo streaming", () => {
    const list = [
      makeSummary("c1", "Sito portfolio"),
      makeSummary("c2", "Allenamento"),
      makeSummary("c3", "Studio di armonia"),
    ];

    // Ordine aperto fisso [c2, c1]: anche se c1 è in streaming, c2 non salta
    const tabs = resolveOpenTabs({
      storedIds: ["c2", "c1"],
      accountConversations: list,
      activeConversationId: "c2",
      generatingConversationId: "c1",
    });
    expect(tabs.map((t) => [t.id, t.generating])).toEqual([
      ["c2", false],
      ["c1", true],
    ]);

    // Riaprire c1 dalla cronologia non crea duplicati
    expect(ensureChatInStrip(["c2", "c1"], "c1")).toEqual(["c2", "c1"]);
    // Aprire c3 dalla cronologia la aggiunge una sola volta
    expect(ensureChatInStrip(["c2", "c1"], "c3")).toEqual(["c3", "c2", "c1"]);
  });

  it("chiude una scheda dalla striscia scegliendo la scheda adiacente senza perdere la cronologia", () => {
    expect(closeChatInStrip(["c1", "c2", "c3"], "c2", "c2")).toEqual({
      nextIds: ["c1", "c3"],
      nextActiveId: "c3",
    });
    expect(closeChatInStrip(["c1", "c2"], "c2", "c1")).toEqual({
      nextIds: ["c1"],
      nextActiveId: "c1",
    });
    expect(closeChatInStrip(["c1"], "c1", "c1")).toEqual({
      nextIds: [],
      nextActiveId: null,
    });
  });

  it("salva e rilegge la mappa delle chat aperte in modo resiliente", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    };
    saveOpenChats({ "conn-a": ["c1", "c2"] }, storage);
    expect(loadOpenChats(storage)).toEqual({ "conn-a": ["c1", "c2"] });
    expect(loadOpenChats({ getItem: () => "{malformed" })).toEqual({});
  });

  // Sprint 09.0 · regressione: con la striscia iniziale (4 chat recenti) il primo clic lasciava solo la chat scelta.
  it("selezionare una chat dalla striscia iniziale conserva le altre schede aperte", () => {
    const list = [makeSummary("c1", "Uguale"), makeSummary("c2", "Uguale"), makeSummary("c3", "Piano")];
    expect(openChatIn({}, "conn-a", "c3", list)).toEqual({ "conn-a": ["c1", "c2", "c3"] });
    const map = { "conn-a": ["c1", "c2", "c3"] };
    expect(openChatIn(map, "conn-a", "c2", list)).toBe(map);
    expect(openChatIn(map, "conn-a", "c9", list)["conn-a"]).toEqual(["c9", "c1", "c2", "c3"]);
  });

  it("la striscia iniziale contiene solo chat dell'account con messaggi: le conversazioni vuote restano in cronologia", () => {
    const list = [
      makeSummary("vuota", "Nuova conversazione", { connectionId: null, messageCount: 0 }),
      makeSummary("altro", "Altro account", { connectionId: "conn-b" }),
      makeSummary("c1", "Mia"),
    ];
    expect(initialOpenChatIds(list, "conn-a")).toEqual(["c1"]);
    expect(initialOpenChatIds(list, "conn-b")).toEqual(["altro"]);
    const shown = list.filter((item) => !item.messageCount || item.connectionId === "conn-b");
    expect(resolveOpenTabs({ storedIds: undefined, accountConversations: shown, activeConversationId: null, generatingConversationId: null }).map((tab) => tab.id)).toEqual(["altro"]);
  });
});
