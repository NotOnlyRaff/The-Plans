// Sprint 09.5.B · missioni di risparmio nel browser, su un database "audit" usa e getta e con il solo simulatore.
// Percorso: cifra obiettivo dalla scheda del mondo → versamento da tastiera → correzione e storno → oltre il traguardo →
// completamento proposto → vista Risparmi di THE BRIEFCASE → Home e pannello Missioni → Dossier → Centro Economico → JARVIS.
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit(?:_[a-z0-9]+)?$/u, "Serve un database temporaneo dedicato «audit» o «audit_*»");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const q = JSON.stringify;
const mark = randomUUID().slice(0, 4);
const title = `Nuovo portatile ${mark}`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
const plain = (text) => text.replaceAll("\u00a0", " ");

async function request(path, body, method = body ? "POST" : "GET") {
  const response = await globalThis.fetch(new URL("api", testUrl).href + path, { method, headers: body && { "content-type": "application/json" }, body: q(body) });
  const result = await response.text();
  assert.ok(response.ok, path + " " + result.slice(0, 300));
  return result ? JSON.parse(result) : null;
}
const ready = await request("/ready");
assert.equal(ready.environment, "test");
assert.equal(ready.database, db.pathname.slice(1));
assert.equal((await request("/environment")).ai.realProviders, false, "Il collaudo automatico non usa provider reali");

