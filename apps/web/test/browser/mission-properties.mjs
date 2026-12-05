// Sprint 03.4.2 · Mission Properties: label, deadline / planning / duration, explicit parent auto-completion and
// dependencies edited in the Mission Architect of a subtask, saved, and still there after a reload.
// Runs only against a disposable database called "audit".
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit", "Serve un database temporaneo dedicato chiamato audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const suite = randomUUID().slice(0, 8);
async function api(path, method = "GET", body) {
  const response = await globalThis.fetch(new URL("/api" + path, testUrl), {
    method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(response.ok, method + " " + path + " " + response.status);
  return response.status === 204 ? undefined : response.json();
}

const root = await api("/tasks", "POST", { areaId: "musica", title: "Proprietà radice " + suite });
const sub = await api("/tasks", "POST", { areaId: "musica", parentId: root.id, title: "Proprietà sottotask " + suite });
const leafA = await api("/tasks", "POST", { areaId: "musica", parentId: sub.id, title: "Proprietà foglia A " + suite });
const leafB = await api("/tasks", "POST", { areaId: "musica", parentId: sub.id, title: "Proprietà foglia B " + suite });
const prereq = await api("/tasks", "POST", { areaId: "lavoro", title: "Proprietà prerequisito " + suite });
const waiting = await api("/tasks", "POST", { areaId: "lavoro", title: "Proprietà in attesa " + suite });
await api(`/tasks/${waiting.id}/dependencies/${sub.id}`, "PUT");

await withChrome("sprint-03-4-2", async ({ viewport, page, click, waitFor, capture, cdp }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const module = (name) => page("Array.from(document.querySelectorAll('.architect-nav button')).find(e=>e.textContent===" + q(name) + ").click()");
  const set = (selector, value) => page(`(()=>{const e=document.querySelector(${q(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});
    e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
  const save = async () => {
    await click(".architect-form button[type=submit]");
    await waitFor("[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Task salvato.')", "Salvataggio");
    await waitFor("!document.querySelector('.architect-form [role=status]')", "Bozza ancora aperta");
  };
  const editor = () => waitFor("document.querySelector('.architect-head h1')?.textContent===" + q(sub.title), "Editor del sottotask");
  const reload = async () => {
    await page("window.__beforeReload = true");
    await cdp("Page.reload", { ignoreCache: true });
    await waitFor("!window.__beforeReload && document.querySelectorAll('.architect-nav button').length === 7", "Pagina ricaricata");
    await editor();
  };
  const stored = () => api(`/tasks/${sub.id}`);
  await viewport(1280, 720);
  await route(`#/task/${sub.id}`);
  await editor();
  assert.equal(await page("document.querySelector('.architect-head p').textContent"), "MISSION ARCHITECT · SOTTOMISSIONE");

  // 1 · Etichetta nel modulo Identità, visibile nell'intestazione dopo il salvataggio e dopo la ricarica.
  await module("Identità");
  await click(".architect-essential:not([hidden]) summary");
  await set(".architect-form input[name=label]", "  Demo-Live  ");
  await save();
  await waitFor("document.querySelector('.architect-head__label')?.textContent==='Demo-Live'", "Etichetta nell'intestazione");
  await reload();
  assert.equal(await page("document.querySelector('.architect-form input[name=label]').value"), "Demo-Live");
  assert.equal((await stored()).label, "Demo-Live");

  // Legacy times seeded through the API remain exact even after editing and reloading.
  const dueAt = "2026-12-20T18:00:25.123Z";
  const startsAt = "2026-12-18T09:00:12.000Z";
  const endsAt = "2026-12-18T11:30:12.000Z";
  await api(`/tasks/${sub.id}`, "PATCH", { dueAt, startsAt, endsAt, actualMinutes: 45 });
  await reload();
  await module("Tempo");
  assert.equal(await page("!!document.querySelector('input[name=dueAt],input[name=startsAt],input[name=actualMinutes]')"), false);
  await set("input[name=estimatedMinutes]", "90");
  await click(".architect-time-action button");
  await waitFor("document.querySelector('.mission-page [role=status]')?.textContent.includes('Task salvato')", "Durata salvata");
  let task = await stored();
  assert.deepEqual([task.dueAt, task.startsAt, task.endsAt, task.estimatedMinutes, task.actualMinutes],
    [dueAt, startsAt, endsAt, 90, 45]);
  await page("document.querySelector('.architect-time-summary').scrollIntoView({block:'start'})");
  await capture("tempo", 1280, 720);

  await page("[...document.querySelectorAll('.architect-time-saved button')].find(e=>e.textContent==='Sostituisci scadenza').click()");
  await set("input[name=dueOn]", "2026-12-21");
  await page("document.querySelector('.architect-time-saved button').click()");
  await set("input[name=scheduledOn]", "2026-12-17");
  await click(".architect-time-action button");
  await waitFor("!document.querySelector('.architect-time-action [role=status]')", "Date salvate");
  task = await stored();
  assert.deepEqual([task.dueOn, task.dueAt, task.scheduledOn, task.startsAt, task.endsAt, task.estimatedMinutes, task.actualMinutes],
    ["2026-12-21", null, "2026-12-17", null, null, 90, 45]);

  // 3 · Completamento automatico: spento per impostazione predefinita, attivato esplicitamente sul sottotask.
  await reload();
  await module("Struttura");
  assert.equal(await page("document.querySelector('input[name=autoCompleteChildren]').checked"), false);
  await click(".architect-structure summary");
  await click("input[name=autoCompleteChildren]");
  await save();
  await reload();
  await module("Struttura");
  assert.equal(await page("document.querySelector('input[name=autoCompleteChildren]').checked"), true);
  assert.equal((await stored()).autoCompleteChildren, true);
  assert.equal((await api(`/tasks/${root.id}`)).autoCompleteChildren, false, "La radice non eredita la scelta");

  // 4 · Dipendenze: aggiunta, rifiuti visibili (sé stessa, ciclo diretto), rimozione; la bozza aperta resta salvabile.
  await module("Identità");
  await set(".architect-form input[name=label]", "Demo-Bozza");
  await module("Relazioni");
  await click(".architect-dependencies details:last-of-type > summary");
  await set(".architect-dependencies input[type=search]", suite);
  await waitFor("document.querySelectorAll('[aria-label=\"Risultati per i prerequisiti\"] li').length>=6", "Risultati della ricerca");
  const row = (title) => `[...document.querySelectorAll('[aria-label="Risultati per i prerequisiti"] li')].find(e=>e.textContent.includes(${q(title)}))`;
  assert.ok(await page(row(sub.title) + ".textContent.includes('è questa missione')"));
  assert.ok(await page(row(waiting.title) + ".textContent.includes('creerebbe un ciclo')"));
  await page(row(prereq.title) + ".querySelector('button').click()");
  await waitFor(`[...document.querySelectorAll('.architect-dependencies li a')].some(a=>a.textContent===${q(prereq.title)})`, "Prerequisito aggiunto");
  // Ciclo indiretto: prereq → waiting → sub, quindi sub non può dipendere da waiting né prereq da sub.
  await api(`/tasks/${prereq.id}/dependencies/${waiting.id}`, "PUT").then(() => assert.fail("Ciclo accettato"), () => {});
  await page("document.querySelector('.architect-dependencies').scrollIntoView({block:'start'})");
  await capture("dipendenze", 1280, 720);
  await module("Identità");
  assert.equal(await page("document.querySelector('.architect-form input[name=label]').value"), "Demo-Bozza", "Bozza conservata");
  await save();
  assert.equal(await page("!!document.querySelector('.architect-conflict')"), false, "Nessun conflitto dopo una dipendenza");
  await reload();
  await module("Relazioni");
  assert.deepEqual((await stored()).blocking.map((item) => item.id), [prereq.id]);
  await page(`[...document.querySelectorAll('.architect-dependencies li')].find(e=>e.textContent.includes(${q(prereq.title)})).querySelector('button').click()`);
  await waitFor("[...document.querySelectorAll('.architect-dependencies p')].some(e=>e.textContent==='Nessun prerequisito.')", "Prerequisito rimosso");
  await reload();
  assert.deepEqual((await stored()).blocking, []);

  // 5 · Il completamento automatico scatta solo per il sottotask che lo ha attivato.
  await api(`/tasks/${leafA.id}`, "PATCH", { status: "COMPLETED" });
  assert.equal((await stored()).status, "TODO");
  await api(`/tasks/${leafB.id}`, "PATCH", { status: "COMPLETED" });
  assert.equal((await stored()).status, "COMPLETED");
  assert.equal((await api(`/tasks/${root.id}`)).status, "TODO");
});

for (const id of [waiting.id, prereq.id, root.id]) await api(`/tasks/${id}?scope=branch`, "DELETE");
process.stdout.write("PASS: etichetta, scadenza, pianificazione, durata, completamento automatico e dipendenze di un sottotask, dopo salvataggio e ricarica; bozza conservata." + "\n");
