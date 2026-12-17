// Sprint 07.15 · THE BODY: the main paths of the world in a real browser, with synthetic data only.
// Path: 3D body (a real click on the belly selects the abs, legacy anatomy links, search) → exercises by muscle group → new program
// from the grouped picker → Live Workout on a phone viewport (set logged, reload keeps the session) → complete → history → mission
// with the proposed title (kept after a reload) → recovery (episode with a month-precision date, measurement).
// 3D runs on SwiftShader when available; THE_PLAN_BODY_NO_WEBGL=1 repeats the path without it: the muscle list must take over.
// Runs only against a disposable database whose name starts with "audit".
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit/u, "Serve un database temporaneo dedicato (audit*)");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const suite = randomUUID().slice(0, 8);
const programTitle = "Scheda browser " + suite;
const injuryTitle = "Episodio sintetico " + suite;
const q = JSON.stringify;
const noWebgl = process.env.THE_PLAN_BODY_NO_WEBGL === "1";

await withChrome("sprint-07-body", async ({ page, waitFor, cdp, capture }) => {
  const find = (selector, text) => `[...document.querySelectorAll(${q(selector)})].find((e) => ${text === undefined ? "true" : `e.textContent.includes(${q(text)})`})`;
  const click = async (selector, text) => { await waitFor(`!!${find(selector, text)}`, `Manca ${selector} ${text ?? ""}`); await page(`${find(selector, text)}.click()`); };
  const fill = async (selector, value) => {
    await waitFor(`!!${selector}`, "Manca " + selector);
    await page(`(()=>{const e=${selector};const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${q(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  };
  const labelled = (label, root = "document") => `[...${root}.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === ${q(label)})?.querySelector('input,select,textarea')`;
  const text = (expected) => waitFor(`document.body.textContent.includes(${q(expected)})`, "Testo atteso: " + expected);
  const go = async (hash) => { await cdp("Page.navigate", { url: testUrl + "#/mondo/body/" + hash }); };
  const desktop = () => cdp("Emulation.setDeviceMetricsOverride", { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1 · 3D body (a live session left by an earlier manual run would block «Avvia ora»: one live session at a time)
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await go("");
  await page(`(async()=>{const r=await fetch('/api/world/body/sessions/live');const j=r.ok?await r.json():null;const live=j?.session??j;
    if(live?.id) await fetch('/api/world/body/sessions/'+live.id+'/transition',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'abandon'})});return true;})()`, true);
  await waitFor("[...document.querySelectorAll('.world-shell__bar nav a, .world-shell__bar li a')].length >= 5", "Barra delle sezioni incompleta");
  await waitFor(noWebgl ? "!!document.querySelector('.stage__fallback')" : "!!document.querySelector('.body3d canvas') && !document.querySelector('.stage__loading')", "Corpo 3D non pronto");
  if (noWebgl) await click(".dossier .pill", "Addominali");
  else {
    await delay(900);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await cdp("Input.dispatchMouseEvent", { type, x: 494, y: 425, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
  }
  await waitFor("location.hash.includes('s=abs')", "Il clic sulla pancia non seleziona gli addominali");
  await waitFor("document.querySelector('.dossier h1')?.textContent.includes('Addominali')", "Dossier degli addominali assente");
  await capture("body-abs", 1440, 900);

  // 2 · legacy links and search lead to the same body
  await go("anatomia?s=rectus-abdominis");
  await waitFor("!location.hash.includes('anatomia') && document.querySelector('.dossier')?.textContent.includes('Addominali')", "Il vecchio indirizzo dell'anatomia non si risolve");
  await go("");
  await fill("document.querySelector('.dossier input[type=search]')", "soleo");
  await click(".finder__results button", "Soleo");
  await waitFor("document.querySelector('.dossier')?.textContent.includes('Polpacci')", "La ricerca non porta ai polpacci");

  // 3 · exercises divided by muscle group, then filtered; the card lists its variants
  await desktop();
  await go("esercizi");
  await waitFor("document.querySelectorAll('.atlas .atlas__region').length === 6", "Esercizi non divisi nelle sei regioni");
  await fill("document.querySelector('.atlas input[type=search]')", "squat con bilanciere");
  await waitFor("document.querySelectorAll('.atlas .card').length === 1", "Filtro non applicato");
  await click(".atlas .card", "Squat con bilanciere");
  await text("Goblet squat");

  // 4 · Workout Architect: a new weekly program with one catalog exercise
  await go("schede/nuovo");
  await text("Nuova scheda");
  await fill(labelled("Titolo"), programTitle);
  await click("button", "+ Esercizio");
  await fill("document.querySelector('.picker input[type=search]')", "goblet");
  await waitFor("!!document.querySelector('.picker section h3')", "Esercizi non divisi per muscolo");
  await click(".picker li button", "Goblet squat");
  await click("button", "Salva");
  await text("Pianifica o avvia");
  await text(programTitle);
  await click("[aria-label='Pianifica o avvia'] button", "Avvia ora");

  // 5 · Live Workout on a phone viewport: one set, reload, the session and the set are still there
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await waitFor("location.hash.includes('/allenamento/')", "Sessione non avviata");
  await text("In corso");
  await fill(labelled("Rip."), "10");
  await fill(labelled("Kg"), "24");
  await click("button", "Registra serie");
  await text("10 rip.");
  await waitFor("!!document.querySelector('.rest')", "Timer di recupero assente");
  await capture("body-live-mobile", 390, 844);
  await page("location.reload()");
  await text("10 rip.");
  await text("In corso");
  await click(".live__controls button", "Concludi");
  await click(".picker button", "Salva");
  await text("Allenamento salvato nello storico");

  // 6 · history: the logged load is shown as real data
  await desktop();
  await go("storico?esercizio=goblet-squat");
  await waitFor("location.hash.includes('vista=storico') && !!document.querySelector('.history')", "Storico non disponibile");
  await text("Carico massimo reale");
  await text("24 kg");
  await capture("body-history", 1366, 900);

  // 7 · a mission from the program: the proposed title survives a reload and the mission belongs to THE BODY
  await go("schede");
  await click("a", programTitle);
  await click("a", "Crea Missione");
  const proposed = `document.querySelector('.wms-title-input')?.value.includes(${q(programTitle)})`;
  await waitFor(proposed, "Titolo della missione non proposto");
  await page("location.reload()");
  await waitFor(proposed, "Titolo perso dopo il ricaricamento");
  await click(".wms-footer button[type=submit]");
  await waitFor(`[...document.querySelectorAll('.world-missions__item')].some((e) => e.textContent.includes(${q(programTitle)}))`, "Missione non presente fra quelle di THE BODY");

  // 8 · recovery: month-precision onset, a measurement; nothing is diagnosed or advanced automatically
  await go("recupero");
  await waitFor("document.querySelector('.body-world h1')?.textContent === 'Recupero'", "Recupero non disponibile");
  await click("button", "Nuovo episodio");
  await fill(labelled("Titolo"), injuryTitle);
  await fill(`[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Esordio — precisione'))?.querySelector('select')`, "month");
  await fill(`[...document.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Data')?.querySelector('input[type=month]')`, "2021-05");
  await click("form button", "Salva");
  await text(injuryTitle);
  await text("maggio 2021");
  await text("non fa diagnosi");
  await fill(labelled("Nome"), "Flessione ginocchio");
  await fill(labelled("Valore"), "110");
  await fill(labelled("Unità"), "°");
  await click("button", "Registra misura");
  await text("ultima 110 °");
  await capture("body-recovery", 1366, 900);

  console.log(`THE BODY: percorso browser completato (${noWebgl ? "senza WebGL" : "3D"}).`);
}, { disableWebgl: noWebgl });
