// Run against a dedicated, disposable audit database only. Screenshots stay in .local.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import console from "node:console";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL, URLSearchParams } from "node:url";
import { seedAcademy } from "./academy-fixtures.mjs";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit(?:_\w+)?$/u);
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const api = new URL("api", testUrl).href;
const base = "/world/academy";
const q = JSON.stringify;
const title = "Ripassare l’integrazione per parti";
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
async function request(path, body, method = body ? "POST" : "GET") {
  const response = await globalThis.fetch(api + path, { method, headers: body && { "content-type": "application/json" }, body: q(body) });
  const result = await response.text();
  assert.ok(response.ok, path + " " + result.slice(0, 300));
  return JSON.parse(result);
}
const ready = await request("/ready");
assert.equal(ready.environment, "test");
assert.equal(ready.database, db.pathname.slice(1));
const tasks = () => request("/tasks?areaId=universita&active=true");
const existing = (await tasks()).find((t) => t.title === title);

await withChrome("academy-review", async ({ cdp, page, capture, waitFor, press }) => {
  const reload = async () => {
    const start = await page("performance.timeOrigin");
    await cdp("Page.reload");
    await waitFor(`performance.timeOrigin !== ${start} && document.readyState === 'complete'`, "Ricarica incompleta");
  };
  const go = (path) => cdp("Page.navigate", { url: testUrl + "#/mondo/academy/" + path });
  const find = (selector, text = "") => `[...document.querySelectorAll(${q(selector)})].find(e=>!e.closest('[inert]') && e.textContent.includes(${q(text)}))`;
  const see = (selector, text) => waitFor("!!" + find(selector, text), selector + " " + (text ?? ""));
  async function click(selector, text) {
    await see(selector, text);
    await page(`(()=>{const e=${find(selector, text)};e.focus();e.click()})()`);
  }
  async function fill(selector, value) {
    await see(selector);
    await page(`(()=>{const e=${find(selector)};e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${q(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  }
  const size = (width) => cdp("Emulation.setDeviceMetricsOverride", { width, height: width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: width === 390 });
  const shots = async (name) => {
    for (const width of [1440, 390]) {
      await size(width);
      await delay(450);
      await waitFor("!document.querySelector('.book__turn .leaf')", "Sfoglio ancora in corso");
      assert.equal(await page("document.documentElement.scrollWidth <= innerWidth"), true, name + " overflow");
      if (name === "agenda" && width === 390) await page("document.querySelector('.agenda__item--exam').scrollIntoView({block:'center'});window.scrollTo(0,0)");
      assert.equal(await page("[...document.querySelectorAll('.page__sheet,.world-shell__bar ul')].every(e=>e.scrollWidth<=e.clientWidth+1)"), true, name + " contenuto tagliato a " + width);
      await capture(name + "-" + width, width, width === 390 ? 844 : 900);
    }
    await size(1440);
    console.log("Chrome", name);
  };
  await size(1440);
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await go("");
  await see(".cover__open");
  await shots("copertina");
  await click(".cover__open");
  await see(".reading-start");
  if (!(await request(base + "/overview")).subjects.length) {
    await see(".reading-start button", "Crea materia");
    await shots("vuoto");
  }
  const book = await seedAcademy(api + base);
  const subject = "/subjects/" + book.analysis;
  const topic = (await request(base + subject + "/topics")).items.find((t) => t.title === "Integrali");
  const exam = (await request(base + "/exams")).items.find((e) => e.subjectId === book.analysis);
  const sitting = exam.sittings.find((s) => s.onDate === today) ?? await request(base + "/exams/" + exam.id + "/sittings", { onDate: today, certainty: "provisional", location: "Aula 3" });
  await reload();
  await see(".resume-page");
  await shots("libro");
  const target = await page("document.querySelector('.resume-page').hash");
  await click(".resume-page");
  await waitFor("location.hash===" + q(target) + " && !!document.querySelector('.editor')", "Ripresa");
  await shots("ripresa");
  await page("history.back()");
  await see(".resume-page");
  await click(".world-shell__bar li a", "Materie");
  await see(".manage-list a", "Analisi");
  await shots("materie");
  await click(".manage-list a", "Analisi");
  await see(".subject-opening a", "Integrali");
  await see(".notebook a", "Biblioteca");
  await shots("materia");
  await click(".subject-tools a", "Biblioteca");
  await see(".spine a", "PDF");
  await shots("materiali");
  await click(".academy-tools a", "Torna alla materia");
  await see(".subject-opening a", "Integrali");
  await click(".subject-opening button", "Crea missione");
  await waitFor("document.querySelector('.wms-title-input')?.value.startsWith('Studiare Analisi')", "Titolo materia");
  await press("Escape", 27);
  await waitFor("!document.querySelector('.wms-sheet')", "Chiusura");
  await click(".subject-opening a", "Integrali");
  await see(".topic__tools button", "Crea missione");
  await shots("argomento");
  await click(".topic__tools button", "Crea missione");
  await see(".wms-sheet a", "Integrali");
  await fill(".wms-title-input", title);
  await shots("creazione");
  if (!existing) {
    assert.ok(!(await tasks()).some((t) => t.title === title), "Database in uso da un altro collaudo");
    await click(".wms-footer button[type=submit]");
  } else {
    await press("Escape", 27);
    await click(".topic__tools button", title);
  }
  await see(".wms-footer button", "Salva modifiche");
  await see(".wms-sheet a", "Integrali");
  const id = await page("new URLSearchParams(location.hash.split('?')[1]).get('task')");
  const mission = await request("/tasks/" + id);
  assert.equal(mission.topicId, topic.id);
  assert.equal(mission.areaId, "universita");
  assert.equal(mission.title, title);
  assert.equal(mission.priority, "MEDIUM");
  assert.equal((await tasks()).filter((t) => t.title === title).length, 1);
  await shots("scheda");
  await reload();
  await see(".wms-sheet a", "Integrali");
  await press("Escape", 27);
  await see(".topic__tools button", title);
  await click(".world-shell__bar li a", "Agenda");
  await see(".agenda__item--exam a", "Analisi");
  await shots("agenda");
  await see(".agenda__item--exam a", "Analisi");
  await click(".agenda__item--exam a", "Analisi");
  await see(".timeline", "Provvisoria");
  await shots("appello");
  if (!sitting.prepTaskId) {
    await click(".timeline summary", "Prepara un piano");
    await see(".timeline input[name=topicIds]");
    await page(`document.querySelectorAll('.timeline input[name=topicIds]').forEach(e=>e.checked=e.value===${q(topic.id)})`);
    await click(".timeline button[type=submit]");
  } else await click(".timeline button", "Missione di preparazione");
  await see(".wms-subtask-link", "Integrali");
  const planId = new URLSearchParams((await page("location.hash")).split("?")[1]).get("task");
  assert.equal((await request("/tasks/" + planId)).childCount, 1);
  await press("Escape", 27);
  await waitFor("!location.hash.includes('task=')", "Ritorno all’appello");
  await reload();
  await click(".timeline button", "Missione di preparazione");
  await see(".wms-subtask-link", "Integrali");
  assert.equal(await page("location.hash.endsWith(" + q(planId) + ")"), true);
  await press("Escape", 27);
  await waitFor("!location.hash.includes('task=')", "Ritorno all’appello dopo riapertura");
  await click(".agenda-tabs a", "Settimana");
  await see(".agenda__item--exam a", "Analisi");
  await shots("agenda-piano");
  if (new Date(today + "T12:00Z").getUTCDay() !== 1) {
    await click(".agenda__item--mission button", "Preparare");
    await see(".wms-subtask-link", "Integrali");
    assert.ok((await page("location.hash")).endsWith(planId));
    await press("Escape", 27);
    await waitFor("!location.hash.includes('task=')", "Ritorno alla settimana");
  }
  await click(".world-shell__bar li a", "Missioni");
  await see(".world-missions__title", title);
  await shots("missioni");
  const count = (await tasks()).length;
  assert.equal(await page("Number(document.querySelector('.world-missions__tabs span').textContent)"), count);
  await click(".world-missions__tabs button", "Completate");
  await waitFor("!document.querySelector('.world-missions__title')", "Filtro completate");
  await click(".world-missions__tabs button", "Tutte");
  await click(".world-missions__title", title);
  await see(".wms-sheet a", "Integrali");
  assert.ok((await page("location.hash")).endsWith(id));
  await press("Escape", 27);
  await waitFor("!document.querySelector('.wms-sheet')", "Chiusura scheda dalla lista");
  await click(".world-missions__head-links a");
  await see(".wms-title-input");
  await press("Escape", 27);
  await waitFor("!document.querySelector('.wms-sheet')", "Chiusura nuova missione");
  await cdp("Page.navigate", { url: testUrl + "#/" });
  await click(".reactor-toggle");
  await see(".cc-mission__chip[title*='Universit']");
  await click(".cc-mission__chip[title*='Universit']");
  await waitFor(`Number(document.querySelector(".cc-mission__chip[title*='Universit'] span")?.textContent)===${count}`, "Conteggio Mission Control");
  await click(`.cc-mission__task-item a[href$="${id}"]`, title);
  await see(`[data-projection="mission:${id}"]`, title);
  console.log("Mission Control", count);
  await checkJarvis(id);

  for (const world of ["body", "briefcase", "break", "mind", "cypher"]) {
    await cdp("Page.navigate", { url: testUrl + "#/mondo/" + world + "/missioni?task=new" });
    await see(`[data-wms-world="${world}"] .wms-title-input`);
    await press("Escape", 27);
    await waitFor("!document.querySelector('.wms-sheet')", "Chiusura in " + world);
  }
  console.log("Scheda condivisa · apertura e chiusura negli altri cinque mondi");

  await go("missioni");
  await see("[data-world-missions=academy]");
  const quick = "Rivedere la dimostrazione di Rolle";
  const detailed = "Preparare il formulario";
  if (!(await tasks()).some((t) => t.title === quick)) {
    await fill(".world-missions__quick input", quick);
    await click(".world-missions__quick button");
    await see(".world-missions__title", quick);
  }
  if (!(await tasks()).some((t) => t.title === detailed)) {
    await click(".world-missions__head-links a");
    await fill(".wms-title-input", detailed);
    await click(".wms-footer button[type=submit]");
    await see(".wms-footer button", "Salva modifiche");
    await press("Escape", 27);
    await see(".world-missions__title", detailed);
  }
  for (const name of [quick, detailed]) assert.equal((await tasks()).filter((t) => t.title === name && t.areaId === "universita").length, 1);
  console.log("Creazione rapida e con dettagli · Università");

  const long = "Metodi matematici per l’ingegneria dell’informazione, l’automazione e l’analisi dei sistemi dinamici";
  let subjectLong = (await request(base + "/overview")).subjects.find((s) => s.title === long);
  if (!subjectLong) subjectLong = await request(base + "/subjects", { title: long, kind: "subject" });
  await go("indice");
  await reload();
  await see(".manage-list a", long);
  await click(".manage-list a", long);
  await see(".subject-opening", long);
  await shots("titolo-lungo");
  assert.equal(await page("!!document.querySelector('.next-action')"), false);
  await go("segnalibri?capitolo=" + subjectLong.id);
  await see(".pt__title", long);
  await go("planner?settimana=2026-03-26");
  await see(".week", "23 mar");
  await click(".agenda-tabs a", "Orario");
  await see(".pt__title", "23 mar");
  await page("history.back()");
  await see(".week", "23 mar");
  await go("pagina/" + book.limitsPage);
  await see(".editor__read .katex");
  await click(".world-shell__bar li a", "Libro");
  await waitFor(`document.querySelector('.resume-page')?.hash.endsWith(${q(book.limitsPage)})`, "Ultima lettura diversa dall’ultima modifica");
  await click(".resume-page");
  await see(".editor__read .katex");
  await size(390);
  await see(".page--single .editor");
  await click(".editor__modes button", "Scrivi");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 480, deviceScaleFactor: 1, mobile: true });
  await see(".editor__write textarea");
  await page("const field=document.querySelector('.editor__write textarea');field.focus();field.scrollIntoView({block:'center'})");
  await cdp("Input.insertText", { text: "Nota sintetica. " });
  await waitFor("document.querySelector('.editor__status')?.textContent.startsWith('Salvato alle')", "Salvataggio da mobile");
  assert.ok(await page("document.activeElement.getBoundingClientRect().top < innerHeight && document.activeElement.getBoundingClientRect().bottom > 0"));
  await capture("scrittura-390", 390, 480);
  console.log("Titolo lungo, alias, ritorni, formule, scrittura con viewport ridotta");

  console.log("Mission ID", id, "Plan ID", planId);
});
async function checkJarvis(id) {
  const connection = await request("/ai/connections", { provider: "mock", label: "Academy " + randomUUID().slice(0, 8) });
  await request("/ai/connections/" + connection.id, { modes: { bilanciata: { model: "mock-bilanciato" } } }, "PATCH");
  const permissions = (permission, granted) => request("/ai/agent/permissions", { connectionId: connection.id, permission, granted }, "PUT");
  async function send(content) {
    const chat = await request("/ai/conversations", {});
    const response = await globalThis.fetch(api + "/ai/conversations/" + chat.id + "/messages", {
      method: "POST", headers: { "content-type": "application/json" },
      body: q({ content, idempotencyKey: randomUUID().replaceAll("-", ""), connectionId: connection.id }),
    });
    const text = await response.text();
    assert.ok(response.ok, text.slice(0, 300));
    return text.split("\n\n").filter(Boolean).map((chunk) => JSON.parse(chunk.split("\n").find((line) => line.startsWith("data: ")).slice(6)));
  }
  const ask = () => send("Quali missioni aperte ho in Università?");
  const answer = (events) => events.filter((event) => event.type === "delta").map((event) => event.text).join("");
  const found = await ask();
  assert.ok(answer(found).includes(title), answer(found));
  assert.ok(found.some((event) => event.type === "sources" && event.sources.some((ref) => ref.id === id)));
  for (const permission of ["read.missions", "share.missions"]) {
    await permissions(permission, false);
    try {
      const denied = await ask();
      assert.ok(denied.some((event) => event.tool === "missions.search" && event.status === "denied"));
      assert.ok(!answer(denied).includes(title));
    } finally { await permissions(permission, true); }
  }
  const pending = "Sintesi " + randomUUID().slice(0, 8);
  const proposed = await send("#mock:propose " + pending);
  const proposal = proposed.find((event) => event.type === "proposal")?.proposal;
  assert.equal(proposal?.status, "awaiting_confirmation");
  const copies = async () => (await request("/tasks?q=" + encodeURIComponent(pending))).filter((t) => t.title === pending).length;
  assert.equal(await copies(), 0);
  const confirm = { revision: proposal.revision, hash: proposal.hash, confirmationKey: randomUUID().replaceAll("-", "") };
  const path = "/ai/proposals/" + proposal.id + "/confirm";
  await request(path, confirm);
  await request(path, confirm);
  assert.equal(await copies(), 1);
  console.log("JARVIS · stessa fonte, lettura e condivisione negate separatamente, proposta e conferma idempotente");
}
