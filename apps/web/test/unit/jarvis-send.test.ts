import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiConnection, AiConversation, AiMessage, AiStreamEvent } from "@the-plan/contracts";
import {
  connectionName, connectionNextStep, createDeltaBuffer, findAcceptedSend, mergeConversation, readiness, streamMessage, UncertainSend, upsertMessages,
} from "../../src/jarvis/aiClient";
import { RequestError } from "../../src/missions/missionClient";
import { parseBlocks, parseEmphasis, parseInline, parseParagraph } from "../../src/jarvis/RichText";

/** Sprint 08 · client JARVIS: esiti dell'invio, ripresa, raggruppamento dei delta, prontezza e resa sicura. */
const connection: AiConnection = {
  id: "c", provider: "openai-chatgpt-plan", label: "Personale", accountEmail: "a@b.it", status: "connected", statusDetail: null, scopes: [],
  planUsageAuthorized: true, active: true, keyHint: null, hasAdminKey: false,
  modes: { rapida: { model: null }, bilanciata: { model: "m" }, approfondita: { model: null } },
  createdAt: "", updatedAt: "", lastUsedAt: null,
};
const message = (id: string, role: AiMessage["role"], content: string, status: AiMessage["status"] = "completed", createdAt = "2026-12-18T10:00:00.000Z"): AiMessage => ({
  id, conversationId: "k", role, content, status, connectionId: "c", connectionLabel: "Personale", provider: "mock", model: "m", mode: "bilanciata",
  errorCode: null, errorMessage: null, createdAt, completedAt: null,
} as AiMessage);
const conversation = (messages: AiMessage[], extra: Partial<AiConversation> = {}): AiConversation => ({
  id: "k", title: "t", createdAt: "", updatedAt: "", messageCount: messages.length, generating: false, messages, ...extra,
});

