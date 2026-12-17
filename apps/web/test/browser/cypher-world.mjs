// Sprint 07.12 · THE CYPHER: Studio (the microphone), Taccuino (archive, page, comments), Retorica, Missioni and Mission Control, on
// desktop and on a phone. The Taccuino must be empty at the start: the microphone is checked with and without a page.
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

await withChrome("sprint-07-cypher", async ({ cdp, page, waitFor, capture, press, tap }) => {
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
  const choose = async (selector, value) => { await has(selector); await page(`(() => { const el = ${one(selector)}; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, ${q(value)}); el.dispatchEvent(new Event("change", { bubbles: true })); })()`); };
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
  assert.equal(await page(`getComputedStyle(document.querySelector(".world-shell__bar")).display`), "none", "Nello Studio c'è solo il menu accanto al palco");
  assert.deepEqual(await page(`[...document.querySelectorAll(".cy-portal__rooms li strong")].map((el) => el.textContent)`), ["Taccuino", "Retorica", "Missioni"]);
  assert.ok(await page(`document.documentElement.scrollHeight - innerHeight > 60`), "Si può scendere sotto il palco");
  assert.deepEqual(await page(`[...document.querySelectorAll(".world-shell__bar ul a")].map((a) => a.textContent.trim())`), ["Studio", "Taccuino", "Retorica", "Missioni"]);
  assert.equal(await page(`document.querySelectorAll('.world-shell__bar a[href$="/missioni"]').length`), 1);
  await waitFor(`document.querySelector(".cy-stage").getAttribute("href") === "#/mondo/cypher/pen/new"`, "A taccuino vuoto il microfono apre una pagina nuova");
  await says("Nuova pagina", ".cy-stage");
  assert.equal(await page(`document.querySelectorAll('.cy-portal a[href$="/pen/new"]').length`), 1, "Una sola strada per la stessa azione");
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
  await has(".cy-sheet__lines textarea");
  const verses = `Scrivo col fiato corto sopra il marciapiede\nla notte mi conosce ma nessuno ci crede\nconto le finestre come fossero monete ${tag}`;
  const field = ".cy-sheet__lines textarea";
  const saved = () => waitFor(`document.querySelector(".cy-editor__status").textContent === "Salvato"`, "Salvataggio automatico");
  const menu = async (label) => { await pick(".cy-editor__menu > button"); await click2(label); };
  const click2 = async (label) => { const find = `[...document.querySelectorAll('[role^="menuitem"]')].find((el) => el.querySelector("span").textContent === ${q(label)})`; await waitFor("!!" + find, "Voce di menu: " + label); await page(find + ".click()"); };
  await waitFor(`document.activeElement === document.querySelector(${q(field)})`, "Si comincia dai versi");
  assert.equal(await page(`document.querySelectorAll(".cy-editor :is(select, aside)").length`), 0, "Pagina senza selettori né pannelli");
  await shot("07-pagina-bianca");
  await cdp("Input.insertText", { text: verses });
  await fill(".cy-sheet__title textarea", `Ultima corsa ${tag}`);
  await saved();
  await click("+ Sezione", ".cy-sheet");
  await waitFor(`document.querySelectorAll(".cy-sheet__section").length === 2 && document.activeElement === document.querySelectorAll(${q(field)})[1]`, "Seconda sezione, pronta per scrivere");
  await menu("Sezioni e struttura");
  await choose(".cy-structure li:nth-of-type(2) select", "ritornello");
  await says("Ritornello", ".cy-sheet");
  await shot("08-struttura");
  await page(`document.querySelectorAll(${q(field)})[1].focus()`);
  await menu("Barre Sparse");
  await says("«Ritornello»", ".cy-tray");
  await fill(".cy-tray .cy-quickbar textarea", `Il silenzio paga l'affitto ${tag}`);
  await click("Salva barra", ".cy-tray");
  await says(`Il silenzio paga l'affitto ${tag}`, ".cy-tray__bars");
  await page(`[...document.querySelectorAll(".cy-tray__bars li")].find((li) => li.textContent.includes("paga l'affitto ${tag}")).querySelector("button").click()`);
  await waitFor(`document.querySelectorAll(${q(field)})[1].value.includes("paga l'affitto ${tag}")`, "Barra inserita nella sezione corrente");
  await says("già in questo testo", ".cy-tray");
  await shot("08-barre");
  await menu("Retorica");
  await fill('.cy-tray input[type="search"]', "anafora");
  await waitFor(`document.querySelector(".cy-mini__list strong")?.textContent.startsWith("Anafora")`, "Ricerna nel pannello");
  await pick(".cy-mini__list button");
  await says("Anafora", ".cy-mini");
  await menu("Sezioni e struttura");
  await click("Sposta su Ritornello", ".cy-structure");
  await waitFor(`document.querySelector(${q(field)}).value.includes("paga l'affitto")`, "Sezione spostata");
  await click("Sposta giù Ritornello", ".cy-structure");
  await menu("Dettagli del testo");
  await click("+ Crea Missione per questo testo", ".cy-tray");
  await waitFor(`document.querySelector(".cy-tray .cy-mission input").value === ${q(`Finire il testo: Ultima corsa ${tag}`)}`, "Missione dal testo");
  await shot("09-dettagli");
  await press("Escape", 27); // la Missione si chiude, poi il pannello
  await press("Escape", 27);
  if (await page(`!!document.querySelector(".cy-tray")`)) await click("Chiudi il pannello");
  await gone(".cy-tray");
  await menu("Pagina scura");
  await has('.cy-editor[data-page="notte"]');
  await shot("10-notte");
  await menu("Pagina scura");
  await saved();
  const address = await page("location.hash");
  for (const mode of ["analysis", "performance", "revisions"]) {
    await go(address.replace("#/mondo/cypher/", "") + "?mode=" + mode);
    await at(address);
    await waitFor(`document.querySelector(${q(field)})?.value.startsWith("Scrivo col fiato")`, "Vecchio indirizzo: " + mode);
  }
  assert.equal(await page(`/analisi|performance|revisioni/iu.test(document.querySelector("main").innerText)`), false);
  done("Taccuino: pagina bianca, struttura, barre, retorica, dettagli, vecchi indirizzi");

  // ── Commenti ──
  const id = address.split("/").at(-1);
  const stored = () => get(`/world/cypher/texts/${id}`);
  const notes = async () => (await get(`/world/cypher/texts/${id}/annotations`)).items;
  const toggle = ".cy-editor__comments";
  const caret = (line) => page(`(() => { const el = document.querySelector(${q(field)}); const at = el.value.split("\\n").slice(0, ${line}).join("\\n").length + (${line} ? 1 : 0); el.focus(); el.setSelectionRange(at, at); el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true })); })()`);
  const rewrite = async (change) => { const text = await page(`document.querySelector(${q(field)}).value`); await fill(field, change(text)); };
  await pick(toggle);
  await has(".cy-comments__new");
  await fill(".cy-comments__new textarea", "Manca una chiusa che torni al marciapiede.");
  await click("Aggiungi commento", ".cy-tray");
  await says("Manca una chiusa", ".cy-tray");
  // un commento su un verso mentre la bozza non è ancora salvata: prima il testo, poi il commento, e niente si perde
  await rewrite((text) => `Apro la porta al buio\n${text}`);
  await caret(2);
  await click("Un verso", ".cy-tray");
  await waitFor(`document.querySelector(".cy-comments__new select option:checked").textContent.startsWith("la notte mi conosce")`, "Il verso sotto il cursore è già scelto");
  await fill(".cy-comments__new textarea", "Più corto, si inciampa.");
  await shot("11-commento-verso");
  await click("Aggiungi commento", ".cy-tray");
  await says("Più corto, si inciampa.", ".cy-tray");
  assert.ok((await stored()).sections[0].lines[0] === "Apro la porta al buio", "La bozza è stata salvata, non sostituita");
  assert.deepEqual((await notes()).map((entry) => [entry.anchor, entry.lineId?.split(":")[1] ?? null]), [["page", null], ["line", "2"]]);
  // una bozza di commento sopravvive alla chiusura del pannello e alla ricarica
  await fill(".cy-comments__new textarea", "Bozza di commento");
  await click("Chiudi il pannello");
  await waitFor(`document.activeElement === document.querySelector(${q(toggle)})`, "Il focus torna su Commenti");
  await saved();
  await reload();
  await waitFor(`document.querySelector(${q(toggle)})?.textContent === "Commenti2"`, "Commenti dopo la ricarica");
  await pick(toggle);
  await waitFor(`document.querySelector(".cy-comments__new textarea").value === "Bozza di commento"`, "Bozza di commento conservata");
  await says("Più corto, si inciampa.", ".cy-tray");
  await fill(".cy-comments__new textarea", " ");
  await click("Modifica", '.cy-comment[data-anchor="line"]');
  await fill('.cy-comment[data-anchor="line"] textarea', "Accorcia: si inciampa.");
  await click("Salva", '.cy-comment[data-anchor="line"]');
  await says("Accorcia: si inciampa.", '.cy-comment[data-anchor="line"]');
  // verso spostato, poi riscritto, poi tolto
  const noted = async (check, what) => { for (let turn = 0; turn < 60; turn += 1) { const found = (await notes()).find((entry) => entry.body.startsWith("Accorcia")); if (check(found)) return; await delay(120); } assert.fail(what); };
  const move = (text, change) => { const lines = text.split("\n"); const at = lines.findIndex((line) => line.startsWith("la notte mi conosce")); const [verse] = lines.splice(at, 1); return change(lines, verse).join("\n"); };
  await rewrite((text) => move(text, (lines, verse) => [verse, ...lines]));
  await noted((entry) => entry.lineId?.endsWith(":0"), "Il commento segue il verso spostato");
  await rewrite((text) => move(text, (lines) => ["la notte mi conosce ma nessuno se ne accorge", ...lines]));
  await noted((entry) => entry.anchor === "line" && entry.currentLine.endsWith("se ne accorge"), "Il commento segue il verso riscritto");
  await says("Il verso è cambiato", ".cy-comment:has(.cy-comment__verse)");
  await shot("12-commenti");
  await rewrite((text) => move(text, (lines) => lines));
  await noted((entry) => entry.anchor === "lost" && entry.quote.startsWith("la notte mi conosce ma nessuno ci crede"), "Il commento resta, staccato");
  await says("non c'è più", '.cy-comment[data-anchor="lost"]');
  await says("nessuno ci crede", '.cy-comment[data-anchor="lost"]');
  await shot("13-commento-senza-verso");
  await click("Rimuovi", '.cy-comment[data-anchor="lost"]');
  await says("Commento rimosso.", ".cy-tray");
  await waitFor(`document.querySelectorAll(".cy-comment").length === 1`, "Commento tolto");
  await page(`[...document.querySelectorAll(".cy-tray .cy-done button")].at(-1).click()`);
  await waitFor(`document.querySelectorAll(".cy-comment").length === 2`, "Commento ritrovato");
  await press("Escape", 27);
  done("Commenti: pagina, verso, bozza, modifica, spostato, riscritto, tolto, annulla");

  // ── Conflitto: la bozza non si perde ──
  await saved();
  const other = await stored();
  await globalThis.fetch(`${api}/world/cypher/texts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedVersion: other.version, patch: { concept: "da un'altra finestra" } }) });
  await rewrite((text) => text + "\nbozza che resta");
  await has(".cy-conflict");
  await menu("Archivia pagina…");
  await has(".cy-confirm[open]");
  assert.equal(await page(`[...document.querySelectorAll(".cy-confirm button")].at(-1).disabled`), true, "Con un conflitto aperto non si archivia");
  await press("Escape", 27);
  await gone(".cy-confirm");
  await click("Mantieni la mia bozza come nuova versione", ".cy-conflict");
  await saved();
  assert.ok((await stored()).sections[0].lines.includes("bozza che resta"));
  await page(`sessionStorage.setItem("qa", JSON.stringify(JSON.parse(sessionStorage.getItem("qa") || "[]").filter((line) => !line.includes("HTTP 409") && !line.includes("409 (Conflict)"))))`);

  // ── Archivio dall'editor, con modifiche in sospeso ──
  await rewrite((text) => text + `\nultima riga ${tag}`);
  await menu("Archivia pagina…");
  await says("modifiche non ancora salvate", ".cy-confirm");
  await shot("14-archivia");
  await press("Escape", 27);
  await gone(".cy-confirm");
  await waitFor(`document.activeElement === document.querySelector(".cy-editor__menu > button")`, "Annullando, il focus torna al menu");
  await waitFor(`document.querySelector(${q(field)}).value.includes("ultima riga")`, "Annullando, la bozza resta");
  await rewrite((text) => text + " ancora");
  await menu("Archivia pagina…");
  await page(`[...document.querySelectorAll(".cy-confirm button")].at(-1).click()`);
  await at("#/mondo/cypher/pen");
  await says(`«Ultima corsa ${tag}» è in archivio.`, ".cy-moved");
  assert.equal(await page(`!!document.querySelector(".cy-texts li")`), false);
  const kept = await stored();
  assert.ok(kept.archivedAt && kept.sections[0].lines.includes(`ultima riga ${tag} ancora`), "In archivio c'è l'ultima versione");
  await go();
  await waitFor(`document.querySelector(".cy-stage").getAttribute("href") === "#/mondo/cypher/pen/new"`, "Il microfono non riprende una pagina archiviata");
  await go("pen?archived=true");
  await says(`Ultima corsa ${tag}`, ".cy-texts");
  await shot("15-archivio");
  await page(`document.querySelector(".cy-texts__restore").click()`);
  await says("è di nuovo nel Taccuino", ".cy-moved");
  await waitFor(`document.activeElement === document.querySelector(".cy-moved")`, "Il focus va all'avviso");
  await go(address.replace("#/mondo/cypher/", ""));
  await waitFor(`document.querySelector(${q(toggle)})?.textContent === "Commenti2"`, "I commenti tornano con la pagina");

  // ── Archivio dalla lista, solo tastiera ──
  await go("pen");
  await has(".cy-texts__menu > button");
  await page(`document.querySelector(".cy-texts__menu > button").focus()`);
  await press("Enter", 13);
  await waitFor(`document.activeElement.getAttribute("role") === "menuitem"`, "Menu aperto da tastiera");
  await shot("16-menu-scheda");
  await press("ArrowDown", 40);
  await press("Enter", 13);
  await says(`Archiviare «Ultima corsa ${tag}»?`, ".cy-confirm");
  await press("Tab", 9);
  await press("Enter", 13);
  await says("è in archivio", ".cy-moved");
  await waitFor(`document.activeElement === document.querySelector(".cy-moved")`, "Il focus va all'avviso");
  await press("Tab", 9);
  await press("Enter", 13); // Annulla
  await says("è di nuovo nel Taccuino", ".cy-moved");
  await says(`Ultima corsa ${tag}`, ".cy-texts");
  // ── Eliminazione: dalla scheda e dall'editor, sempre con conferma ──
  const extra = await post("/world/cypher/texts", { title: `Da buttare ${tag}` });
  const second = await post("/world/cypher/texts", { title: `Da buttare anche questo ${tag}` });
  await go("missioni");
  await go("pen");
  await pick(`.cy-texts__menu > button[aria-label="Azioni su Da buttare ${tag}"]`);
  await click2("Elimina…");
  await says(`Eliminare «Da buttare ${tag}»?`, ".cy-confirm");
  await waitFor(`document.activeElement.textContent === "Annulla"`, "La scelta prudente è già pronta");
  await shot("16-elimina");
  await press("Escape", 27);
  await gone(".cy-confirm");
  assert.equal((await get(`/world/cypher/texts/${extra.id}`)).id, extra.id);
  await pick(`.cy-texts__menu > button[aria-label="Azioni su Da buttare ${tag}"]`);
  await click2("Elimina…");
  await click("Elimina per sempre", ".cy-confirm");
  await says(`«Da buttare ${tag}» è stato eliminato.`, ".cy-moved");
  await waitFor(`document.activeElement === document.querySelector(".cy-moved")`, "Il focus va all'avviso");
  await waitFor(`document.querySelectorAll(".cy-texts li").length === 2`, "Scheda tolta dall'elenco");
  await go(`pen/${second.id}`);
  await fill(field, "una riga non ancora salvata");
  await menu("Elimina…");
  await click("Elimina per sempre", ".cy-confirm");
  await at("#/mondo/cypher/pen");
  await says(`«Da buttare anche questo ${tag}» è stato eliminato.`, ".cy-moved");
  await waitFor(`document.querySelectorAll(".cy-texts li").length === 1`, "Pagina eliminata dall'editor");
  done("Eliminazione: annulla, dalla scheda, dall'editor con modifiche in sospeso");

  done("Archivio: dall'editor con modifiche, dalla lista con la tastiera, annulla e ripristina");

  // ── Il microfono riprende l'ultima pagina, da tastiera ──
  await go();
  await waitFor(`document.querySelector(".cy-stage").getAttribute("href") === ${q(address)}`, "Il microfono riprende l'ultima pagina");
  await says("Riprendi scrittura", ".cy-stage");
  await says(`Ultima corsa ${tag}`, ".cy-stage");
  await shot("17-studio-ripresa");
  await page(`document.querySelector("#page-title").focus()`);
  await press("Tab", 9);
  await waitFor(`document.activeElement === document.querySelector(".cy-stage")`, "Il microfono si raggiunge con Tab");
  await delay(500);
  await shot("18-studio-focus");
  await press("Enter", 13);
  await at(address);
  await has(field);
  done("Microfono: vuoto, ripresa, tastiera");

  // quello che è ancora in sospeso non si perde uscendo
  await fill(field, `Versi lasciati a metà ${tag}`);
  await click("← Taccuino", ".cy-editor");
  await at("#/mondo/cypher/pen");
  await says(`Versi lasciati a metà ${tag}`, ".cy-texts");
  await says(`Fuori orario ${tag}`, ".cy-texts");
  await fill('.cy-tools input[type="search"]', `marciapiede ${tag}`);
  await waitFor(`document.querySelectorAll(".cy-texts li").length === 1`, "Ricerca nei versi");
  assert.equal(await page(`!!document.querySelector(".cy-editor") || /metronomo|microfono|bpm/iu.test(document.querySelector("main").innerText)`), false);
  done("Taccuino: uscita con modifiche in sospeso, ricerca nei versi");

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
  await click(`Apri scheda di ${mission}`);
  await waitFor(`location.hash.includes(${q(`task=${task.id}`)})`, "Scheda della Missione nel mondo");
  await waitFor(`document.querySelector('[role="dialog"] [aria-label="Titolo della missione"]')?.value === ${q(mission)}`, "Titolo nella scheda");
  await shot("20-scheda-missione");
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
  await says("Riprendi scrittura", ".cy-stage");
  assert.ok(await page(`document.querySelector(".cy-stage__action").getBoundingClientRect().bottom < innerHeight`), "L'azione del microfono si vede senza scorrere");
  await shot("01-studio");
  const touched = async (selector) => { const box = await page(`(() => { const el = ${one(selector)}; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); await tap(box); };
  await touched(".cy-stage");
  await waitFor(`/^#\\/mondo\\/cypher\\/pen\\/[0-9a-f-]{36}$/u.test(location.hash)`, "Il tocco sul microfono apre la pagina");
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
  assert.equal(await page(`!!document.querySelector(".cy-tray")`), false, "Il pannello parte chiuso");
  await shot("09-editor");
  await touched(".cy-editor__comments");
  await has(".cy-tray .cy-comments__new");
  await shot("10-commenti");
  // tastiera aperta: restano la barra, qualche verso e il campo del commento
  await use({ ...mobile, height: 480 });
  await page(`document.querySelector(".cy-comments__new textarea").focus()`);
  await delay(300);
  assert.ok(await page(`document.querySelector(".cy-tray").getBoundingClientRect().top > 150 && document.querySelector(".cy-tray").getBoundingClientRect().bottom <= innerHeight + 1`), "Il pannello lascia spazio alla pagina");
  await shot("11-commenti-tastiera");
  await touched('.cy-tray [aria-label="Chiudi il pannello"]');
  await gone(".cy-tray");
  await page(`document.querySelector(".cy-sheet__lines textarea").focus()`);
  await shot("12-scrittura-tastiera");
  await use(mobile);
  await touched(".cy-editor__menu > button");
  await has('[role="menu"]');
  await shot("13-menu");
  await press("Escape", 27);
  await go("pen");
  await has(".cy-texts__menu > button");
  const pages = await page(`document.querySelectorAll(".cy-texts li").length`);
  await touched(".cy-texts__menu > button");
  await has('[role="menu"]');
  await touched('[role="menu"] button:nth-child(2)');
  await has(".cy-confirm[open]");
  await shot("14-archivia");
  await touched(".cy-confirm .cy-primary");
  await has(".cy-moved");
  await waitFor(`document.querySelectorAll(".cy-texts li").length === ${pages - 1}`, "Pagina archiviata al tocco");
  await shot("15-archiviata");
  await touched(".cy-moved button");
  await waitFor(`document.querySelectorAll(".cy-texts li").length === ${pages}`, "Pagina tornata al tocco");
  done("Telefono: tutte le viste senza scorrimento orizzontale");

  const found = await errors();
  assert.deepEqual(found, [], "Errori raccolti nelle pagine");
  done("Nessun errore di pagina, di console o di risorsa");
});
console.log(`${checks.length} percorsi verificati`);
