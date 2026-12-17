import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AgentPermissionKey } from "@the-plan/contracts/agent";
import type { CypherAnnotation, CypherFigure, CypherFlow, CypherRecord, CypherText, CypherTextSummary } from "@the-plan/contracts/world-cypher";
import { createApp } from "../../src/app.js";
import { defaultPermissions } from "../../src/ai/agency/permissions.js";
import { followAnchors } from "../../src/worlds/cypher/anchors.js";
import { invokeTool } from "../../src/ai/agency/tools.js";

const database = process.env.THE_PLAN_CYPHER_TEST_DATABASE_URL ?? process.env.THE_PLAN_TEST_DATABASE_URL;

/** Synthetic PCM WAV (440 Hz, 0.5 s): no real voice in the repository. */
function syntheticWav(seconds = 0.5, rate = 8000) {
  const samples = Math.round(seconds * rate);
  const buffer = Buffer.alloc(44 + samples * 2);
  buffer.write("RIFF", 0); buffer.writeUInt32LE(36 + samples * 2, 4); buffer.write("WAVE", 8); buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34); buffer.write("data", 36); buffer.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i += 1) buffer.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return buffer;
}

describe.skipIf(!database)("THE CYPHER · persistenza, versioni, take, import e JARVIS", () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let attachments: string;
  const tag = randomUUID().slice(0, 8);
  const prefix = "/world/cypher";
  async function req<T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT", url: string, payload?: object, status = 200) {
    const response = await app.inject({ method, url: url.startsWith("/") && !url.startsWith(prefix) && !url.startsWith("/worlds") && !url.startsWith("/world/") && !url.startsWith("/ai") && !url.startsWith("/economic") ? prefix + url : url, ...(payload ? { payload } : {}) });
    expect(response.statusCode, `${method} ${url}: ${response.body}`).toBe(status);
    return response.json<T>();
  }

  beforeAll(async () => {
    if (!/^\/audit[a-z_]*$/u.test(new URL(database!).pathname)) throw new Error("Serve un database audit isolato.");
    attachments = await mkdtemp(join(tmpdir(), "cypher-takes-"));
    process.env.PLAN_ATTACHMENT_DIR = attachments;
    pool = new pg.Pool({ connectionString: database });
    app = createApp({ pool, environment: "test", ai: { environment: "test" }, checkDatabase: () => pool.query("select 1") });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await rm(attachments, { recursive: true, force: true });
  });

  it("salva un testo, crea revisioni, rifiuta i conflitti e ripristina senza perdere versioni", async () => {
    const created = await req<CypherText>("POST", "/texts", { title: `Bozza ${tag}` }, 201);
    expect(created.sections).toHaveLength(1);
    const sections = [
      { id: "a", kind: "strofa", label: "Strofa 1", lines: ["scrivo nel buio della notte", "con la penna e le mani rotte"], note: "" },
      { id: "b", kind: "ritornello", label: "Rit", lines: ["parole sintetiche di prova"], note: "" },
    ];
    const v2 = await req<CypherText>("PATCH", `/texts/${created.id}`, { expectedVersion: 1, patch: { sections, form: "rap", bpm: 92 }, snapshot: { note: "Prima stesura" } });
    expect(v2.version).toBe(2);
    const conflict = await app.inject({ method: "PATCH", url: `${prefix}/texts/${created.id}`, payload: { expectedVersion: 1, patch: { title: "Altro" } } });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current.version).toBe(2);
    // riordino delle sezioni e spostamento di una riga: un'unica versione atomica
    const reordered = [{ ...sections[1]!, lines: [...sections[1]!.lines, sections[0]!.lines[1]!] }, { ...sections[0]!, lines: [sections[0]!.lines[0]!] }];
    const v3 = await req<CypherText>("PATCH", `/texts/${created.id}`, { expectedVersion: 2, patch: { sections: reordered, overrides: { stress: { ancora: "àncora" }, families: { rotte: null } } } });
    expect(v3.sections.map((s) => s.id)).toEqual(["b", "a"]);
    expect(v3.overrides.stress).toEqual({ ancora: "àncora" });
    const revisions = await req<{ items: { id: string; version: number; reason: string; note: string }[] }>("GET", `/texts/${created.id}/revisions`);
    const named = revisions.items.find((r) => r.reason === "snapshot")!;
    expect(named.note).toBe("Prima stesura");
    expect(revisions.items.some((r) => r.reason === "checkpoint" && r.version === 1)).toBe(true);
    const restored = await req<CypherText>("POST", `/texts/${created.id}/revisions/${named.id}/restore`, { expectedVersion: 3 });
    expect(restored.version).toBe(4);
    expect(restored.sections.map((s) => s.id)).toEqual(["a", "b"]);
    const after = await req<{ items: { reason: string; version: number }[] }>("GET", `/texts/${created.id}/revisions`);
    expect(after.items.some((r) => r.reason === "restore" && r.version === 3)).toBe(true);
    const invalid = await app.inject({ method: "PATCH", url: `${prefix}/texts/${created.id}`, payload: { expectedVersion: 4, patch: { sections: "x" } } });
    expect(invalid.statusCode).toBe(400);
    const found = await req<{ items: { id: string }[] }>("GET", `/texts?q=${encodeURIComponent("sintetiche")}`);
    expect(found.items.map((i) => i.id)).toContain(created.id);

    // annotazioni: ipotesi → accettata
    const hypothesis = await req<{ id: string; version: number; status: string }>("POST", `/texts/${created.id}/annotations`, { kind: "figura", status: "hypothesis", lineId: "a:0", label: "allitterazione" }, 201);
    const accepted = await req<{ status: string }>("PATCH", `/annotations/${hypothesis.id}`, { expectedVersion: hypothesis.version, status: "accepted" });
    expect(accepted.status).toBe("accepted");

    // Idea Bank → testo, senza duplicazioni involontarie
    const idea = await req<CypherRecord>("POST", "/records/idea", { title: `Idea ${tag}`, body: "una riga presa dall'idea", details: { type: "verso" } }, 201);
    const inserted = await req<{ text: CypherText; idea: CypherRecord }>("POST", `/ideas/${idea.id}/insert`, { textId: created.id, sectionId: "b", expectedVersion: 4 });
    expect(inserted.text.sections.find((s) => s.id === "b")!.lines).toContain("una riga presa dall'idea");
    expect(inserted.idea.usedIn?.[0]?.textId).toBe(created.id);
    const again = await app.inject({ method: "POST", url: `${prefix}/ideas/${idea.id}/insert`, payload: { textId: created.id, expectedVersion: 5 } });
    expect(again.statusCode).toBe(409);
    const unknownField = await app.inject({ method: "POST", url: `${prefix}/records/idea`, payload: { title: "x", details: { script: "alert(1)" } } });
    expect(unknownField.statusCode).toBe(400);

    // Flow: due interpretazioni dello stesso testo
    const flow = await req<CypherFlow>("POST", "/flows", { textId: created.id, name: "Sedicesimi", bpm: 90, cells: [{ bar: 0, step: 0, syllable: "scri", lineId: "a:0", accent: true }] }, 201);
    const triplets = await req<CypherFlow>("POST", `/flows/${flow.id}/duplicate`, { name: "Terzine" }, 201);
    const edited = await req<CypherFlow>("PATCH", `/flows/${triplets.id}`, { expectedVersion: 1, stepsPerBeat: 3, cells: [{ bar: 0, step: 1, syllable: "vo", lineId: "a:0", pause: false }] });
    expect(edited.stepsPerBeat).toBe(3);
    const clash = await app.inject({ method: "PATCH", url: `${prefix}/flows/${flow.id}`, payload: { expectedVersion: 1, cells: [{ bar: 0, step: 0, syllable: "a" }, { bar: 0, step: 0, syllable: "b" }] } });
    expect(clash.statusCode).toBe(400);
    expect((await req<{ items: CypherFlow[] }>("GET", `/texts/${created.id}/flows`)).items).toHaveLength(2);
  });

  it("tiene i commenti personali sulla pagina e sui versi, senza spostarli di nascosto e senza toccare il testo", async () => {
    const sections = [
      { id: "a", kind: "strofa", label: "", lines: ["la notte mi conosce", "conto le finestre accese", "il fiato corto sul marciapiede"], note: "" },
      { id: "b", kind: "ritornello", label: "", lines: ["resta qui", "resta qui"], note: "" },
    ];
    const text = await req<CypherText>("POST", "/texts", { title: `Commenti ${tag}`, sections }, 201);
    const path = `/texts/${text.id}/annotations`;
    const all = async () => (await req<{ items: CypherAnnotation[] }>("GET", path)).items;
    const of = async (id: string) => (await all()).find((entry) => entry.id === id);
    const status = async (method: "POST" | "PATCH", url: string, payload: object) => (await app.inject({ method, url: prefix + url, payload })).statusCode;
    let version = 1;
    const save = async (lines: Record<string, string[]>) => {
      const saved = await req<CypherText>("PATCH", `/texts/${text.id}`, { expectedVersion: version, patch: { sections: sections.map((section) => ({ ...section, lines: lines[section.id] ?? section.lines })) } });
      version = saved.version;
    };

    const page = await req<CypherAnnotation>("POST", path, { kind: "nota", body: "Manca un finale" }, 201);
    expect(page).toMatchObject({ anchor: "page", lineId: null, quote: "", origin: "user" });
    const verse = await req<CypherAnnotation>("POST", path, { kind: "nota", lineId: "a:1", quote: "conto le finestre accese", body: "Accorcia" }, 201);
    const refrain = await req<CypherAnnotation>("POST", path, { kind: "nota", lineId: "b:0", quote: "resta qui", body: "Più piano" }, 201);
    expect(verse).toMatchObject({ anchor: "line", lineId: "a:1", currentLine: "conto le finestre accese" });
    expect(await status("POST", path, { kind: "nota", lineId: "a:0", quote: "un altro verso", body: "x" })).toBe(409);
    expect(await status("POST", path, { kind: "nota", lineId: "a:9", quote: "assente", body: "x" })).toBe(409);
    expect(await status("POST", path, { kind: "nota", body: "  " })).toBe(400);
    expect(await status("POST", path, { kind: "figura", label: "metafora" })).toBe(400); // solo i commenti possono stare sulla pagina
    expect((await req<CypherText>("GET", `/texts/${text.id}`)).version).toBe(1);

    // inserito un verso sopra, poi riscritto il verso: il commento lo segue e tiene la citazione di partenza
    await save({ a: ["apro gli occhi", ...sections[0]!.lines] });
    expect(await of(verse.id)).toMatchObject({ lineId: "a:2", version: 1 });
    await save({ a: ["apro gli occhi", "la notte mi conosce", "conto le finestre accese sul viale", "il fiato corto sul marciapiede"] });
    expect(await of(verse.id)).toMatchObject({ anchor: "line", lineId: "a:2", quote: "conto le finestre accese", currentLine: "conto le finestre accese sul viale" });
    // spostato in un'altra sezione
    await save({ a: ["la notte mi conosce"], b: ["resta qui", "resta qui", "conto le finestre accese sul viale"] });
    expect(await of(verse.id)).toMatchObject({ lineId: "b:2" });
    // tolto: il commento resta, staccato; se il verso ricompare lo ritrova
    await save({ a: ["la notte mi conosce"], b: ["resta qui", "resta qui", "tutt'altra frase"] });
    expect(await of(verse.id)).toMatchObject({ anchor: "lost", lineId: null, currentLine: null, quote: "conto le finestre accese", body: "Accorcia" });
    await save({ a: ["conto le finestre accese sul viale"], b: ["resta qui", "resta qui"] });
    expect(await of(verse.id)).toMatchObject({ anchor: "line", lineId: "a:0" });
    // fra due versi identici non si può sapere quale sia rimasto
    expect(await of(refrain.id)).toMatchObject({ anchor: "line", lineId: "b:0" });
    await save({ a: ["conto le finestre accese sul viale"], b: ["resta qui"] });
    expect(await of(refrain.id)).toMatchObject({ anchor: "lost", quote: "resta qui" });

    // modifica, conflitto, rimozione reversibile
    const edited = await req<CypherAnnotation>("PATCH", `/annotations/${page.id}`, { expectedVersion: 1, body: "Il finale c'è" });
    expect(edited).toMatchObject({ version: 2, body: "Il finale c'è", anchor: "page" });
    expect(await status("PATCH", `/annotations/${page.id}`, { expectedVersion: 1, body: "vecchio" })).toBe(409);
    expect(await status("PATCH", `/annotations/${page.id}`, { expectedVersion: 2, body: " " })).toBe(400);
    const removed = await req<CypherAnnotation>("PATCH", `/annotations/${page.id}`, { expectedVersion: 2, archived: true });
    expect(await of(page.id)).toBeUndefined();
    expect(await status("PATCH", `/annotations/${page.id}`, { expectedVersion: removed.version, body: "x" })).toBe(404);
    await req("PATCH", `/annotations/${page.id}`, { expectedVersion: removed.version, archived: false });
    expect(await of(page.id)).toMatchObject({ body: "Il finale c'è" });

    // una nota scritta prima della migrazione, il cui verso era già cambiato, non finge di sapere dove stare
    const old = (await pool.query("insert into the_plan.cypher_annotations (text_id,line_id,quote,kind,body) values ($1,'a:0','un verso di allora','nota','vecchia') returning id", [text.id])).rows[0].id as string;
    expect(await of(old)).toMatchObject({ anchor: "lost", quote: "un verso di allora", body: "vecchia" });

    // archivio: i commenti restano con la pagina, che esce dalle attive e torna intera
    const archived = await req<CypherText>("POST", `/texts/${text.id}/archive`, { expectedVersion: version, archived: true });
    expect((await req<{ items: CypherTextSummary[] }>("GET", "/texts?limit=100")).items.some((item) => item.id === text.id)).toBe(false);
    expect((await req<{ items: CypherTextSummary[] }>("GET", "/texts?limit=100&archived=true")).items.some((item) => item.id === text.id)).toBe(true);
    expect(await status("POST", path, { kind: "nota", body: "x" })).toBe(400);
    const back = await req<CypherText>("POST", `/texts/${text.id}/archive`, { expectedVersion: archived.version, archived: false });
    expect(back.sections.map((section) => section.lines)).toEqual([["conto le finestre accese sul viale"], ["resta qui"]]);
    expect(await all()).toHaveLength(4);
  });

  it("elimina un testo per sempre e lascia le barre che vi erano state inserite", async () => {
    const text = await req<CypherText>("POST", "/texts", { title: `Da eliminare ${tag}`, sections: [{ id: "a", kind: "strofa", label: "", lines: ["un verso"], note: "" }] }, 201);
    const bar = await req<CypherRecord>("POST", "/records/idea", { title: `Barra ${tag}`, body: "barra che resta" }, 201);
    await req("POST", `/texts/${text.id}/annotations`, { kind: "nota", body: "x" }, 201);
    const { text: used } = await req<{ text: CypherText }>("POST", `/ideas/${bar.id}/insert`, { textId: text.id, sectionId: "a", expectedVersion: 1 });
    const stays = await req<CypherText>("POST", "/texts", { title: `Resta ${tag}` }, 201);
    const remove = async (id: string, version: number) => (await app.inject({ method: "DELETE", url: `${prefix}/texts/${id}`, payload: { expectedVersion: version } })).statusCode;
    expect(await remove(text.id, used.version + 5)).toBe(409);
    expect(await remove(text.id, used.version)).toBe(200);
    expect(await remove(text.id, used.version)).toBe(404);
    expect((await pool.query("select (select count(*) from the_plan.cypher_annotations where text_id=$1)+(select count(*) from the_plan.cypher_text_revisions where text_id=$1)+(select count(*) from the_plan.cypher_links where text_id=$1) as n", [text.id])).rows[0].n).toBe("0");
    expect(await req<CypherRecord>("GET", `/record/${bar.id}`)).toMatchObject({ body: "barra che resta", usedIn: [] });
    expect((await req<CypherText>("GET", `/texts/${stays.id}`)).id).toBe(stays.id);
  });

  it("segue i versi solo quando la destinazione è certa", () => {
    const follow = (before: string[], after: string[], at: number) => followAnchors([{ id: "a", lines: before }], [{ id: "a", lines: after }], [{ lineId: `a:${at}`, lastLine: before[at]! }])[0]!.lineId;
    expect(follow(["uno", "due"], ["due", "uno"], 0)).toBe("a:1"); // scambiati
    expect(follow(["uno", "due"], ["due", "uno"], 1)).toBe("a:0");
    expect(follow(["torna", "torna", "fine"], ["torna", "torna", "fine nuova"], 1)).toBe("a:1");
    expect(follow(["torna", "torna"], ["torna", "torna", "torna"], 0)).toBeNull();
    expect(follow(["scrivo sul muro"], ["scrivo sul muro di casa", "scrivo sul muro di notte"], 0)).toBeNull(); // due eredi possibili
    expect(follow(["scrivo sul muro"], ["bevo un caffè"], 0)).toBeNull();
    expect(follow(["scrivo sul muro"], [""], 0)).toBeNull();
  });

  it("tiene l'atlante delle figure: stato, appunti, esempi e figure personali nelle schede esistenti", async () => {
    const atlas = async () => (await req<{ items: CypherFigure[] }>("GET", "/rhetoric")).items;
    const find = async (key: string) => (await atlas()).find((figure) => figure.key === key);
    const before = await atlas();
    const catalog = before.filter((figure) => figure.source === "catalogo");
    expect(catalog.length).toBeGreaterThan(40);
    expect(catalog.every((figure) => figure.rapExample && figure.poetryExample && !("exercises" in figure))).toBe(true);

    // stato e appunti convivono in una sola scheda, anche con due scritture insieme
    await Promise.all([req("PUT", "/rhetoric/metafora/personal", { state: "arsenale" }), req("PUT", "/rhetoric/metafora/personal", { body: `Appunti ${tag}` })]);
    const metaphor = (await find("metafora"))!;
    expect(metaphor).toMatchObject({ state: "arsenale", note: { body: `Appunti ${tag}` } });
    expect((await pool.query("select count(*)::int as n from the_plan.cypher_records where kind='technique-note' and technique='metafora' and details->>'type' is null and archived_at is null")).rows[0].n).toBe(1);
    const refused = async (method: "PUT" | "POST", url: string, payload: object) => (await app.inject({ method, url: prefix + url, payload })).statusCode;
    expect(await refused("PUT", "/rhetoric/metafora/personal", { body: "vecchia", expectedVersion: 99 })).toBe(409);
    expect(await refused("PUT", "/rhetoric/metafora/personal", { state: "maestro" })).toBe(400);
    expect(await refused("PUT", "/rhetoric/metafora/personal", {})).toBe(400);
    expect(await refused("PUT", "/rhetoric/figura-inesistente/personal", { state: "arsenale" })).toBe(404);
    expect(await refused("POST", "/rhetoric/metafora/examples", { body: "  " })).toBe(400);

    const example = await req<CypherRecord>("POST", "/rhetoric/metafora/examples", { body: `la notte è un creditore ${tag}\nbussa piano`, author: "Autore sintetico", context: "Prova" }, 201);
    await req("PATCH", `/record/${example.id}`, { expectedVersion: 1, details: { author: null } });
    expect((await find("metafora"))!.mine.find((entry) => entry.id === example.id)).toMatchObject({ author: "", context: "Prova", version: 2 });
    await req("PATCH", `/record/${example.id}`, { expectedVersion: 2, archived: true });
    expect((await find("metafora"))!.mine.some((entry) => entry.id === example.id)).toBe(false);

    const mine = await req<CypherRecord>("POST", "/records/technique-note", { title: `Rovescio ${tag}`, body: "Chiudere sul contrario.", details: { type: "figura", category: "rap", differences: "Non è una metafora." } }, 201);
    const key = `mia-${mine.id}`;
    await req("PUT", `/rhetoric/${key}/personal`, { state: "approfondire" });
    await req("POST", `/rhetoric/${key}/examples`, { body: "barra mia" }, 201);
    expect(await find(key)).toMatchObject({ source: "personale", name: `Rovescio ${tag}`, category: "rap", state: "approfondire", record: { id: mine.id, version: 1 }, mine: [{ body: "barra mia" }] });
    await req("PATCH", `/record/${mine.id}`, { expectedVersion: 1, archived: true });
    expect(await find(key)).toBeUndefined();
    expect(await refused("PUT", `/rhetoric/${key}/personal`, { state: "arsenale" })).toBe(404);
    expect(await refused("POST", "/records/technique-note", { title: "x", details: { type: "figura", category: "altro" } })).toBe(400);
  });

  it("mostra incipit e righe scritte, cerca nei versi e inserisce una quartina nella sezione scelta", async () => {
    const sections = [
      { id: "a", kind: "strofa", label: "", lines: ["", `prima riga ${tag}`, "seconda riga", "terza"], note: "" },
      { id: "b", kind: "ritornello", label: "", lines: ["gancio", ""], note: "" },
    ];
    const text = await req<CypherText>("POST", "/texts", { title: `Incipit ${tag}`, sections }, 201);
    const search = async (q: string) => (await req<{ items: CypherTextSummary[] }>("GET", `/texts?q=${encodeURIComponent(q)}`)).items.filter((item) => item.id === text.id);
    expect((await search(`terz ${tag}`))[0]).toMatchObject({ lines: 4, excerpt: `prima riga ${tag}\nseconda riga` });
    expect(await search(`${tag} ritornello`)).toHaveLength(0); // le chiavi del documento non sono testo
    const bar = await req<CypherRecord>("POST", "/records/idea", { title: "uno", body: "uno\ndue\ntre\nquattro", details: { type: "quartina" } }, 201);
    const inserted = await req<{ text: CypherText; idea: CypherRecord }>("POST", `/ideas/${bar.id}/insert`, { textId: text.id, sectionId: "b", expectedVersion: 1 });
    expect(inserted.text.sections[1]!.lines).toEqual(["gancio", "uno", "due", "tre", "quattro"]);
    expect(inserted.idea.usedIn).toEqual([expect.objectContaining({ textId: text.id })]);
  });

  it("gestisce take sintetiche con consenso lato client, verifica il formato ed elimina in due passi", async () => {
    const text = await req<CypherText>("POST", "/texts", { title: `Testo take ${tag}` }, 201);
    const meta = encodeURIComponent(JSON.stringify({ title: `Take ${tag}`, textId: text.id, durationMs: 500, peak: 0.24, rmsDb: -20.1, silenceThresholdDb: -50, silence: [] }));
    const upload = await app.inject({ method: "POST", url: `${prefix}/takes`, payload: syntheticWav(), headers: { "content-type": "application/octet-stream", "x-cypher-take": meta } });
    expect(upload.statusCode, upload.body).toBe(201);
    const take = upload.json<{ id: string; mime: string; version: number; textVersion: number }>();
    expect(take.mime).toBe("audio/wav");
    expect(take.textVersion).toBe(1);
    const fake = await app.inject({ method: "POST", url: `${prefix}/takes`, payload: Buffer.from("<script>non audio</script>"), headers: { "content-type": "application/octet-stream", "x-cypher-take": meta } });
    expect(fake.statusCode).toBe(415);
    const audio = await app.inject(`${prefix}/takes/${take.id}/audio`);
    expect(audio.statusCode).toBe(200);
    expect(audio.headers["content-type"]).toContain("audio/wav");
    expect((await readdir(join(attachments, "cypher"))).length).toBe(1);
    const notArchived = await app.inject({ method: "POST", url: `${prefix}/takes/${take.id}/delete`, payload: { confirmTitle: `Take ${tag}` } });
    expect(notArchived.statusCode).toBe(400);
    const archived = await req<{ version: number }>("PATCH", `/takes/${take.id}`, { expectedVersion: take.version, archived: true, favorite: true });
    await req("POST", `/takes/${take.id}/delete`, { confirmTitle: `Take ${tag}`, expectedVersion: archived.version });
    expect(await readdir(join(attachments, "cypher"))).toHaveLength(0);
  });

  it("sessioni, pianificazione canonica, lessico → flashcard di THE ACADEMY, progetto canonico", async () => {
    const session = await req<{ id: string; version: number; seed: number }>("POST", "/sessions", { kind: "freestyle", mode: "random-words", config: { intervalSeconds: 8, durationSeconds: 60, fields: ["notte"] }, seed: 42 }, 201);
    expect(session.seed).toBe(42);
    const ended = await req<{ status: string; endedAt: string }>("PATCH", `/sessions/${session.id}`, { expectedVersion: 1, status: "completed", words: [{ word: "luna", at: 0 }], reflection: "Note sintetiche." });
    expect(ended.status).toBe("completed");
    expect(ended.endedAt).toBeTruthy();
    // The database clock can be ahead of Node's: closing still works and the end never precedes the start.
    const ahead = await req<{ id: string }>("POST", "/sessions", { kind: "freestyle" }, 201);
    await pool.query("update the_plan.cypher_sessions set started_at=now() + interval '1 minute' where id=$1", [ahead.id]);
    const open = await req<{ version: number; endedAt: string | null }>("PATCH", `/sessions/${ahead.id}`, { expectedVersion: 1, notes: "Ancora aperta." });
    expect(open.endedAt).toBeNull();
    const closed = await req<{ startedAt: string; endedAt: string }>("PATCH", `/sessions/${ahead.id}`, { expectedVersion: open.version, status: "completed" });
    expect(closed.endedAt).toBe(closed.startedAt);
    const badConfig = await app.inject({ method: "POST", url: `${prefix}/sessions`, payload: { kind: "freestyle", config: { score: 10 } } });
    expect(badConfig.statusCode).toBe(400);
    const planned = await req<{ id: string }>("POST", "/plan", { title: `Sessione ${tag}`, startsAt: "2041-03-04T18:00:00+01:00", minutes: 45 }, 201);
    const event = (await pool.query("select area_id, status from the_plan.calendar_events where id=$1", [planned.id])).rows[0];
    expect(event).toEqual({ area_id: "rap", status: "PLANNED" });

    const subject = await app.inject({ method: "POST", url: "/world/academy/subjects", payload: { title: `Lingua italiana ${tag}` } });
    expect(subject.statusCode, subject.body).toBe(201);
    const lexeme = await req<CypherRecord>("POST", "/records/lexeme", { title: `obliquo${tag}`, details: { meaning: "Definizione sintetica di prova.", definitionKind: "personale", synonyms: ["storto"] } }, 201);
    const card = await req<{ flashcardId: string; created: boolean }>("POST", `/lexicon/${lexeme.id}/flashcard`, { subjectId: subject.json().id }, 201);
    expect(card.created).toBe(true);
    expect((await pool.query("select front from the_plan.academy_flashcards where id=$1", [card.flashcardId])).rows[0].front).toBe(`obliquo${tag}`);
    const repeat = await req<{ created: boolean }>("POST", `/lexicon/${lexeme.id}/flashcard`, { subjectId: subject.json().id }, 201);
    expect(repeat.created).toBe(false);

    const project = await req<{ id: string }>("POST", "/worlds/rap/projects", { title: `EP sintetico ${tag}` }, 201);
    const profile = await req<CypherRecord>("POST", "/records/project-profile", { title: `EP sintetico ${tag}`, projectId: project.id, details: { type: "EP" } }, 201);
    const duplicate = await app.inject({ method: "POST", url: `${prefix}/records/project-profile`, payload: { title: "doppio", projectId: project.id } });
    expect(duplicate.statusCode).toBe(409);
    const otherArea = await req<{ id: string }>("POST", "/worlds/lavoro/projects", { title: `Progetto lavoro ${tag}` }, 201);
    expect((await app.inject({ method: "POST", url: `${prefix}/texts`, payload: { title: "x", projectId: otherArea.id } })).statusCode).toBe(400);
    await req("POST", "/texts", { title: `Traccia ${tag}`, projectId: project.id }, 201);
    const overview = await req<{ profile: { id: string }; texts: unknown[] }>("GET", `/projects/${project.id}/overview`);
    expect(overview.profile.id).toBe(profile.id);
    expect(overview.texts).toHaveLength(1);
  });

  it("importa in anteprima e applica una sola volta", async () => {
    const content = `# Importato ${tag}\n## Strofa\nprima riga sintetica\nseconda riga sintetica\n---\n# Secondo ${tag}\nuna riga`;
    const preview = await req<{ items: { duplicate: boolean; lines: number }[] }>("POST", "/import/preview", { format: "markdown", content });
    expect(preview.items).toHaveLength(2);
    expect(preview.items.every((i) => !i.duplicate)).toBe(true);
    const first = await req<{ created: unknown[] }>("POST", "/import/apply", { format: "markdown", content }, 201);
    expect(first.created).toHaveLength(2);
    const second = await req<{ created: unknown[]; skipped: number }>("POST", "/import/apply", { format: "markdown", content }, 201);
    expect(second.created).toHaveLength(0);
    expect(second.skipped).toBe(2);
    expect((await req<{ items: { duplicate: boolean }[] }>("POST", "/import/preview", { format: "markdown", content })).items.every((i) => i.duplicate)).toBe(true);
    const csv = await req<{ items: { kind: string }[] }>("POST", "/import/preview", { format: "csv", content: `tipo,titolo,significato\nlessico,parola${tag},definizione\nidea,idea${tag},` });
    expect(csv.items.map((i) => i.kind)).toEqual(["lexeme", "idea"]);
  });

  it("JARVIS legge solo con permesso, propone e applica dopo conferma, rispetta la revoca", async () => {
    const text = await req<CypherText>("POST", "/texts", { title: `Mentor ${tag}`, sections: [{ id: "a", kind: "strofa", label: "", lines: ["batte la base brucia il basso"], note: "" }] }, 201);
    const connection = await req<{ id: string }>("POST", "/ai/connections", { provider: "mock", label: `Audit Cypher ${tag}` }, 201);
    const context = { pool, environment: "test" as const, conversationId: null, runId: null, connectionId: connection.id, signal: new AbortController().signal };
    expect(await invokeTool({ ...context, permissions: new Set<AgentPermissionKey>() }, "cypher.texts", { id: text.id })).toMatchObject({ status: "denied" });
    const all = new Set(Object.keys(defaultPermissions("test")) as AgentPermissionKey[]);
    const read = await invokeTool({ ...context, permissions: all }, "cypher.texts", { id: text.id });
    expect(read.status, read.message ?? "").toBe("completed");
    expect(read.categories).toContain("cypher");
    expect((await invokeTool({ ...context, permissions: all }, "cypher.techniques", { slug: "anafora" })).status).toBe("completed");
    const prepared = await invokeTool({ ...context, permissions: all }, "proposals.cypher", {
      title: "Ipotesi di allitterazione", rationale: "Collaudo sintetico",
      operations: [{ op: "annotate", title: "allitterazione", figure: "allitterazione", textId: text.id, expectedVersion: 1, lineId: "a:0", body: "Suono /b/ ripetuto." },
        { op: "createIdea", title: `Proposta JARVIS ${tag}`, body: "Verso proposto dall'assistente." }],
    });
    expect(prepared.status, prepared.message ?? "").toBe("completed");
    const proposal = prepared.output!.proposal!;
    expect((await pool.query("select 1 from the_plan.cypher_annotations where text_id=$1", [text.id])).rowCount).toBe(0);
    const permission = (granted: boolean) => req("PUT", "/ai/agent/permissions", { permission: "read.cypher", granted, connectionId: connection.id });
    const confirm = () => app.inject({ method: "POST", url: `/ai/proposals/${proposal.id}/confirm`, payload: { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID() } });
    await permission(false);
    expect((await confirm()).statusCode).toBe(403);
    await permission(true);
    const confirmed = await confirm();
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    const annotation = (await pool.query("select status, origin from the_plan.cypher_annotations where text_id=$1", [text.id])).rows[0];
    expect(annotation).toEqual({ status: "hypothesis", origin: "agent" });
    const idea = (await pool.query("select origin, tags from the_plan.cypher_records where title=$1", [`Proposta JARVIS ${tag}`])).rows[0];
    expect(idea).toEqual({ origin: "agent", tags: ["proposta-jarvis"] });
    // il testo non è stato riscritto
    expect((await req<CypherText>("GET", `/texts/${text.id}`)).version).toBe(1);
  });
});