function sseBody(chunks: string[], end: "close" | "error" = "close") {
  const encoder = new TextEncoder();
  const queue = [...chunks];
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = queue.shift();
      if (next !== undefined) controller.enqueue(encoder.encode(next));
      else if (end === "close") controller.close();
      else controller.error(new TypeError("network error"));
    },
  });
}
const frame = (event: object) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`;

afterEach(() => { vi.unstubAllGlobals(); });

describe("JARVIS · esito dell'invio", () => {
  const body = { content: "Ciao", idempotencyKey: "chiave-di-prova-1" };

  it("rete caduta prima della risposta → esito incerto, non un rifiuto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const error = await streamMessage("k", body, () => undefined).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(UncertainSend);
    expect((error as UncertainSend).accepted).toBe(false);
  });

  it("API locale non raggiunta dal proxy → esito incerto da riconciliare, non un rifiuto", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "api_unreachable", message: "x" }), { status: 503 })));
    expect(await streamMessage("k", body, () => undefined).catch((reason: unknown) => reason)).toBeInstanceOf(UncertainSend);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "network", message: "OpenAI non raggiungibile" }), { status: 503 })));
    expect(await streamMessage("k", body, () => undefined).catch((reason: unknown) => reason)).toBeInstanceOf(RequestError);
  });

  it("rifiuto esplicito con la selezione corrente → RequestError con i dettagli del conflitto", async () => {
    const current = { connectionId: "c", label: "Personale", provider: "mock", mode: "bilanciata", model: "nuovo", reasoningEffort: null };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "model_changed", message: "cambiata", current }), { status: 409 })));
    const error = await streamMessage("k", body, () => undefined).catch((reason: unknown) => reason) as RequestError;
    expect(error).toBeInstanceOf(RequestError);
    expect(error.details).toMatchObject({ code: "model_changed", current: { model: "nuovo" } });
  });

  it("stream chiuso dopo accepted senza esito → incerto ma accettato; la ripresa restituisce in_progress", async () => {
    const accepted = { type: "accepted", userMessage: message("u", "user", "Ciao"), assistantMessage: message("a", "assistant", "", "pending") };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(sseBody([frame(accepted), frame({ type: "delta", text: "Sal" })], "error"))));
    const seen: string[] = [];
    const error = await streamMessage("k", body, (event) => seen.push(event.type)).catch((reason: unknown) => reason) as UncertainSend;
    expect(seen).toEqual(["accepted", "delta"]);
    expect(error.accepted).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(sseBody([frame({ ...accepted, replayed: true }), frame({ type: "in_progress", message: message("a", "assistant", "Sal", "streaming") })]))));
    expect(await streamMessage("k", body, () => undefined)).toBe("in_progress");
  });

  it("ignora commenti `: ping` ed eventi sconosciuti e restituisce l'esito", async () => {
    const events: AiStreamEvent[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(sseBody([": ping\n\n", frame({ type: "nuovo_evento", x: 1 }), frame({ type: "done", message: message("a", "assistant", "ok") })]))));
    expect(await streamMessage("k", body, (event) => events.push(event as AiStreamEvent))).toBe("done");
    expect(events.at(-1)?.type).toBe("done");
  });
});

describe("JARVIS · ripresa e cronologia", () => {
  it("riconosce un invio già accettato dal testo e dall'ora, e la risposta collegata", () => {
    const loaded = conversation([message("u0", "user", "Ciao", "completed", "2026-12-18T09:00:00.000Z"), message("a0", "assistant", "x"), message("u1", "user", "Ciao", "completed", "2026-12-18T10:00:01.000Z"), message("a1", "assistant", "", "streaming")]);
    const found = findAcceptedSend(loaded, { conversationId: "k", idempotencyKey: "x", content: "Ciao", connectionId: "c", startedAt: "2026-12-18T10:00:00.000Z" });
    expect(found?.user.id).toBe("u1");
    expect(found?.reply?.id).toBe("a1");
    expect(findAcceptedSend(loaded, { conversationId: "k", idempotencyKey: "x", content: "Altro", connectionId: "c", startedAt: "2026-12-18T10:00:00.000Z" })).toBeNull();
  });

  it("una pagina recente non cancella i messaggi precedenti già caricati", () => {
    const shown = conversation([message("1", "user", "a"), message("2", "assistant", "b"), message("3", "user", "c"), message("4", "assistant", "", "streaming")], { hasEarlier: false });
    const page = conversation([message("3", "user", "c"), message("4", "assistant", "fine")], { hasEarlier: true });
    const merged = mergeConversation(shown, page);
    expect(merged.messages.map((item) => item.id)).toEqual(["1", "2", "3", "4"]);
    expect(merged.messages.at(-1)?.content).toBe("fine");
    expect(merged.hasEarlier).toBe(false);
  });

  it("upsert aggiorna per ID e ricalcola la generazione in corso", () => {
    const value = upsertMessages(conversation([message("u", "user", "a")]), [message("a", "assistant", "", "pending")]);
    expect(value.generating).toBe(true);
    expect(upsertMessages(value, [message("a", "assistant", "ok")]).generating).toBe(false);
  });
});

describe("JARVIS · delta per frame", () => {
  it("mostra subito il primo testo, raggruppa i successivi nello stesso frame e consegna il resto prima dell'esito", () => {
    const frames: (() => void)[] = [];
    const applied: string[] = [];
    const buffer = createDeltaBuffer((text) => applied.push(text), (callback) => frames.push(callback));
    buffer.push("Ciao");
    expect(applied).toEqual(["Ciao"]);
    buffer.push(" mon"); buffer.push("do");
    expect(frames).toHaveLength(1);
    frames.shift()!();
    expect(applied).toEqual(["Ciao", " mondo"]);
    buffer.push("!");
    buffer.close();
    expect(applied).toEqual(["Ciao", " mondo", "!"]);
    buffer.push("dopo");
    frames.forEach((callback) => callback());
    expect(applied).toEqual(["Ciao", " mondo", "!"]);
  });
});

describe("JARVIS · prontezza della connessione", () => {
  it("distingue identità collegata, scadenza, non verificabile, modello mancante e pronta", () => {
    expect(readiness(null, null).key).toBe("none");
    expect(readiness({ ...connection, status: "authenticating" }, "m").canSend).toBe(false);
    expect(readiness({ ...connection, status: "plan_not_authorized" }, "m")).toMatchObject({ key: "not_authorized", canSend: false });
    expect(readiness({ ...connection, status: "credentials_expired" }, "m")).toMatchObject({ key: "expired", canSend: false });
    expect(readiness({ ...connection, status: "unavailable" }, "m")).toMatchObject({ key: "unverifiable", canSend: true });
    expect(readiness(connection, null)).toMatchObject({ key: "no_model", canSend: false });
    expect(readiness(connection, "m")).toMatchObject({ key: "ready", canSend: true });
  });

  it("due connessioni con lo stesso nome restano distinguibili", () => {
    expect(connectionName(connection)).toBe("Personale · a@b.it");
    expect(connectionName({ label: "Personale", accountEmail: null, keyHint: "9f2a" })).toBe("Personale · chiave …9f2a");
  });
});

describe("JARVIS · resa sicura", () => {
  it("separa testo e codice, anche con un blocco non ancora chiuso durante lo streaming", () => {
    expect(parseBlocks("Ecco:\n```ts\nconst a = 1;\n```\nFine")).toEqual([
      { kind: "text", text: "Ecco:" }, { kind: "code", language: "ts", code: "const a = 1;" }, { kind: "text", text: "Fine" },
    ]);
    expect(parseBlocks("Inizio\n```\n<script>alert(1)</script>")).toEqual([{ kind: "text", text: "Inizio" }, { kind: "code", language: "", code: "<script>alert(1)</script>" }]);
  });

  it("rende link solo gli URL http(s) e lascia la punteggiatura fuori dal link", () => {
    expect(parseInline("Vedi https://example.com/a.")).toEqual([{ kind: "text", text: "Vedi " }, { kind: "link", href: "https://example.com/a", text: "https://example.com/a" }, { kind: "text", text: "." }]);
    expect(parseInline("javascript:alert(1) e data:text/html,x").every((part) => part.kind === "text")).toBe(true);
    expect(parseInline("(https://it.wikipedia.org/wiki/Roma_(città))").find((part) => part.kind === "link")?.href).toBe("https://it.wikipedia.org/wiki/Roma_(città)");
  });

  // Sprint 09.0 · le risposte reali usano titoli, elenchi e grassetto: resi come struttura, mai come HTML del modello.
  it("riconosce titoli, elenchi puntati e numerati e lascia il resto come testo", () => {
    expect(parseParagraph("### Piano\nEcco i passi:\n- uno\n- due\n3. tre\n4. quattro\nFine")).toEqual([
      { kind: "heading", text: "Piano" },
      { kind: "paragraph", text: "Ecco i passi:" },
      { kind: "list", ordered: false, start: 1, items: ["uno", "due"] },
      { kind: "list", ordered: true, start: 3, items: ["tre", "quattro"] },
      { kind: "paragraph", text: "Fine" },
    ]);
    expect(parseParagraph("Una riga\nseconda riga")).toEqual([{ kind: "paragraph", text: "Una riga\nseconda riga" }]);
    expect(parseParagraph("-trattino senza spazio")).toEqual([{ kind: "paragraph", text: "-trattino senza spazio" }]);
  });

  it("il grassetto resta testo: nessun tag e i link passano comunque dal filtro http(s)", () => {
    expect(parseEmphasis("Prima **importante** poi")).toEqual([{ strong: false, text: "Prima " }, { strong: true, text: "importante" }, { strong: false, text: " poi" }]);
    expect(parseEmphasis("2 ** 3 e ** niente")).toEqual([{ strong: false, text: "2 ** 3 e ** niente" }]);
    const [, bold] = parseEmphasis("Apri **<img src=x onerror=alert(1)> javascript:alert(1)**");
    expect(bold).toEqual({ strong: true, text: "<img src=x onerror=alert(1)> javascript:alert(1)" });
    expect(parseInline(bold!.text).every((part) => part.kind === "text")).toBe(true);
  });
});

