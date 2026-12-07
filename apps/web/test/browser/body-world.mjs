// Sprint 07 · THE BODY: the main paths of the world in a real browser, with synthetic data only.
// Path: portal → anatomy (search, 3D or 2D, knee schematic, card) → exercise atlas → Workout Architect (new program,
// one exercise) → plan and start → Live Workout on a phone viewport (set logged, reload keeps the session) → complete →
// history → recovery (episode with a month-precision date, measurement) → coverage. 3D runs on SwiftShader when available.
// THE_PLAN_BODY_NO_WEBGL=1 repeats the path with WebGL disabled: the 2D atlas must take over.
// Runs only against a disposable database called "audit".
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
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

  // 1 · portal (a live session left by an earlier manual run would block «Avvia ora»: one live session at a time)
  await desktop();
  await go("");
  await page(`(async()=>{const r=await fetch('/api/world/body/sessions/live');const j=r.ok?await r.json():null;const live=j?.session??j;
    if(live?.id) await fetch('/api/world/body/sessions/'+live.id+'/transition',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'abandon'})});return true;})()`, true);
  await text("Know your body. Train with purpose. Recover with patience.");
  await waitFor("document.querySelectorAll('.portal svg path').length > 100", "Atlante del portale non disegnato");
  await capture("body-portal", 1366, 900);

  // 2 · anatomy: search → card; the knee shows the schematic for structures missing from the 3D model
  await go("anatomia");
  await fill("document.querySelector('.anatomy__search input')", "medio gluteo");
  await click(".anatomy__results button", "Medio gluteo");
  await text("Faccia laterale del grande trocantere");
  await waitFor("location.hash.includes('s=gluteus-medius')", "La selezione non è nell'indirizzo");
  await waitFor("!!document.querySelector('.body3d canvas, svg.body2d')", "Né modello 3D né atlante 2D");
  const renderer = await page("document.querySelector('.body3d canvas') ? '3d' : '2d'");
  console.log("Renderer anatomico:", renderer);
  await capture("body-anatomy-gluteus", 1366, 900);
  await click("button", "Approfondisci");
  await click(".anatomy__trail button", "Corpo");
  await click(".anatomy__children button", "Ginocchio");
  await waitFor("!!document.querySelector('.knee-schematic')", "Schema del ginocchio assente");
  await page("document.querySelector('.knee-schematic path[aria-label^=\"Legamento crociato anteriore\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  await text("non presente nel modello 3D");
  await click("button", "2D");
  await waitFor("!!document.querySelector('svg.body2d') && !document.querySelector('.body3d canvas')", "Atlante 2D non disponibile o modello 3D non rilasciato");

  // 3 · exercise atlas: filter, card with variants by name and the gap stated (no invented image)
  await go("esercizi");
  await waitFor("!!document.querySelector('.atlas .exercise-tile')", "Atlante esercizi non disponibile");
  await fill("document.querySelector('.atlas input[type=search]')", "squat con bilanciere");
  await waitFor("document.querySelectorAll('.atlas .exercise-tile').length === 1", "Filtro non applicato");
  await click(".atlas .exercise-tile", "Squat con bilanciere");
  await text("Più facile");
  await text("Goblet squat");
  await text("Nessuna immagine");

  // 4 · Workout Architect: a new weekly program with one catalog exercise
  await go("schede/nuovo");
  await text("Nuova scheda");
  await fill(labelled("Titolo"), programTitle);
  await click("button", "+ Esercizio");
  await fill("document.querySelector('.picker input[type=search]')", "goblet");
  await click(".picker li button", "Goblet squat");
  await click("button", "Salva");
  await text("Pianifica o avvia");
  await text(programTitle);
  await click(".plan-box button", "Avvia ora");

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
  await waitFor("!!document.querySelector('.history')", "Storico non disponibile");
  await text("Carico massimo reale");
  await text("24 kg");
  await capture("body-history", 1366, 900);

  // 7 · recovery: month-precision onset, a measurement; nothing is diagnosed or advanced automatically
  await go("recupero");
  await text("Infortuni e recupero");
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

  // 8 · coverage matrix with explicit gaps
  await go("esercizi?vista=copertura");
  await text("Una riga a zero è una lacuna dichiarata");
  console.log("THE BODY: percorso browser completato (" + renderer + ").");
}, { disableWebgl: process.env.THE_PLAN_BODY_NO_WEBGL === "1" });
