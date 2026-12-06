// Sprint 06.4 · Strategic Life Management: from a goal to a strategic review with an adaptive condition.
// Path: goal → quantitative indicator → season with a re-evaluation condition → adaptive review plan →
// persistent signal after reload → review completed with a frozen snapshot → Command Center projections.
// Runs only against a disposable database called "audit".
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit", "Serve un database temporaneo dedicato chiamato audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const suite = randomUUID().slice(0, 8);
const goalTitle = "Obiettivo vita " + suite;
const q = JSON.stringify;
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
const shift = (days) => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);

await withChrome("sprint-06-4", async ({ page, waitFor, cdp, capture }) => {
  const root = "document";
  const find = (selector, text) => `[...${root}.querySelectorAll(${q(selector)})].find((e) => ${text === undefined ? "true" : `e.textContent.includes(${q(text)})`})`;
  const click = async (selector, text) => { await waitFor(`!!${find(selector, text)}`, `Manca ${selector} ${text ?? ""}`); await page(`${find(selector, text)}.click()`); };
  const fill = async (selector, value) => {
    await waitFor(`!!document.querySelector(${q(selector)})`, "Manca " + selector);
    await page(`(()=>{const e=document.querySelector(${q(selector)});const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${q(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  };
  const text = (expected) => waitFor(`document.body.innerText.toLowerCase().includes(${q(expected.toLowerCase())})`, "Testo atteso: " + expected);

  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: testUrl + "#/strategy?section=horizon" });
  await waitFor("!!document.querySelector('.strat-room')", "Strategic Room non disponibile");

  // 1 · goal
  await click("button", "Nuovo obiettivo");
  await fill("input[name=title]", goalTitle);
  await fill("input[name=date]", shift(60));
  await click("button", "Salva obiettivo");
  await text(goalTitle);
  await click(".strat-detail button", "Sospendi");
  await text("Sospeso");
  await click(".strat-detail button", "Riattiva");
  await click(".strat-detail button", "Storico");
  await text("Sospeso");
  await text("Riattivato");

  // 2 · indicator (quantitative, current value already at the threshold)
  await click("summary", "Indicatori");
  await click("button", "Aggiungi indicatore");
  await fill("form input[name=title]", "Ore dedicate " + suite);
  await fill("form input[name=initial]", "0");
  await fill("form input[name=current]", "6");
  await fill("form input[name=target]", "20");
  await fill("form input[name=unit]", "ore");
  await page(`${find("form button", "Aggiungi indicatore")}.click()`);
  await text("0 → 6 / 20 ore");
  await text("Dato effettivo");
  await text("mancano 14 ore");

  // 3 · season with a structured re-evaluation condition
  await click("nav[aria-label='Pianificazione strategica'] button", "Stagioni");
  await click("button", "Nuova stagione");
  await fill("form input[name=title]", "Stagione " + suite);
  await fill("form input[name=from]", shift(-1));
  await fill("form input[name=to]", shift(30));
  await click("form button", "Aggiungi condizione");
  await fill(".strat-condition select:nth-of-type(1)", "indicator");
  await waitFor(`!!${find(".strat-condition option", "Ore dedicate " + suite)}`, "Indicatore non selezionabile");
  const option = await page(`${find(".strat-condition option", "Ore dedicate " + suite)}.value`);
  await fill(".strat-condition label:nth-of-type(3) select", option);
  await fill(".strat-condition input[aria-label], .strat-condition input[type=number]", "5");
  await page(`(()=>{const e=${find(".strat-condition label", "Titolo")}.querySelector('input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Ore sufficienti');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click("form button", "Salva stagione");
  await text("Stagione " + suite);
  await text("In corso");
  await click("summary", "Situazione");
  await text("Rivalutazione");
  await text("Ore sufficienti");

  // 4 · adaptive review plan
  await click("nav[aria-label='Pianificazione strategica'] button", "Revisioni");
  await click("button", "Nuovo piano");
  await fill("form input[name=title]", "Piano " + suite);
  await fill("form input[name=anchor]", shift(400));
  await page(`(()=>{const e=document.querySelector('form input[name=periodic]');if(e.checked)e.click();})()`);
  await page(`(()=>{const e=document.querySelector('form input[name=adaptive]');if(!e.checked)e.click();})()`);
  await click("form button", "Salva piano");
  await text("non periodica");
  await text("adattiva");

  // 5 · the signal exists, survives a reload, and can be postponed state-fully
  await page("location.reload()");
  await waitFor("!!document.querySelector('.strat-room')", "Ricarica non riuscita");
  await click("nav[aria-label='Pianificazione strategica'] button", "Revisioni");
  await text("Ore sufficienti");
  const signals = await page(`fetch('/api/strategic/signals').then((r) => r.json())`, true);
  assert.ok(signals.items.some((row) => row.reason.includes("Stagione " + suite) && row.status === "open"), "Segnale adattivo mancante");

  // 6 · review from the signal, completed and frozen
  await waitFor(`!!${find(".strat-signal", "Stagione " + suite)}`, "Segnale della stagione mancante");
  await page(`[...${find(".strat-signal", "Stagione " + suite)}.querySelectorAll("button")].find((b) => b.textContent.includes("Avvia revisione")).click()`);
  await text("Revisione in corso");
  await text("Ore dedicate " + suite);
  await fill("textarea[name=observations]", "Osservo che le ore sono in linea.");
  await click("form button", "Concludi e congela");
  try { await text("Conclusa"); } catch (e) { console.log((await page("document.body.innerText")).slice(0, 2500)); throw e; }
  // the frozen snapshot is inside a collapsed section; it is asserted through the API below
  let frozen;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    frozen = await page(`fetch('/api/strategic/records?kind=review').then((r) => r.json())`, true);
    if (frozen.items.some((row) => row.data.snapshot?.goals.some((goal) => goal.title === goalTitle))) break;
    await delay(250);
  }
  const review = frozen.items.find((row) => row.data.observations === "Osservo che le ore sono in linea." && row.data.snapshot?.goals.some((goal) => goal.title === goalTitle));
  assert.ok(review, "Revisione non salvata");
  assert.equal(review.data.origin, "adaptive");
  assert.ok(review.data.snapshot.goals.some((row) => row.title === goalTitle));

  // the goal changes afterwards: the frozen review does not
  const goal = (await page(`fetch('/api/strategic/horizon').then((r) => r.json())`, true)).entities.find((row) => row.title === goalTitle);
  await page(`fetch('/api/strategic/goals/${goal.id}', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: ${q(goalTitle + " (rinominato)")}, targetDate: null, status: 'COMPLETED', areaIds: [], revision: ${q(goal.revision)}, reason: 'Esito', direction: false }) }).then((r) => r.status)`, true);
  const again = (await page(`fetch('/api/strategic/records/${review.id}').then((r) => r.json())`, true));
  assert.ok(again.data.snapshot.goals.some((row) => row.title === goalTitle && row.status !== "COMPLETED"), "La fotografia è stata riscritta");
  const afterSignals = await page(`fetch('/api/strategic/signals/evaluate', { method: 'POST' }).then((r) => r.json())`, true);
  assert.ok(!afterSignals.open.some((row) => row.reason.includes("Stagione " + suite)), "Il segnale doveva risultare gestito");

  // 7 · Command Center: the same surfaces as projections
  await cdp("Page.navigate", { url: testUrl });
  await waitFor("!!document.querySelector('.deep-space')", "Home non disponibile");
  await click("button, a", "Apri reattore");
  await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Centro operativo non aperto");
  await waitFor("!!document.querySelector('.cc-strategy-dock')", "Dock strategico mancante");
  for (const [id, expected] of [["horizon", "Life Horizon"], ["indicators", "Indicatori"], ["seasons", "Stagioni"], ["reviews", "Revisioni"], ["scenarios", "Scenario Lab"], ["decision-lab", "Decision Lab"], ["economic", "Economic"]]) {
    await page(`document.querySelector('[data-dock-module=${q(id)}]').click()`);
    await waitFor(`document.querySelector('[data-projection=${q(id)}]')?.dataset.active === 'true'`, "Proiezione non attiva: " + id);
    try { await waitFor(`document.querySelector('[data-projection=${q(id)}]').innerText.toLowerCase().includes(${q(expected.toLowerCase())})`, "Contenuto non caricato: " + id); } catch (e) { await capture("fail", 1280, 900); console.log(await page(`document.querySelector('[data-projection=${q(id)}]').outerHTML.slice(0, 1500)`)); throw e; }
  }
  await waitFor("!!document.querySelector('[data-projection=indicators]').innerText.toLowerCase().includes('ore dedicate " + suite + "')", "Indicatore non visibile nella proiezione");
  await capture("projections", 1280, 900);
  console.log("strategic-life: OK");
});
