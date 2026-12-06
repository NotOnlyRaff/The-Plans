import { describe, expect, it } from "vitest";
import type { AiConnection, AiStreamEvent } from "@the-plan/contracts";
import type { JarvisAgentEvent } from "../../../packages/contracts/jarvis-experience.js";
import { createSseParser, formatUsd, panelStatus, providerNames, statusLabels } from "../src/jarvis/aiClient";
import { resolveLocalCommand } from "../src/cosmic/command/localCommands";

const base: AiConnection = {
  id: "c", provider: "openai-chatgpt-plan", label: "Personale", accountEmail: null, status: "connected", statusDetail: null, scopes: [],
  planUsageAuthorized: true, active: true, keyHint: null, hasAdminKey: false,
  modes: { rapida: { model: null }, bilanciata: { model: null }, approfondita: { model: null } },
  createdAt: "", updatedAt: "", lastUsedAt: null,
};

describe("JARVIS AI · console", () => {
  it("mostra tutti gli stati richiesti", () => {
    expect(panelStatus(null, false).label).toBe("Non collegato");
    expect(panelStatus({ ...base, status: "authenticating" }, false).label).toBe("Autenticazione in corso");
    expect(panelStatus(base, false).label).toBe("Collegato");
    expect(panelStatus({ ...base, status: "plan_not_authorized" }, false).label).toBe("Utilizzo del piano non autorizzato");
    expect(panelStatus({ ...base, status: "credentials_expired" }, false).label).toBe("Credenziali scadute");
    expect(panelStatus({ ...base, status: "limit_reached" }, false).label).toBe("Limite raggiunto");
    expect(panelStatus({ ...base, status: "unavailable" }, false).label).toBe("Connessione indisponibile");
    expect(panelStatus({ ...base, status: "error" }, false).label).toBe("Errore");
    expect(panelStatus(base, true).label).toBe("Generazione in corso");
    expect(Object.keys(statusLabels)).toHaveLength(10);
  });

  it("etichetta il simulatore come privo di AI reale", () => {
    expect(providerNames.mock).toMatch(/nessuna AI reale/u);
  });

  it("ricompone gli eventi SSE spezzati fra più chunk", () => {
    const received: AiStreamEvent[] = [];
    const parse = createSseParser((event) => received.push(event));
    const text = 'event: delta\ndata: {"type":"delta","text":"Ciao"}\n\nevent: delta\ndata: {"type":"delta","text":" mondo"}\r\n\r\n';
    for (let i = 0; i < text.length; i += 7) parse(text.slice(i, i + 7));
    parse('event: error\ndata: {"type":"error","message":null,"code":"x","text":"t"}', true);
    expect(received.map((event) => event.type)).toEqual(["delta", "delta", "error"]);
    expect(received.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text).join("")).toBe("Ciao mondo");
  });

  it("conserva gli eventi strutturati dell'agente senza trasformarli in risposta testuale", () => {
    const received: (AiStreamEvent | JarvisAgentEvent)[] = [];
    const parse = createSseParser<AiStreamEvent | JarvisAgentEvent>((event) => received.push(event));
    parse('event: activity\ndata: {"type":"activity","v":1,"runId":"run-1","kind":"tool","status":"started","label":"Ricerca missioni"}\n\n');
    expect(received).toMatchObject([{ type: "activity", label: "Ricerca missioni", status: "started" }]);
  });

  it("i costi non disponibili restano «Non disponibile», mai zero", () => {
    expect(formatUsd(null)).toBe("Non disponibile");
  });

  it("i comandi locali Jarvis continuano a funzionare senza AI", () => {
    expect(resolveLocalCommand("apri jarvis")).toMatchObject({ kind: "open", projection: "jarvis" });
    expect(resolveLocalCommand("mostra oggi")).toMatchObject({ kind: "temporal", view: "day" });
    expect(resolveLocalCommand("help").message).toContain("apri calendario");
  });
});
