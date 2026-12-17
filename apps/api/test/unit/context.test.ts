import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { composeContext } from "../../src/context/compose.js";
import { authorizeContextForEgress } from "../../src/context/authorize.js";

const base = {
  environment: "test" as const, localOwnerId: "local", conversationId: "conversation",
  conversationRevision: "1", currentMessage: "Cosa studio?", currentMessageId: "current",
  connectionId: "account", allowConversation: true, allowPersonalMemories: true, maxInputTokens: 6000,
};

describe("bounded context", () => {
  it("keeps the current message and reads no restricted sources", async () => {
    const query = vi.fn();
    const result = await composeContext({ query } as unknown as Pool,
      { ...base, allowConversation: false, allowPersonalMemories: false }, new AbortController().signal);
    expect(query).not.toHaveBeenCalled();
    expect(result.turns).toEqual([{ role: "user", content: base.currentMessage }]);
    expect(result.exclusions).toHaveLength(2);
  });

  it("retains recent history in order and includes only database-authorized memories", async () => {
    const now = new Date("2026-12-06T09:00:00Z");
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [
        { id: "second", role: "assistant", content: "Risposta", created_at: now, seq: "2" },
        { id: "first", role: "user", content: "Domanda", created_at: now, seq: "1" },
      ] })
      .mockResolvedValueOnce({ rows: [{ id: "memory", content: "Preferisco musica", version: 3, updated_at: now }] });
    const result = await composeContext({ query } as unknown as Pool, base, new AbortController().signal);
    expect(result.turns.map((turn) => turn.role)).toEqual(["user", "assistant", "user", "user"]);
    expect(result.turns[2]?.content).toContain("Preferisco musica");
    expect(result.turns.at(-1)?.content).toBe(base.currentMessage);
    expect(result.turns.filter((turn) => turn.content === base.currentMessage)).toHaveLength(1);
    expect(result.sharedSources.map((source) => source.id)).toEqual(["second", "first", "memory"]);
    expect(query.mock.calls[1]?.[0]).toContain("shared_connection_ids @>");
  });

  it("rejects insufficient budgets without shortening the user message", async () => {
    await expect(composeContext({ query: vi.fn() } as unknown as Pool,
      { ...base, maxInputTokens: 1 }, new AbortController().signal)).rejects.toThrow("Budget");
  });

  it("fails closed if a memory grant or version changed before egress", async () => {
    const now = new Date("2026-12-06T09:00:00Z");
    const result = {
      turns: [{ role: "user" as const, content: "Context" }], locallyConsulted: [],
      sharedSources: [{ kind: "personal_memory" as const, id: "memory", revision: "3", title: null,
        location: null, observedAt: now.toISOString(), environment: "test" as const }],
      estimatedTokens: 10, exclusions: [], limitations: [], truncated: false,
    };
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await expect(authorizeContextForEgress({ query } as unknown as Pool, base, result,
      new AbortController().signal)).rejects.toThrow("Autorizzazione");
    expect(query.mock.calls[0]?.[0]).toContain("shared_connection_ids @>");
    query.mockResolvedValue({ rows: [{ version: 3 }] });
    await expect(authorizeContextForEgress({ query } as unknown as Pool, base, result,
      new AbortController().signal)).resolves.toEqual(result);
  });

  it("bounds a long conversation without duplicating or shortening the current message", async () => {
    const now = new Date("2026-12-06T09:00:00Z");
    const history = Array.from({ length: 12 }, (_, index) => ({
      id: `old-${index}`, role: index % 2 ? "user" : "assistant", content: `Turno ${index} `.repeat(200),
      created_at: now, seq: String(100 - index),
    }));
    const query = vi.fn().mockResolvedValue({ rows: history });
    const result = await composeContext({ query } as unknown as Pool,
      { ...base, allowPersonalMemories: false, currentMessage: "Domanda corrente unica" }, new AbortController().signal);
    expect(result.truncated).toBe(true);
    expect(result.turns.at(-1)).toEqual({ role: "user", content: "Domanda corrente unica" });
    expect(result.turns.filter((turn) => turn.content === "Domanda corrente unica")).toHaveLength(1);
    expect(result.estimatedTokens).toBeLessThan(6000);
  });

  it("never consults a sensitive or unshared memory through the query", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await composeContext({ query } as unknown as Pool,
      { ...base, allowConversation: false }, new AbortController().signal);
    expect(query.mock.calls[0]?.[0]).toContain("sensitivity='normal'");
    expect(query.mock.calls[0]?.[0]).toContain("shared_connection_ids @>");
    expect(query.mock.calls[0]?.[0]).toContain("status='confirmed'");
  });
});