describe("JARVIS · Connessioni: stato e azione successiva", () => {
  const step = (extra: Partial<AiConnection>, model: string | null = "m") => {
    const item = { ...connection, ...extra };
    return connectionNextStep(item, readiness(item, model));
  };
  it("un account pronto: «Apri la chat» se è in uso, altrimenti «Usa nella chat»", () => {
    expect(step({})).toMatchObject({ action: "chat" });
    expect(step({ active: false })).toMatchObject({ action: "use" });
  });
  it("identità verificata ma senza modello: si sceglie il modello nella chat", () => {
    expect(step({ active: false }, null)).toMatchObject({ action: "use" });
    expect(step({}, null).text).toContain("Scegli un modello");
  });
  it("nuovo accesso: ChatGPT si ricollega, OpenAI API cambia chiave, il simulatore si rimuove", () => {
    for (const status of ["credentials_expired", "plan_not_authorized", "not_connected"] as const) {
      expect(step({ status })).toMatchObject({ action: "reauth" });
      expect(step({ status, provider: "openai-api" })).toMatchObject({ action: "key" });
      expect(step({ status, provider: "mock" })).toMatchObject({ action: "remove" });
    }
  });
  it("temporaneamente non verificabile: si può comunque provare a inviare", () => {
    expect(step({ status: "unavailable", active: false })).toMatchObject({ action: "use" });
  });
});
