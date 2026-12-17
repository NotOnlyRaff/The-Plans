// Sprint 07.12 · THE CYPHER: Studio, Taccuino, Retorica, Missioni and Mission Control, on desktop and on a phone.
// Writes only synthetic data, through the interface. Needs API and web on an isolated database `audit*`:
//   THE_PLAN_TEST_URL=http://127.0.0.1:<port>/ node apps/web/test/browser/cypher-world.mjs
// Screenshots go to .local/sprint-07-cypher under the working directory (never in the repository).
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const api = new URL("/api", testUrl).href;
const environment = await (await globalThis.fetch(`${api}/environment`, { signal: globalThis.AbortSignal.timeout(8_000) })).json();
assert.equal(environment.mode, "test");
assert.match(environment.database, /^audit/u, "Serve un database isolato audit*.");
assert.equal(environment.ai.realProviders, false);

const tag = randomUUID().slice(0, 6);
const q = JSON.stringify;
const desktop = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const mobile = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const get = async (path) => (await globalThis.fetch(api + path)).json();
const post = async (path, body) => {
  const response = await globalThis.fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.ok(response.ok, `${path}: ${response.status} ${await response.clone().text()}`);
  return response.json();
};
const checks = [];
const done = (name) => { checks.push(name); console.log("✓", name); };

