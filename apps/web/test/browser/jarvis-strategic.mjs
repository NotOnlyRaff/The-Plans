// Sprint 06.5 · JARVIS Strategic Intelligence in the browser, simulator only (no real AI) on a disposable "audit" database.
// Path: scenario → Guided Analysis (save, pause, reload, resume) → strategic proposal reviewed and applied in part →
// "Ask JARVIS" opens the one console on the analysis conversation in a strategic mode → Architect proposal with dependent
// selection → local Strategic Advisor → permissions with the strategic rows.
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit", "Serve un database temporaneo dedicato chiamato audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const suite = randomUUID().slice(0, 8);
const q = JSON.stringify;

await withChrome("sprint-06-5", async ({ page, waitFor, cdp, capture }) => {
  const find = (selector, text) => `[...document.querySelectorAll(${q(selector)})].find((e) => ${text === undefined ? "true" : `e.textContent.includes(${q(text)})`})`;
  const click = async (selector, text) => { await waitFor(`!!${find(selector, text)}`, `Manca ${selector} ${text ?? ""}`); await page(`${find(selector, text)}.click()`); };
  const setValue = (element, value) => `(()=>{const e=${element};const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${q(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`;
  const fill = async (selector, value) => { await waitFor(`!!document.querySelector(${q(selector)})`, "Manca " + selector); await page(setValue(`document.querySelector(${q(selector)})`, value)); };
  const text = (expected) => waitFor(`document.body.innerText.includes(${q(expected)})`, "Testo atteso: " + expected);
  const api = (path, init) => page(`fetch('/api${path}', ${init ? q(init) : "{}"}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`, true);
  const json = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: testUrl + "#/strategy?section=scenarios" });
  await waitFor("!!document.querySelector('.strat-room')", "Strategic Room non disponibile");
  await page("window.confirm = () => true");

  // synthetic data: one goal and a saved scenario that reschedules it
  const goalTitle = "Obiettivo guidato " + suite;
  const goal = await api("/strategic/goals", json("POST", { title: goalTitle, status: "ACTIVE", targetDate: null, areaIds: [] }));
  assert.equal(goal.status, 201);
  const scenario = await api("/strategic/records", json("POST", { kind: "scenario", title: "Scenario guidato " + suite,
    data: { from: "2043-06-01", to: "2043-06-10", strategicStudy: { changes: [{ kind: "reschedule", id: goal.body.id, targetDate: "2044-02-29" }, { kind: "suspend", id: goal.body.id }], links: [] } } }));
  assert.equal(scenario.status, 201, JSON.stringify(scenario.body));

  // A · Guided Analysis: third mode of the Scenario Lab
  await page("location.reload()");
  await waitFor("!!document.querySelector('.strat-room')", "Ricarica non riuscita");
  await page("window.confirm = () => true");
  await click("button", "Analisi guidata");
  await click("button", "Nuova analisi guidata");
  await fill(".strat-guided input[maxlength='160']", "Analisi " + suite);
  await fill(".strat-guided textarea", "Conviene rimandare l'obiettivo?");
  await click(".strat-guided button", "Aggiungi alternativa");
  await waitFor(`!!${find(".strat-guided option", "Scenario guidato " + suite)}`, "Scenario non selezionabile");
  const option = await page(`${find(".strat-guided option", "Scenario guidato " + suite)}.value`);
  await page(setValue(`[...document.querySelectorAll(".strat-guided select")].find((e) => e.getAttribute("aria-label")?.startsWith("Scenario dell"))`, option));
  await fill("input[aria-label='Nuova informazione']", "Esame a giugno");
  await click(".strat-guided button", "Aggiungi");
  await click(".strat-guided button", "Salva");
  await text("Analisi salvata.");
  await click(".strat-guided button", "Metti in pausa");
  await text("Analisi messa in pausa");
  await page("location.reload()");
  await waitFor("!!document.querySelector('.strat-room')", "Ricarica non riuscita");
  await page("window.confirm = () => true");
  await click("nav[aria-label='Pianificazione strategica'] button", "Scenario Lab");
  await click("button", "Analisi guidata");
  await text("Analisi " + suite);
  await text("In pausa");
  await click(".strat-list li button", "Riprendi");
  await text("Esame a giugno");
  await click(".strat-guided button", "Riprendi");
  await text("Analisi salvata.");

  // B · apply part of the scenario through a strategic proposal
  await click(".strat-guided button", "Proponi l'applicazione");
  await waitFor("!!document.querySelector('[data-testid=strategy-proposal]')", "Proposta strategica non mostrata");
  await text("Prima:");
  const boxes = await page("document.querySelectorAll('[data-testid=strategy-proposal] input[type=checkbox]').length");
  assert.equal(boxes, 1, "Lo scenario deve produrre una sola modifica dell'obiettivo");
  await click("[data-testid=strategy-proposal] button", "Applica tutto");
  await text("Applicata");
  const after = (await api("/strategic/horizon")).body.entities.find((row) => row.id === goal.body.id);
  assert.equal(after.status, "PAUSED");
  assert.equal(after.targetDate, "2044-02-29");

  // C · "Ask JARVIS": the one console opens on the analysis conversation in the chosen mode
  const connection = await api("/ai/connections", json("POST", { provider: "mock", label: "Strategico " + suite }));
  assert.equal(connection.status, 201);
  await api(`/ai/connections/${connection.body.id}`, json("PATCH", { modes: { bilanciata: { model: "mock-bilanciato" } } }));
  await api(`/ai/connections/${connection.body.id}/activate`, json("POST", {}));
  await click(".strat-guided button", "Chiedi a JARVIS");
  await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Command Center non aperto");
  await waitFor("document.querySelector('[data-projection=jarvis]')?.dataset.active === 'true'", "Console JARVIS non aperta");
  await waitFor("document.querySelector('#jarvis-ai-input')?.value.includes('Analisi guidata')", "Bozza dell'analisi non preparata");
  await waitFor("[...document.querySelectorAll('.jv-ai__controls select')].some((e) => e.value === 'advisor')", "Modalità strategica non impostata");
  const analysis = (await api("/strategic/records?kind=analysis")).body.items.find((row) => row.title === "Analisi " + suite);
  assert.ok(analysis.data.conversationId, "Conversazione non collegata all'analisi");

  // D · Architect: proposal with dependent selection
  await page(setValue("[...document.querySelectorAll('.jv-ai__controls select')].find((e) => [...e.options].some((o) => o.value === 'architect'))", "architect"));
  await fill("#jarvis-ai-input", "#mock:strategic-propose Traguardo " + suite);
  await page("document.querySelector('.jv-ai__composer').requestSubmit()");
  await waitFor("!!document.querySelector('.jv-agent')", "Proposte non mostrate");
  await page("document.querySelector('.jv-agent').open = true");
  await waitFor(`!!${find(".jv-agent__proposals > li", "Proposta strategica simulata: Traguardo " + suite)}`, "Proposta Architect assente");
  const item = find(".jv-agent__proposals > li", "Proposta strategica simulata: Traguardo " + suite);
  // unchecking the first goal also unchecks the relation that depends on it
  await page(`${item}.querySelectorAll('input[type=checkbox]')[0].click()`);
  await waitFor(`!${item}.querySelectorAll('input[type=checkbox]')[2].checked`, "La dipendenza non è stata esclusa");
  await waitFor(`${item}.innerText.includes('Applica la selezione (1/3)')`, "Selezione parziale non mostrata");
  await capture("architect-proposal", 1280, 900);
  await page(`[...${item}.querySelectorAll('button')].find((b) => b.textContent.includes('Applica la selezione')).click()`);
  await waitFor(`${find(".jv-agent__proposals > li", "Proposta strategica simulata: Traguardo " + suite)}?.innerText.includes('Applicata')`, "Proposta non applicata");
  const goals = (await api("/strategic/horizon")).body.entities.map((row) => row.title);
  assert.ok(goals.includes("Traguardo " + suite + " · supporto") && !goals.includes("Traguardo " + suite), "Selezione parziale non rispettata");

  // E · local Strategic Advisor and permissions
  await click(".jv-ai__tabs button", "Strategia");
  await click(".jv-strategic button", "Analizza");
  await waitFor("!!document.querySelector('.jv-strategic__findings li')", "Nessun risultato del consulente");
  await waitFor("!!document.querySelector('.jv-strategic__findings li[data-basis=fact]')", "Nessun fatto distinto");
  await click(".jv-ai__tabs button", "Autorizzazioni");
  await text("solo in modalità Architect");
  await text("I dati economici restano economici");
  await capture("advisor", 1280, 900);
  await api(`/ai/connections/${connection.body.id}`, json("DELETE"));
  console.log("jarvis-strategic: OK");
});
