// Sprint 07 · THE ACADEMY: the main paths of the Book of Knowledge in a real browser, with synthetic data only.
// Path: cover → opening → keyboard page turn (a real leaf) → index → chapter with bookmarks → note page with formulas →
// editor (autosave only after the server answers, undo/redo, draft recovery after leaving the page unsaved) → Expanded Study Mode and back →
// code highlighting → search → spaced review → exercise with deterministic check → live session that survives a reload →
// phone viewport (one page) → reduced motion (no 3D turn) → light mode.
// Runs only against a disposable database whose name starts with "audit".
import assert from "node:assert/strict";
import console from "node:console";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { seedAcademy } from "./academy-fixtures.mjs";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit(?:_\w+)?$/u, "Serve un database temporaneo dedicato (audit*)");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const q = JSON.stringify;
const ready = await (await globalThis.fetch(new URL("api/ready", testUrl))).json();
assert.equal(ready.environment, "test");
assert.equal(ready.database, db.pathname.slice(1));
const api = new URL("api/world/academy", testUrl).href;
const book = await seedAcademy(api);
assert.ok(book.analysis && book.limitsPage && book.exercise, "Libro sintetico incompleto");

// One live session at a time: a session left by an earlier manual run is closed first.
const live = await (await globalThis.fetch(api + "/sessions/live")).json();
if (live.session) await globalThis.fetch(`${api}/sessions/${live.session.id}/transition`, { method: "POST", headers: { "content-type": "application/json" }, body: q({ action: "abandon", expectedVersion: live.session.version }) });