await withChrome("sprint-07-cypher", async ({ cdp, page, waitFor, capture, press }) => {
  // every error of every page, resources included, ends up in sessionStorage and survives navigation
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    const note = (text) => { const list = JSON.parse(sessionStorage.getItem("qa") || "[]"); list.push(location.hash + " :: " + text); sessionStorage.setItem("qa", JSON.stringify(list)); };
    addEventListener("error", (event) => note(event.target !== window && event.target?.tagName ? "RISORSA " + (event.target.src || event.target.href) : "ERRORE " + event.message), true);
    addEventListener("unhandledrejection", (event) => note("PROMISE " + event.reason));
    const log = console.error; console.error = (...args) => { note("CONSOLE " + args.join(" ").slice(0, 400)); log(...args); };
    const real = window.fetch; window.fetch = async (...args) => { const r = await real(...args); if (r.status >= 400) note("HTTP " + r.status + " " + (args[1]?.method || "GET") + " " + args[0]); return r; };
  })()` });
  let view = desktop;
  const use = async (next) => {
    view = next;
    await cdp("Emulation.setDeviceMetricsOverride", next);
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: next.mobile });
  };
  const one = (selector) => `document.querySelector(${q(selector)})`;
  const has = (selector, what = selector) => waitFor(`!!${one(selector)}`, "Assente: " + what);
  const gone = (selector) => waitFor(`!${one(selector)}`, "Ancora presente: " + selector);
  const says = (value, scope = "body") => waitFor(`${one(scope)}?.innerText.includes(${q(value)})`, `Testo assente in ${scope}: ${value}`);
  const at = (hash) => waitFor(`location.hash === ${q(hash)}`, "Percorso atteso: " + hash);
  const named = (label, scope = "body") => `[...${one(scope)}.querySelectorAll("button, a, summary")].find((el) => (el.getAttribute("aria-label") || el.textContent).trim() === ${q(label)})`;
  const click = async (label, scope = "body") => { await waitFor(`!!${scope === "body" ? "" : one(scope) + " && "}${named(label, scope)} && !${named(label, scope)}.disabled`, `Comando assente: ${label} in ${scope}`); await page(`${named(label, scope)}.click()`); };
  const pick = async (selector) => { await has(selector); await page(`${one(selector)}.click()`); };
  const fill = async (selector, value) => {
    await has(selector);
    await page(`(() => { const el = ${one(selector)}; el.focus(); el.select?.(); })()`);
    await cdp("Input.insertText", { text: value });
  };
  const choose = (selector, value) => page(`(() => { const el = ${one(selector)}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, ${q(value)}); el.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  const go = async (path = "") => {
    await cdp("Page.navigate", { url: new URL("#/mondo/cypher" + (path ? "/" + path : ""), testUrl).href });
    await has('[data-world="cypher"]');
  };
  const reload = async () => { await cdp("Page.reload"); await delay(400); };
  const shot = async (name) => {
    await delay(450);
    const width = await page("document.documentElement.scrollWidth");
    assert.ok(width <= view.width, `${name}: scorrimento orizzontale (${width} > ${view.width})`);
    await capture(`${view.mobile ? "m" : "d"}-${name}`, view.width, view.height);
  };
  const errors = () => page(`JSON.parse(sessionStorage.getItem("qa") || "[]")`);

  // ── Studio e navigazione ──
  await use(desktop);
  await cdp("Page.navigate", { url: testUrl });
  await go();
  await has(".cy-portal");
  assert.deepEqual(await page(`[...document.querySelectorAll(".world-shell__bar ul a")].map((a) => a.textContent.trim())`), ["Studio", "Taccuino", "Retorica", "Missioni"]);
  assert.equal(await page(`document.querySelectorAll('.world-shell__bar a[href$="/missioni"]').length`), 1);
  assert.equal(await page(`document.querySelector(".cy-portal__book").getAttribute("href")`), "#/mondo/cypher/pen");
  assert.equal(await page(`!!document.querySelector('.cy-portal :is(form, input), .cy-portal a[href*="mic"], .cy-portal a[href*="studio"]')`), false);
  await shot("01-studio-vuoto");
  for (const [label, hash] of [["Taccuino", "#/mondo/cypher/pen"], ["Retorica", "#/mondo/cypher/rhetoric"], ["Missioni", "#/mondo/cypher/missioni"], ["Studio", "#/mondo/cypher"]]) {
    await click(label, ".world-shell__bar");
    await at(hash);
    await waitFor(`document.querySelectorAll('.world-shell__bar ul [aria-current="page"]').length === 1 && document.querySelector('.world-shell__bar ul [aria-current="page"]').textContent.trim() === ${q(label)}`, "Voce corrente: " + label);
  }
  for (const [old, now] of [["mic", "pen"], ["flow", "pen"], ["freestyle", "pen"], ["lexicon/rime", "rhetoric"], ["rhetoric/percorso", "rhetoric"], ["artist", "pen"], ["artist/projects", "pen/progetti"], ["journal", "pen/barre?tipo=diario"], ["pen?mode=ideas", "pen/barre"], ["archives", ""], ["studio", ""]]) {
    await go(old);
    await at("#/mondo/cypher" + (now ? "/" + now : ""));
  }
  done("Studio, quattro destinazioni, indirizzi dismessi");

  // ── Retorica ──
  await go("rhetoric");
  await has(".cy-index li");
  const total = await page(`document.querySelectorAll(".cy-index li").length`);
  assert.ok(total >= 47);
  assert.equal(await page(`/esercizi|autovalut|tappa|percorso/iu.test(document.querySelector("main").innerText)`), false);
  await shot("02-retorica");
  await click("Suono", ".cy-atlas__categories");
  await waitFor(`document.querySelectorAll(".cy-index li").length < ${total} && [...document.querySelectorAll(".cy-index__meta")].every((el) => el.textContent.startsWith("Suono"))`, "Filtro Suono");
  await click("Tutte", ".cy-atlas__categories");
  await fill('.cy-atlas input[type="search"]', "metafora");
  await waitFor(`document.querySelector(".cy-index__name")?.textContent.startsWith("Metafora")`, "Ricerca: il nome viene prima");
  await pick(".cy-index li a");
  await at("#/mondo/cypher/rhetoric/metafora");
  await says("Metafora", ".cy-figure");
  await click("★ Nel mio arsenale", ".cy-figure__state");
  await has('.cy-figure__state [aria-pressed="true"]:last-child', "Stato salvato");
  const bar = `La città è un motore acceso ${tag}`;
  await click("+ Aggiungi esempio", ".cy-mine");
  await fill(".cy-mine__form textarea", bar);
  await fill('.cy-mine__form input[placeholder^="Autore"]', "Voce sintetica");
  await click("Salva esempio", ".cy-mine");
  await says(bar, ".cy-mine");
  await fill(".cy-figure__own textarea", `Appunto ${tag}`);
  await page("document.activeElement.blur()");
  await says("Appunti salvati.", ".cy-figure__own");
  await shot("03-retorica-metafora");
  await page(`document.querySelector(".cy-mine").scrollIntoView({ block: "center" })`);
  await shot("04-retorica-esempi");
  assert.ok(await page(`document.querySelectorAll('.cy-figure__notes a[href*="/rhetoric/"]').length`) > 0, "Differenze senza collegamenti");
  await reload();
  await says(bar, ".cy-mine");
  await waitFor(`document.querySelector(".cy-figure__own textarea").value === ${q(`Appunto ${tag}`)} && document.querySelector('.cy-figure__state [aria-pressed="true"]').textContent.includes("arsenale")`, "Stato e appunti dopo il ricaricamento");
  const spark = `Spunto dalla metafora ${tag}`;
  await click("Invia spunto a Barre Sparse", ".cy-figure__work");
  await fill(".cy-figure__work textarea", spark);
  await click("Salva spunto", ".cy-figure__work");
  await says("Salvata in Barre Sparse.", ".cy-figure__work");
  await click("+ Crea Missione su questa tecnica", ".cy-figure__work");
  await waitFor(`document.querySelector(".cy-mission input").value === "Scrivere una strofa allenando: Metafora"`, "Missione precompilata");
  await press("Enter", 13);
  await says("Missione creata", ".cy-figure__work");
  done("Retorica: filtri, arsenale, esempio, appunti, spunto, Missione");

  await go("rhetoric");
  await click("+ Nuova figura / tecnica");
  await has(".cy-drawer[open]");
  await fill(".cy-drawer input", `Rovescio ${tag}`);
  await choose(".cy-drawer select", "rap");
  await fill(".cy-drawer textarea", "Chiudere la quartina sul contrario di ciò che prometteva. Somiglia all'antitesi.");
  await page(`(() => { document.querySelectorAll(".cy-drawer textarea")[1].focus(); })()`);
  await cdp("Input.insertText", { text: "Dicevi sempre, dicevi resto,\npoi la porta ha parlato per te" });
  await shot("05-nuova-figura");
  await click("Aggiungi all'atlante", ".cy-drawer");
  await gone(".cy-drawer[open]");
  await says(`Rovescio ${tag}`, ".cy-figure h1");
  await says("figura tua", ".cy-figure");
  await reload();
  await says(`Rovescio ${tag}`, ".cy-figure h1");
  await shot("06-figura-personale");
  await go("rhetoric");
  await click("★ Nel mio arsenale", ".cy-atlas__tools");
  await waitFor(`document.querySelectorAll(".cy-index li").length >= 1 && [...document.querySelectorAll(".cy-index li")].every((el) => el.textContent.includes("★"))`, "Filtro arsenale");
  done("Retorica: figura personale e filtro arsenale");

  // ── Taccuino ──
  await go("pen/progetti");
  await fill(".cy-create input", `Fuori orario ${tag}`);
  await choose(".cy-create select", "EP");
  await click("Crea progetto", ".cy-create");
  await has(".cy-dossier");
  await says(`Fuori orario ${tag}`, ".cy-dossier h1");
  await waitFor(`document.querySelector(".cy-dossier select").value === "EP"`, "Formato EP");
  await fill(".cy-dossier__idea textarea", "Sei notti, sei fermate, una sola voce.");
  await page("document.activeElement.blur()");
  await delay(500);
  await reload();
  await waitFor(`document.querySelector(".cy-dossier__idea textarea")?.value.startsWith("Sei notti")`, "Concept persistente");
  await click("+ Nuovo testo in questo progetto", ".cy-dossier");
  await has(".cy-sheet__lines");
  const verses = `Scrivo col fiato corto sopra il marciapiede\nla notte mi conosce ma nessuno ci crede\nconto le finestre come fossero monete ${tag}`;
  await fill(".cy-sheet__lines", verses);
  await fill(".cy-editor__title", `Ultima corsa ${tag}`);
  await waitFor(`document.querySelector(".cy-editor__status").textContent === "Salvato"`, "Salvataggio automatico");
  await click("+ Sezione", ".cy-sheet");
  await waitFor(`document.querySelectorAll(".cy-sheet__section").length === 2`, "Seconda sezione");
  await choose(".cy-sheet__section:nth-of-type(2) select", "ritornello");
  await page(`document.querySelectorAll(".cy-sheet__lines")[1].focus()`);
  await says("«Ritornello»", ".cy-tray");
  await fill(".cy-tray .cy-quickbar textarea", `Il silenzio paga l'affitto ${tag}`);
  await click("Salva barra", ".cy-tray");
  await says(`Il silenzio paga l'affitto ${tag}`, ".cy-tray__bars");
  await page(`[...document.querySelectorAll(".cy-tray__bars li")].find((li) => li.textContent.includes("paga l'affitto ${tag}")).querySelector("button").click()`);
  await waitFor(`document.querySelectorAll(".cy-sheet__lines")[1].value.includes("paga l'affitto ${tag}")`, "Barra inserita nella sezione corrente");
  await says("già in questo testo", ".cy-tray");
  await shot("07-editor-barre");
  await click("Retorica", ".cy-tray__tabs");
  await fill('.cy-tray input[type="search"]', "anafora");
  await waitFor(`document.querySelector(".cy-mini__list strong")?.textContent.startsWith("Anafora")`, "Ricerca nel cassetto");
  await pick(".cy-mini__list button");
  await says("Anafora", ".cy-mini");
  await shot("08-editor-retorica");
  await click("Dettagli & Struttura", ".cy-tray__tabs");
  await click("Sposta su Ritornello", ".cy-structure");
  await waitFor(`document.querySelector(".cy-sheet__lines").value.includes("paga l'affitto")`, "Sezione spostata");
  await click("+ Crea Missione per questo testo", ".cy-tray");
  await waitFor(`document.querySelector(".cy-tray .cy-mission input").value === ${q(`Finire il testo: Ultima corsa ${tag}`)}`, "Missione dal testo");
  await shot("09-editor-dettagli");
  await click("Annulla", ".cy-tray .cy-mission");
  await pick(".cy-editor__tools button");
  await has('.cy-editor[data-page="notte"]');
  await shot("10-editor-notte");
  await pick(".cy-editor__tools button");
  await click("Revisioni", ".cy-editor");
  await fill(".cy-drawer input", "prima stesura");
  await click("Salva versione", ".cy-drawer");
  await says("prima stesura", ".cy-drawer .cy-rows");
  await click("Confronta", ".cy-drawer");
  await has(".cy-diff");
  await shot("11-revisioni");
  await click("Chiudi", ".cy-drawer");
  for (const [mode, selector] of [["Analisi", ".cy-an-line"], ["Performance", ".cy-performance__text"], ["Concentrazione", ".cy-sheet.is-minimal"]]) {
    await click(mode, ".cy-editor__modes");
    await has(selector);
    if (mode === "Analisi") await pick(".cy-word");
    await shot("12-" + mode.toLowerCase());
  }
  // quello che è ancora in sospeso non si perde uscendo
  await fill(".cy-sheet__lines", `Versi lasciati a metà ${tag}`);
  await click("← Taccuino", ".cy-editor");
  await at("#/mondo/cypher/pen");
  await says(`Versi lasciati a metà ${tag}`, ".cy-texts");
  await says(`Fuori orario ${tag}`, ".cy-texts");
  await fill('.cy-tools input[type="search"]', `marciapiede ${tag}`);
  await waitFor(`document.querySelectorAll(".cy-texts li").length === 1`, "Ricerca nei versi");
  assert.equal(await page(`!!document.querySelector(".cy-editor") || /metronomo|microfono|bpm/iu.test(document.querySelector("main").innerText)`), false);
  done("Taccuino: progetto, testo, cassetto, barra inserita, revisioni, modalità");

  await post("/world/cypher/texts", { title: "Treno in ritardo", form: "poesia", sections: [{ id: "a", kind: "strofa", label: "", note: "", lines: ["Treno in ritardo, idee in anticipo", "il binario sa il mio nome"] }] });
  await post("/world/cypher/texts", { title: "Monete", form: "spoken-word", sections: [{ id: "a", kind: "strofa", label: "", note: "", lines: ["Ogni luce spenta è una storia", "che non ha ancora trovato chi la legga"] }] });
  for (const [body, type] of [["Lampioni come fiammiferi stanchi", "metafora"], ["Ho messo radici\nnel posto sbagliato,\nadesso fiorisco\ndove sono cascato", "quartina"], ["Fuori orario", "titolo"]]) await post("/world/cypher/records/idea", { title: body.split("\n")[0], body, details: { type }, tags: ["notte"] });
  await post("/world/cypher/records/journal", { title: "Ascoltando la pioggia", body: "Il ritmo della pioggia sul tetto sembra una cassa in levare.", details: { type: "osservazione" } });
  await go("pen");
  await reload(); // written outside the page
  await says("Treno in ritardo", ".cy-texts");
  await shot("13-testi");
  await click("Barre Sparse", ".cy-notebook__tabs");
  await says("fiammiferi", ".cy-bars");
  await says("Usata in", ".cy-bars");
  await shot("14-barre");
  await click("Quartina", ".cy-tools");
  await waitFor(`document.querySelectorAll(".cy-bars > li").length === 1`, "Filtro quartina");
  await click("Inserisci in un testo", ".cy-bars");
  await waitFor(`document.querySelectorAll(".cy-bars select option").length > 2`, "Testi di destinazione");
  await choose(".cy-bars select", await page(`[...document.querySelectorAll(".cy-bars select option")].find((o) => o.textContent === "Monete").value`));
  await click("Inserisci", ".cy-bars");
  await says("Usata in Monete", ".cy-bars");
  await click("Diario storico", ".cy-tools");
  await says("cassa in levare", ".cy-bars");
  await shot("15-diario");
  await click("Progetti", ".cy-notebook__tabs");
  await says("Sei notti", ".cy-projects");
  await shot("16-progetti");
  await pick(".cy-projects a");
  await says(`Ultima corsa ${tag}`, ".cy-dossier");
  await shot("17-dossier");
  await go("pen/import");
  await has(".cy-import");
  await shot("18-importa");
  done("Taccuino: elenchi, filtri, inserimento diretto, diario storico, dossier");

  // ── Missioni e Mission Control ──
  const before = (await get("/tasks/stats")).totalActive;
  const mission = `Scrivere 16 barre usando metafore continuate ${tag}`;
  await go("missioni");
  await fill(".world-missions__quick input", mission);
  await press("Enter", 13);
  await says("Missione creata", ".world-missions");
  await says(mission, ".world-missions__list");
  await shot("19-missioni");
  const task = (await get("/tasks?areaId=rap&limit=100")).find((entry) => entry.title === mission);
  assert.equal(task.priority, "MEDIUM");
  assert.equal((await get("/tasks/stats")).totalActive, before + 1);
  await click(`Apri dettagli di ${mission}`);
  await at(`#/task/${task.id}`);
  await says("THE CYPHER");
  await shot("20-architect");
  await cdp("Page.navigate", { url: new URL("#/", testUrl).href });
  await has(".reactor-toggle");
  await delay(900);
  await pick(".reactor-toggle");
  await delay(1200);
  if (!await page(`!!document.querySelector(".cc-mission")`)) await page(`[...document.querySelectorAll("button, a")].find((el) => /mission control|missioni/iu.test(el.getAttribute("aria-label") || el.textContent))?.click()`);
  await has(".cc-mission");
  await waitFor(`document.querySelector(".cc-mission__summary dd").textContent === ${q(String(before + 1))}`, "Conteggio globale");
  await page(`[...document.querySelectorAll(".cc-mission__chip")].find((el) => el.textContent.includes("Cypher · Rap")).click()`);
  await says(mission, ".cc-mission__task-list");
  assert.equal(await page(`[...document.querySelectorAll(".cc-mission__task-title")].filter((el) => el.textContent === ${q(mission)}).length`), 1);
  await shot("21-mission-control");
  await page(`[...document.querySelectorAll(".cc-mission__task-item a")].find((el) => el.textContent.includes(${q(mission)})).click()`);
  await waitFor(`[...document.querySelectorAll("input, textarea, h1, h2, h3")].some((el) => (el.value || el.textContent).includes(${q(mission)}))`, "Proiezione della Missione");
  await delay(900);
  await shot("22-proiezione");
  await go("missioni");
  await click(`Completa ${mission}`);
  await says("Completata:", ".world-missions");
  assert.equal((await get("/tasks/stats")).totalActive, before);
  await page(`[...document.querySelectorAll(".world-missions__tabs button")].find((el) => el.textContent.includes("Completate")).click()`);
  await click(`Riapri ${mission}`);
  await says("Riaperta:", ".world-missions");
  assert.equal((await get(`/tasks/${task.id}`)).status, "TODO");
  done("Missioni: creazione, dettaglio, Mission Control, filtro, proiezione, completa e riapri");

  // ── Telefono ──
  await use(mobile);
  await go();
  await says("Riprendi scrittura", ".cy-portal");
  await waitFor(`!!document.querySelector(".cy-resume__page")`, "Ultima pagina");
  await shot("01-studio");
  await go("rhetoric");
  await has(".cy-index li");
  await click("Rap", ".cy-atlas__categories");
  await shot("02-retorica");
  const filtered = await page(`document.querySelectorAll(".cy-index li").length`);
  await pick(".cy-index li a");
  await has(".cy-figure");
  await waitFor(`getComputedStyle(document.querySelector(".cy-index")).display === "none"`, "Scheda a tutto schermo");
  await delay(300);
  await shot("03-scheda");
  await click("← Tutte le figure");
  await at("#/mondo/cypher/rhetoric");
  assert.equal(await page(`document.querySelectorAll(".cy-index li").length`), filtered, "Il filtro resta al ritorno");
  for (const [name, path, selector] of [["04-testi", "pen", ".cy-texts li"], ["05-barre", "pen/barre", ".cy-bars li"], ["06-progetti", "pen/progetti", ".cy-projects li"], ["07-missioni", "missioni", ".world-missions__item"]]) {
    await go(path);
    await has(selector);
    await shot(name);
  }
  await page(`location.hash = "#/mondo/cypher/pen/progetti"`);
  await has(".cy-projects a");
  await pick(".cy-projects a");
  await has(".cy-dossier .cy-texts a");
  await shot("08-dossier");
  await pick(".cy-dossier .cy-texts a");
  await has(".cy-sheet__lines");
  assert.equal(await page(`!!document.querySelector(".cy-tray")`), false, "Su telefono il cassetto parte chiuso");
  await shot("09-editor");
  await click("Apri il cassetto");
  await has(".cy-tray__bars li");
  await shot("10-cassetto");
  await click("Dettagli & Struttura", ".cy-tray__tabs");
  await shot("11-dettagli");
  await click("Chiudi il cassetto");
  await click("Analisi", ".cy-editor__modes");
  await has(".cy-an-line");
  await shot("12-analisi");
  done("Telefono: tutte le viste senza scorrimento orizzontale");

  const found = await errors();
  assert.deepEqual(found, [], "Errori raccolti nelle pagine");
  done("Nessun errore di pagina, di console o di risorsa");
});
console.log(`${checks.length} percorsi verificati`);
