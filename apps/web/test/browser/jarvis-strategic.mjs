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
  await waitFor("document.querySelector('[data-projection=chat]')?.dataset.active === 'true'", "Chat JARVIS non aperta");
  await waitFor("document.querySelector('#jarvis-ai-input')?.value.includes('Analisi guidata')", "Bozza dell'analisi non preparata");
  await waitFor("[...document.querySelectorAll('.jv-chat__more select')].some((e) => e.value === 'advisor')", "Modalità strategica non impostata");
  const analysis = (await api("/strategic/records?kind=analysis")).body.items.find((row) => row.title === "Analisi " + suite);
  assert.ok(analysis.data.conversationId, "Conversazione non collegata all'analisi");

  // D · Architect: proposal with dependent selection
  await page(setValue("[...document.querySelectorAll('.jv-chat__more select')].find((e) => [...e.options].some((o) => o.value === 'architect'))", "architect"));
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
  // Rifinitura del Reattore · gli strumenti stanno nella tab JARVIS (Connessioni → Strumenti), non più in una fila di tab.
  await page("document.querySelector('[data-dock-module=jarvis]').click()");
  await click(".jv-conn .jv-menu__panel button", "Consulenza strategica");
  await click(".jv-strategic button", "Analizza");
  await waitFor("!!document.querySelector('.jv-strategic__findings li')", "Nessun risultato del consulente");
  await waitFor("!!document.querySelector('.jv-strategic__findings li[data-basis=fact]')", "Nessun fatto distinto");
  await click(".jv-conn__toolbar button", "Connessioni");
  await click(".jv-conn .jv-menu__panel button", "Autorizzazioni");
  await text("solo in modalità Architect");
  await text("I dati economici restano economici");
  await capture("advisor", 1280, 900);

  // Repeat the data checks after a browser reload, using the same API as the visible console.
  await page("location.reload()");
  await waitFor("!!document.querySelector('.site-brand')", "Ricarica dopo applicazione non riuscita");
  await cdp("Page.navigate", { url: testUrl + "#/strategy?section=scenarios" });
  await waitFor("!!document.querySelector('.strat-room')", "Ricarica dopo applicazione non riuscita");
  assert.ok((await api("/strategic/horizon")).body.entities.some((row) => row.title === "Traguardo " + suite + " · supporto"));

  const from = "2043-06-01", to = "2043-06-10";
  for (const [label, opening] of [["A", 80000], ["B", 40000]]) {
    const saved = await api("/strategic/records", json("POST", { kind: "scenario", title: `Confronto ${suite} ${label}`, data: { from, to,
      temporalStudy: { mode: "macro", grouping: "day", selection: { calendar: false, preferences: false, recurrences: false }, allocations: [], constraints: [], changes: [] },
      economicStudy: { mode: "macro", grouping: "day", selection: { ledger: false, positions: false, accountIds: [] }, opening, changes: [], debts: [], links: [] },
    } }));
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
  }
  await click("nav[aria-label='Pianificazione strategica'] button", "Orizzonte");
  await click("nav[aria-label='Pianificazione strategica'] button", "Scenario Lab");
  for (const label of ["A", "B"]) {
    const card = find(".strat-list > li", `Confronto ${suite} ${label}`);
    await waitFor(`!!${card}`, "Scenario di confronto assente");
    await page(`[...${card}.querySelectorAll('button')].find((b) => b.textContent==='Confronta').click()`);
  }
  await text("Confronto economico");
  await text("Confronto temporale");
  await click("nav[aria-label='Pianificazione strategica'] button", "Decision Lab");
  await click("button", "Nuovo dossier o analisi");
  await page(setValue(`${find("label", "Titolo del dossier")}.querySelector('input')`, "Dossier " + suite));
  for (const [index, label] of ["A", "B"].entries()) {
    await click("button", "Aggiungi alternativa");
    const alternative = `document.querySelectorAll('.decision-item')[${index}]`;
    await page(setValue(`${alternative}.querySelector('input')`, "Alternativa " + label));
    const select = `${alternative}.querySelector('select')`;
    const option = `[...${select}.options].find((o)=>o.textContent.includes(${q(`Confronto ${suite} ${label}`)}))`;
    await waitFor(`!!${option}`, "Scenario del dossier assente");
    await page(setValue(select, await page(`${option}.value`)));
  }
  await click("button", "Salva dossier");
  await text("Dossier salvato.");
  await page("location.reload()");
  await waitFor("!!document.querySelector('.strat-room')", "Ricarica del dossier non riuscita");
  await click("nav[aria-label='Pianificazione strategica'] button", "Decision Lab");
  await text("Dossier " + suite);
  const dossier = find(".strat-list > li", "Dossier " + suite);
  await page(`${dossier}.querySelector('summary').click()`);
  await text("Minimo 800 EUR");
  await text("Minimo 400 EUR");
  await capture("decision-dossier", 1280, 900);

  // Revoke a read permission and check the same local Advisor endpoint used by the console.
  try {
    assert.equal((await api("/ai/agent/permissions", json("PUT", { permission: "read.economy", granted: false }))).status, 200);
    const denied = await api(`/ai/strategic/advisor?mode=advisor&dimensions=economy&from=${from}&to=${to}`);
    assert.equal(denied.status, 200);
    assert.ok(denied.body.denied.some((item) => item.includes("read.economy")));
    assert.equal(denied.body.findings.length, 0);
  } finally { await api("/ai/agent/permissions", json("PUT", { permission: "read.economy", granted: true })); }

  const current = await api("/ai/strategic/proposals", json("POST", { title: "Fotografia " + suite, scenario: { id: scenario.body.id, version: 1 } }));
  assert.equal(current.status, 201, JSON.stringify(current.body));
  assert.equal((await api(`/strategic/records/${scenario.body.id}`, json("PATCH", { title: "Nuova versione " + suite, version: 1 }))).status, 200);
  const pinned = current.body.proposal;
  const obsolete = await api(`/ai/proposals/${pinned.id}/confirm`, json("POST", { revision: pinned.revision, hash: pinned.hash, confirmationKey: randomUUID() }));
  assert.equal(obsolete.status, 409);
  assert.equal(obsolete.body.code, "proposal_stale");
  assert.equal((await api(`/ai/proposals/${pinned.id}`)).body.status, "failed");
  await api(`/ai/connections/${connection.body.id}`, json("DELETE"));
  console.log("jarvis-strategic: OK");
});