await withChrome("sprint-07-academy", async ({ page, waitFor, cdp, capture }) => {
  const find = (selector, text) => `[...document.querySelectorAll(${q(selector)})].find((e) => ${text === undefined ? "true" : `e.textContent.includes(${q(text)})`})`;
  const click = async (selector, text) => { await waitFor(`!!${find(selector, text)}`, `Manca ${selector} ${text ?? ""}`); await page(`${find(selector, text)}.click()`); };
  const fill = async (selector, value) => {
    await waitFor(`!!${selector}`, "Manca " + selector);
    await page(`(()=>{const e=${selector};const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${q(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  };
  const text = (expected) => waitFor(`document.body.textContent.includes(${q(expected)})`, "Testo atteso: " + expected);
  const go = (hash) => cdp("Page.navigate", { url: testUrl + "#/mondo/academy/" + hash });
  const key = async (k, code, modifiers = 0, textValue) => {
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k.length === 1 ? `Key${k.toUpperCase()}` : k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers, text: textValue });
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers });
  };
  const desktop = () => cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1 · the closed book, then the cover swings open (motion "full")
  await desktop();
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await go("");
  await page("sessionStorage.removeItem('the-plan.academy.opened'); localStorage.removeItem('the-plan.academy.light'); true");
  await page("location.reload()");
  await waitFor("document.querySelector('.book')?.dataset.phase === 'closed'", "Copertina chiusa non mostrata");
  await text("THE ACADEMY");
  await capture("academy-cover", 1440, 900);
  await click(".cover__open");
  await waitFor("document.querySelector('.book')?.dataset.phase === 'opening'", "La copertina non si apre");
  await waitFor("document.querySelector('.book')?.dataset.phase === 'open'", "Il libro non resta aperto");
  await text("Ex libris");

  // 2 · keyboard turn: a real leaf carrying a copy of the pages crosses the spine
  await page("document.activeElement?.blur(); true");
  await key("ArrowRight", 39);
  await waitFor("document.querySelector('.book__turn')?.dataset.turning === 'true' && !!document.querySelector('.leaf--forward .page--copy')", "Nessuna foglia in movimento");
  await waitFor("location.hash.endsWith('/materie')", "La freccia non porta all’indice");
  await waitFor("!document.querySelector('.book__turn')?.dataset.turning", "La foglia non si ferma");
  await text("Trova una materia");
  assert.equal(await page("document.querySelectorAll('.manage-list li').length >= 6"), true);
  await capture("academy-index", 1440, 900);

  // 3 · chapter opening: bookmarks are links with the full name; the current ribbon lies in the gutter
  await click(".manage-list a", "Analisi Matematica I");
  await waitFor(`location.hash.includes(${q(book.analysis)})`, "Capitolo non aperto");
  await text("Materiali e studio");
  await waitFor("!!document.querySelector('.gutter-ribbon')", "Nastro del capitolo assente");
  assert.equal(await page("[...document.querySelectorAll('.book__marks a')].some((a) => a.getAttribute('aria-label') === 'Corso: Programmazione I')"), true, "Segnalibro in pelle senza nome accessibile");
  await capture("academy-chapter", 1440, 900);

  // 4 · note page: KaTeX typesets the formulas (lazy chunk), the figure and the attachment are there
  await go(`pagina/${book.limitsPage}`);
  await waitFor("document.querySelectorAll('.editor__read .katex').length >= 3", "Formule non composte");
  await text("Teorema del confronto");
  await waitFor("!!document.querySelector('.doc-figure img') && document.querySelector('.doc-figure img').naturalWidth === 320", "Figura non caricata");
  await capture("academy-page", 1440, 900);

  // 5 · editor: a change is «in attesa» until the server confirms it; undo works; a draft survives a reload
  const marker = "Nota del collaudo " + Date.now().toString(36);
  await click(".editor__modes button", "Scrivi");
  await fill("document.querySelector('.editor__write textarea[aria-label=\"Paragrafo\"]')", marker);
  await text("Modifiche in attesa");
  await waitFor("document.querySelector('.editor__status')?.textContent.startsWith('Salvato alle')", "Salvataggio automatico non confermato");
  const saved = await (await globalThis.fetch(`${api}/pages/${book.limitsPage}`)).json();
  assert.equal(saved.document.blocks[0].text, marker, "Il testo salvato non è sul server");
  await page("document.querySelector('.editor__write textarea[aria-label=\"Paragrafo\"]').focus(); true");
  await key("z", 90, 2);
  await waitFor(`document.querySelector('.editor__write textarea[aria-label="Paragrafo"]').value !== ${q(marker)}`, "Annulla non ha effetto");
  await key("z", 90, 2 | 8);
  await waitFor(`document.querySelector('.editor__write textarea[aria-label="Paragrafo"]').value === ${q(marker)}`, "Ripeti non ha effetto");
  const unsaved = marker + " (bozza)";
  await fill("document.querySelector('.editor__write textarea[aria-label=\"Paragrafo\"]')", unsaved);
  await waitFor(`!!localStorage.getItem('the-plan.academy.draft.page.${book.limitsPage}')`, "Copia locale non scritta");
  // Leave before the autosave (the pending save is dropped with the editor), then come back: the local copy is offered.
  await go("indice");
  await text("Trova una materia");
  await go(`pagina/${book.limitsPage}`);
  await text("C’è una bozza non salvata");
  await click(".notice button", "Ripristina la bozza");
  await waitFor(`document.querySelector('.editor__write textarea[aria-label="Paragrafo"]')?.value === ${q(unsaved)}`, "Bozza non ripristinata");
  await waitFor("document.querySelector('.editor__status')?.textContent.startsWith('Salvato alle')", "Bozza ripristinata non salvata");
  await waitFor(`!localStorage.getItem('the-plan.academy.draft.page.${book.limitsPage}')`, "Copia locale non rimossa dopo il salvataggio");

  // 6 · Expanded Study Mode keeps the route to come back to
  await click(".editor__expand");
  await waitFor("!!document.querySelector('.desk .editor--wide')", "Study Mode espanso non aperto");
  await capture("academy-study-mode", 1440, 900);
  await click(".desk__back");
  await waitFor(`location.hash.endsWith(${q("pagina/" + book.limitsPage)}) && !!document.querySelector('.book')`, "Ritorno al libro non alla stessa pagina");

  // 7 · code is highlighted, never executed
  await go(`capitolo/${book.programming}/appunti`);
  await click(".pages a", "Puntatori e array");
  await waitFor("!!document.querySelector('.code .hljs-keyword')", "Codice non evidenziato");

  // 8 · search
  await go("cerca?q=notevoli");
  await waitFor("!!document.querySelector('.hits a')", "Ricerca senza risultati");
  await text("Limiti notevoli");

  // 9 · spaced review: space shows the answer, 3 = «Bene»
  await go(`studio/ripasso/${book.analysis}`);
  await waitFor("!!document.querySelector('.flashcard')", "Ripasso non avviato");
  await page("document.activeElement?.blur(); true");
  await key(" ", 32, 0, " ");
  await waitFor("!!document.querySelector('.flashcard--shown')", "Risposta non mostrata");
  await capture("academy-review", 1440, 900);
  await key("3", 51, 0, "3");
  await waitFor("document.querySelector('.review__progress')?.textContent.startsWith('2 di') || !!document.querySelector('.review__end')", "Ripasso non registrato");

  // 10 · exercise: the numeric answer key decides, the solution appears after the attempt
  await go(`studio/esercizio/${book.exercise}`);
  await fill("document.querySelector('.exercise textarea[name=answer]')", "3");
  await click(".exercise button", "Registra il tentativo");
  await waitFor("document.querySelector('.attempt-result')?.textContent.includes('Corretto')", "Correzione deterministica assente");
  await text("verifica automatica");

  // 11 · live session: the server keeps the time, a reload does not stop it
  await go(`sessione?capitolo=${book.analysis}`);
  await fill("document.querySelector('.desk input[name=goal]')", "Collaudo della sessione");
  await click(".desk button", "Inizia");
  await waitFor("!!document.querySelector('.live__clock')", "Sessione non avviata");
  await delay(2200);
  await page("location.reload()");
  await waitFor("/^0:0[2-9]|^0:[1-5]\\d/.test(document.querySelector('.live__clock')?.textContent ?? '')", "Il tempo non sopravvive al ricaricamento");
  await capture("academy-live", 1440, 900);
  await click(".live__controls button", "Pausa");
  await text("In pausa");
  await click(".live__controls button", "Concludi");
  await fill("document.querySelector('.desk textarea[name=outcome]')", "Sessione di collaudo conclusa");
  await click(".desk form button", "Concludi");
  await text("Sessione conclusa");

  // 12 · phone: one page at a time, no bookmarks around the book, the arrow still turns
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await go(`capitolo/${book.analysis}`);
  await waitFor("!!document.querySelector('.page--single') && !document.querySelector('.page--right') && !document.querySelector('.book__marks')", "Vista a pagina singola assente");
  await capture("academy-mobile", 390, 844);
  await click(".page__turn--next");
  await waitFor("location.hash.endsWith('/programma')", "Pagina successiva non raggiunta");
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: false });

  // 13 · reduced motion: no 3D leaf; 14 · light mode is remembered
  await desktop();
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await go("indice");
  await waitFor("document.querySelector('.academy-world')?.dataset.motion === 'reduced'", "Movimento ridotto ignorato");
  await page("document.activeElement?.blur(); true");
  await key("ArrowRight", 39);
  await waitFor("location.hash.endsWith('/agenda')", "Freccia non gestita");
  assert.equal(await page("document.querySelectorAll('.book__turn .leaf').length"), 0, "Foglia 3D con movimento ridotto");
  await capture("academy-reduced-motion", 1440, 900);
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await click(".academy-tools__light");
  await waitFor("document.querySelector('.academy-world')?.dataset.motion === 'light'", "Versione leggera non attiva");
  await page("location.reload()");
  await waitFor("document.querySelector('.academy-world')?.dataset.motion === 'light'", "Versione leggera non ricordata");
  await capture("academy-light", 1440, 900);
  await click(".academy-tools__light");
  await go("pagina/00000000-0000-4000-8000-000000000000");
  await text("Pagina non trovata");
  await click(".page a", "Torna alle materie");
  await waitFor("!!document.querySelector('.manage-list')", "Ritorno dalla pagina mancante");
  await go("capitolo/" + book.analysis);
  await waitFor("!!document.querySelector('.subject-opening button.primary')", "Apertura materia");
  await page("document.querySelector('.subject-opening button.primary').focus(); document.activeElement.click()");
  await waitFor("document.activeElement?.matches('.wms-title-input')", "Focus sul titolo della missione");
  await page("[...document.querySelectorAll('.wms-sheet button:enabled')].at(-1).focus()");
  await key("Tab", 9);
  assert.ok(await page("!!document.activeElement?.closest('.wms-sheet')"), "Focus uscito dalla scheda");
  await key("Escape", 27);
  await waitFor("document.activeElement?.matches('.subject-opening button.primary')", "Focus non ripristinato");
  console.log("THE ACADEMY: percorso browser completato, inclusi pagina mancante e focus della scheda.");
});
