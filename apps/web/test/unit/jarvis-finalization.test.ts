import { describe, expect, it } from "vitest";
import type { AgentPermissionsResponse } from "@the-plan/contracts/agent";
import type { PersonalMemory } from "@the-plan/contracts/memory";
import { memoryState } from "../../src/jarvis/MemoryCenter";
import { permissionLabel } from "../../src/jarvis/Permissions";
import { effectivePermission } from "../../src/jarvis/permissionsClient";

/** Sprint 05.8 · stati delle memorie e spiegazione dei permessi mostrati nell'interfaccia. */
const memory: PersonalMemory = {
  id: "m", kind: "fact", content: "x", status: "confirmed", sensitivity: "normal", provenance: "explicit", source: null, sharedConnectionIds: [],
  validFrom: null, validUntil: null, supersedesId: null, version: 1, createdAt: "", updatedAt: "",
};

describe("Sprint 05.8 · Memory Center e autorizzazioni", () => {
  it("distingue suggerita, solo locale, condivisa, privata, sospesa e superata", () => {
    expect(memoryState({ ...memory, status: "proposed", sensitivity: "sensitive" }).key).toBe("proposed");
    expect(memoryState(memory).key).toBe("local");
    expect(memoryState({ ...memory, sharedConnectionIds: ["c1", "c2"] })).toEqual({ key: "shared", label: "Condivisa con 2 connessioni" });
    expect(memoryState({ ...memory, sensitivity: "sensitive" }).key).toBe("private");
    expect(memoryState({ ...memory, status: "suspended", sharedConnectionIds: ["c1"] }).key).toBe("suspended");
    expect(memoryState({ ...memory, status: "superseded" }).key).toBe("superseded");
  });

  it("permesso effettivo: connessione specifica > tutte le connessioni > predefinito; etichette leggibili", () => {
    const data = {
      environment: "personal", grants: [
        { permission: "share.calendar", connectionId: null, granted: true, updatedAt: "" },
        { permission: "share.calendar", connectionId: "c1", granted: false, updatedAt: "" },
      ],
      defaults: { "share.calendar": false, "read.calendar": false },
      descriptions: {}, categories: [{ id: "calendar", label: "Calendario e disponibilità", consumers: [] }],
    } as unknown as AgentPermissionsResponse;
    expect(effectivePermission(data, "share.calendar", "c1")).toBe(false);
    expect(effectivePermission(data, "share.calendar", "c2")).toBe(true);
    expect(effectivePermission(data, "read.calendar", "c1")).toBe(false);
    expect(permissionLabel("share.calendar")).toBe("Condivisione · Calendario");
    expect(permissionLabel("propose.body")).toBe("Proposte · THE BODY · allenamento");
    expect(permissionLabel("propose.missions")).toBe("Proposte · Missioni");
  });
});