await withChrome("sprint-09-5-b", async ({ cdp, page, capture, waitFor, press }) => {
  const step = (text) => console.log("✓ " + text);
  const go = async (hash) => { await cdp("Page.navigate", { url: testUrl + hash }); await delay(250); };
  const find = (selector, text = "") => `[...document.querySelectorAll(${q(selector)})].find(e=>!e.closest('[inert]') && e.getClientRects().length && e.textContent.replaceAll('\\u00a0',' ').includes(${q(text)}))`;
  const see = (selector, text) => waitFor("!!" + find(selector, text), `Non trovato: ${selector} ${text ?? ""}`);
  async function click(selector, text) {
    await see(selector, text);
    await page(`(()=>{const e=${find(selector, text)};e.scrollIntoView({block:'center'});e.focus();e.click()})()`);
  }
  /** Campo trovato dalla sua etichetta, scritto come farebbe React con un vero input. */
  async function fill(label, value) {
    await see(".sav label", label);
    await page(`(()=>{const e=${find(".sav label", label)}.querySelector('input');e.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${q(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  }
  const amount = (text) => see(".sav .sav-amount", text);
  async function shots(name, focus) {
    for (const width of [1440, 390]) {
      const height = width === 390 ? 844 : 900;
      await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width === 390 });
      await delay(500);
      if (focus) await page(`document.querySelector(${q(focus)})?.scrollIntoView({block:'center'})`);
      await delay(150);
      assert.ok(await page("document.documentElement.scrollWidth <= innerWidth"), `${name} ${width}: la pagina scorre in orizzontale`);
      const cut = await page("[...document.querySelectorAll('.sav *, .sav-card *, .jv-savings *')].filter(e=>e.getClientRects().length && !e.matches('.sr-only,input,select') && e.scrollWidth>e.clientWidth+1 && getComputedStyle(e).display!=='inline').map(e=>e.className||e.tagName)");
      assert.deepEqual(cut, [], `${name} ${width}: contenuto tagliato`);
      await capture(`${name}-${width}`, width, height);
    }
    await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await delay(250);
  }

  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));const c=console.error;console.error=(...a)=>{__errors.push(a.map(String).join(' ').slice(0,300));c(...a)};" });
  const clean = async (where) => assert.deepEqual(await page("window.__errors ?? []"), [], "Errori in console: " + where);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

  // Vista vuota, quando il database non contiene ancora risparmi.
  const before = await request("/savings");
  await go("#/mondo/briefcase/career/savings");
  if (!before.items.length) { await see(".bc-empty h2", "Nessuna missione di risparmio"); await shots("vuoto"); }
  else await see(".sav-card");
  await clean("vista Risparmi");

  // Dalla scheda del mondo: cifra obiettivo, poi versamento confermato con Invio senza toccare il resto della scheda.
  const task = await request("/tasks", { title, areaId: "lavoro", dueOn: today, priority: "HIGH" });
  const sheet = `#/mondo/briefcase/missioni?task=${task.id}`;
  await go(sheet);
  await click(".sav-add", "Aggiungi una cifra obiettivo");
  await fill("Cifra da raggiungere", "1.000");
  await press("Enter", 13);
  await amount("0 / 1.000 € · 0%");
  await click(".sav button", "+ Versamento");
  await fill("Importo", "cento");
  await press("Enter", 13);
  await see(".sav [role=alert]");
  await fill("Importo", "150");
  await press("Enter", 13);
  await amount("150 / 1.000 € · 15%");
  assert.ok(await page("!!document.querySelector('.wms-form')"), "Invio nel versamento non deve chiudere la scheda");
  assert.equal((await request(`/tasks/${task.id}`)).version, task.version, "Il versamento non riscrive la missione");
  await shots("scheda", ".sav");
  step("cifra obiettivo e primo versamento dalla scheda del mondo, da tastiera");

  // Esc chiude solo il modulo del versamento; il prelievo oltre il saldo è rifiutato con un messaggio e i dati restano.
  await click(".sav button", "Prelievo");
  await fill("Importo", "999");
  await press("Enter", 13);
  await see(".sav [role=alert]");
  assert.equal(await page(`${find(".sav label", "Importo")}.querySelector('input').value`), "999");
  await press("Escape", 27);
  await waitFor("!document.querySelector('.sav-fields') && !!document.querySelector('.wms-form')", "Esc deve chiudere solo il modulo");

  // Correzione visibile e storno, con il totale ricalcolato.
  await click(".sav button", "Storico");
  await click(".sav-history button", "Correggi");
  await fill("Importo", "120");
  await press("Enter", 13);
  await see(".sav-history .sav-note", "da 150 € a 120 €");
  await amount("120 / 1.000 € · 12%");
  await shots("storico", ".sav-history");
  await click(".sav-history button", "Storna");
  await click(".sav-history [role=alertdialog] button", "Storna");
  await see(".sav-history .sav-tag", "Stornato");
  await amount("0 / 1.000 € · 0%");
  step("correzione e storno restano nello storico e il totale si ricalcola");

  // Oltre il traguardo: la missione resta aperta finché non scegli di completarla.
  await click(".sav button", "+ Versamento");
  await fill("Importo", "1.050");
  await press("Enter", 13);
  await amount("1.050 / 1.000 € · 105%");
  await see(".sav-reached", "Obiettivo raggiunto");
  assert.equal((await request(`/tasks/${task.id}`)).status, "TODO");
  await shots("raggiunto", ".sav");
  await clean("scheda del mondo");

  // Home, pannello Missioni e lista del mondo mostrano gli euro accanto al perché, non al posto dei passi.
  await request("/tasks", { title: `Confrontare i modelli ${mark}`, parentId: task.id });
  const focus = (await request(`/missions/focus?q=${encodeURIComponent(title)}`)).items.find((item) => item.id === task.id);
  assert.deepEqual([focus.savings.savedCents, focus.savings.targetCents, focus.progress.total], [105000, 100000, 1]);
  await go("#/mondo/briefcase/missioni");
  await see(".world-missions__progress-pill", "1.050 / 1.000 €");
  await go("#/");
  await waitFor("!!document.querySelector('.reactor-toggle') && document.querySelectorAll('.satellite').length === 6", "Home non disponibile");
  await waitFor(`document.body.innerText.replaceAll('\\u00a0',' ').includes('1.050 / 1.000 €') || [...document.querySelectorAll('.satellite__why')].some(e=>e.textContent.replaceAll('\\u00a0',' ').includes('1.050 / 1.000 €'))`, "La Home non mostra la cifra");
  await shots("home");
  await clean("Home");
  step("lista del mondo e Home mostrano la cifra raccolta");

  // Dossier (stessa sezione).
  await go("#/?proiezione=" + task.id);
  await amount("1.050 / 1.000 €");
  await shots("dossier", ".sav");
  await clean("Dossier");
  step("Dossier con lo stesso obiettivo economico");

  // THE BRIEFCASE: tutti i risparmi, totale, dettaglio nel pannello laterale.
  const academy = await request("/tasks", { title: `Corso di inglese ${mark}`, areaId: "universita" });
  await request(`/savings/mission/${academy.id}`, { targetCents: 48_050, openingCents: 12_000, due: "2027-06-30" });
  await go("#/mondo/briefcase/career/savings");
  await see(".sav-card", title);
  await see(".sav-card", `Corso di inglese ${mark}`);
  await see(".sav-card", "THE ACADEMY");
  await see(".sav-card", "120 / 480,50 €");
  assert.equal(await page("document.querySelectorAll('.bc-tabs a').length"), 4);
  await shots("risparmi");
  await page(`${find(".sav-card", "Corso di inglese " + mark)}.querySelector('button').click()`);
  await see(".bc-drawer .sav", "120 / 480,50 €");
  await click(".bc-drawer .sav button", "+ Versamento");
  await fill("Importo", "30,50");
  await press("Enter", 13);
  await see(".bc-drawer .sav-amount", "150,50 / 480,50 € · 31%");
  await shots("risparmi-dettaglio");
  await clean("THE BRIEFCASE");
  step("vista Risparmi con missioni di mondi diversi e versamento dal pannello");

  // Completamento scelto dalla persona, dalla scheda.
  await go(sheet);
  await click(".sav-reached button", "Completa la missione");
  for (let tries = 0; tries < 40 && (await request(`/tasks/${task.id}`)).status !== "COMPLETED"; tries++) await delay(150);
  assert.equal((await request(`/tasks/${task.id}`)).status, "COMPLETED");
  step("la missione si completa solo quando lo scegli");

  // JARVIS: bozza con importo, data e saldo; nulla si salva prima della conferma.
  const permission = (await request("/ai/agent/permissions").catch(() => null));
  assert.ok(permission, "Permessi dell'agente non disponibili");
  const account = await request("/ai/connections", { provider: "mock", label: "Risparmi " + mark });
  await request(`/ai/connections/${account.id}`, { modes: { bilanciata: { model: "mock-bilanciato" } } }, "PATCH");
  await request(`/ai/connections/${account.id}/activate`, {});
  await go("#/");
  await page("sessionStorage.clear(); location.reload()");
  await delay(600);
  await click(".reactor-toggle");
  await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Reattore non aperto");
  await page("document.querySelector('[data-dock-module=chat]').click()");
  await waitFor("!!document.querySelector('#jarvis-ai-input:not([disabled])') && !!document.querySelector('.jv-b-strip__new:not([disabled])')", "Chat non aperta");
  await page("document.querySelector('.jv-b-strip__new').click()");
  await delay(500);
  await page(`(()=>{const e=document.querySelector('#jarvis-ai-input');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${q(`ho messo da parte 100 € per il corso di inglese ${mark}`)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await page("document.querySelector('.jv-b-composer').requestSubmit()");
  await see(".jv-savings", "Versamento");
  const draft = plain(await page("document.querySelector('.jv-savings').innerText"));
  assert.match(draft, /100 €[\s\S]*Corso di inglese[\s\S]*da 150,50 € a 250,50 € di 480,50 € · 52%/iu);
  const saved = async () => (await request(`/savings/mission/${academy.id}`)).savings.savedCents;
  assert.equal(await saved(), 15_050, "Nessun versamento prima della conferma");
  await shots("jarvis", ".jv-savings");
  await click(".jv-world button", "Conferma e salva");
  await see(".jv-world a", "Apri la missione");
  assert.equal(await saved(), 25_050);
  await shots("jarvis-salvata", ".jv-world");
  await clean("JARVIS");
  step("JARVIS propone il versamento e lo salva solo dopo la conferma");

  // Pannello Missioni: la cifra accanto a priorità e passi, con la sua barra.
  await click("[data-dock-module=priorities]");
  await see(".mp-savings", "250,50 / 480,50 €");
  await shots("pannello-missioni", ".mp-savings");

  // Centro economico: collegamento alla missione e saldo non modificabile a mano.
  await click("[data-dock-module=tools]");
  await click(".cc-dock-menu button", "Economia");
  await click("button", "Debiti, crediti e risparmio");
  await see(".strat-list a", `Missione «Corso di inglese ${mark}»`);
  await page(`${find(".strat-list li", "Corso di inglese " + mark)}.querySelector('.strat-actions button').click()`);
  await see("#econ-ledger-note");
  assert.ok(await page("document.querySelector('[aria-describedby=econ-ledger-note]').readOnly"));
  await shots("centro-economico", "#econ-ledger-note");
  await clean("Centro Economico");
  step("Centro economico: missione collegata e saldo protetto");
});
console.log("Sprint 09.5.B · collaudo browser completato.");
