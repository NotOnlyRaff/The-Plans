// Sprint 03.4.3 · Recurrence & Data Integrity: the shared conflict panel on checklist, Mission Tree inline edits,
// dependencies, series rule and single occurrence; explicit keep/retire choice on a whole-series edit;
// explicit confirmation when auto-completion is switched on with every subtask already completed.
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
  assert.ok(response.ok, method + " " + path + " " + response.status + " " + await response.clone().text());
  return response.status === 204 ? undefined : response.json();
}
const rome = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" });
const today = rome.format(new Date());
const day = (offset) => { const value = new Date(`${today}T00:00:00Z`); value.setUTCDate(value.getUTCDate() + offset); return value.toISOString().slice(0, 10); };

const mission = await api("/tasks", "POST", { areaId: "lavoro", title: "Integrità missione " + suite });
const child = await api("/tasks", "POST", { areaId: "lavoro", parentId: mission.id, title: "Integrità figlio " + suite });
const item = { ...await api(`/tasks/${mission.id}/checklist`, "POST", { text: "Voce " + suite }), text: "Voce " + suite };
const other = await api("/tasks", "POST", { areaId: "lavoro", title: "Integrità prerequisito " + suite });
const third = await api("/tasks", "POST", { areaId: "lavoro", title: "Integrità terzo " + suite });
const series = await api("/tasks", "POST", { areaId: "lavoro", title: "Integrità serie " + suite });
await api(`/tasks/${series.id}/recurrence`, "PUT", { kind: "daily", anchorDate: day(-3), time: "08:00" });
await api(`/tasks/${series.id}/occurrences/${day(-2)}`, "PATCH", { status: "completed" });
await api(`/tasks/${series.id}/occurrences/${day(2)}`, "PATCH", { notes: "Spostata a mano " + suite });

await withChrome("sprint-03-4-3", async ({ viewport, page, click, waitFor, capture, cdp }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const module = (name) => page("Array.from(document.querySelectorAll('.architect-nav button')).find(e=>e.textContent===" + q(name) + ").click()");
  const set = (selector, value) => page(`(()=>{const e=document.querySelector(${q(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});
    e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
  const button = (text, scope = "document") => page(`[...${scope}.querySelectorAll('button')].find(b=>b.textContent===${q(text)}).click()`);
  const panel = (title) => waitFor(`[...document.querySelectorAll('.architect-conflict h2')].some(h=>h.textContent===${q(title)})`, "Pannello: " + title);
  const noPanel = () => waitFor("!document.querySelector('.architect-conflict')", "Pannello di conflitto ancora aperto");
  const editor = (title) => waitFor("document.querySelector('.architect-head h1')?.textContent===" + q(title), "Editor di " + title);
  const reload = async (title) => {
    await page("window.__beforeReload = true");
    await cdp("Page.reload", { ignoreCache: true });
    await waitFor("!window.__beforeReload && document.querySelectorAll('.architect-nav button').length === 7", "Pagina ricaricata");
    await editor(title);
  };
  await viewport(1280, 720);
  await route(`#/task/${mission.id}`);
  await editor(mission.title);

  // 1 · Checklist: the item changed elsewhere; ticking it opens the conflict panel, "apply anyway" keeps both changes.
  await module("Struttura");
  await click(".architect-checklist > summary");
  await waitFor(`[...document.querySelectorAll('label')].some(l=>l.textContent===${q(item.text)})`, "Voce in checklist");
  await api(`/tasks/${mission.id}/checklist/${item.id}`, "PATCH", { text: "Voce cambiata altrove " + suite });
  await page(`[...document.querySelectorAll('label')].find(l=>l.textContent===${q(item.text)}).querySelector('input').click()`);
  await panel("La voce della checklist è cambiata altrove");
  assert.ok(await page("document.querySelector('.architect-conflict').textContent.includes('Testo')"), "Campo cambiato elencato");
  let stored = await api(`/tasks/${mission.id}`);
  assert.equal(stored.checklist[0].completedAt, null, "Nulla scritto prima della scelta");
  await page("document.querySelector('.architect-conflict').scrollIntoView({block:'center'})");
  await capture("checklist-conflitto", 1280, 720);
  await button("Applica comunque la mia modifica");
  await noPanel();
  stored = await api(`/tasks/${mission.id}`);
  assert.ok(stored.checklist[0].completedAt, "Voce completata");
  assert.equal(stored.checklist[0].text, "Voce cambiata altrove " + suite, "Testo cambiato altrove conservato");

  // 2 · Mission Tree: inline priority on a subtask changed elsewhere. First "leave it", then "apply anyway".
  const treeRow = `[...document.querySelectorAll('.mission-tree__branch')].find(li=>li.querySelector('.mission-tree__title')?.textContent===${q(child.title)})`;
  await waitFor(treeRow + "!==undefined", "Figlio nel Mission Tree");
  await api(`/tasks/${child.id}`, "PATCH", { notes: "cambiato altrove" });
  await page(treeRow + ".querySelector('.mission-tree__more summary').click()");
  await waitFor(treeRow + ".querySelector('.mission-tree__more').open", "Menu del ramo");
  await page(`(()=>{const e=${treeRow}.querySelector('.mission-tree__more select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'HIGH');e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await panel(`«${child.title}» è cambiata mentre la modificavi`);
  assert.equal((await api(`/tasks/${child.id}`)).priority, "MEDIUM", "Nulla scritto prima della scelta");
  await button("Lascia stare e carica la versione attuale");
  await noPanel();
  assert.equal((await api(`/tasks/${child.id}`)).priority, "MEDIUM");
  await api(`/tasks/${child.id}`, "PATCH", { notes: "di nuovo altrove" });
  await waitFor(treeRow + "!==undefined && " + treeRow + ".querySelector('.mission-tree__more select')!==null", "Albero ricaricato");
  await page(`(()=>{const d=${treeRow}.querySelector('.mission-tree__more'); if(!d.open) d.querySelector('summary').click();})()`);
  await waitFor(treeRow + ".querySelector('.mission-tree__more').open", "Menu del ramo");
  await page(`(()=>{const e=${treeRow}.querySelector('.mission-tree__more select');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'LOW');e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await panel(`«${child.title}» è cambiata mentre la modificavi`);
  await button("Applica comunque la mia modifica");
  await noPanel();
  const childStored = await api(`/tasks/${child.id}`);
  assert.deepEqual([childStored.priority, childStored.notes], ["LOW", "di nuovo altrove"]);

  // 3 · Dependencies: a prerequisite added elsewhere; adding another opens the panel; same-hierarchy options are marked.
  await module("Relazioni");
  await api(`/tasks/${mission.id}/dependencies/${third.id}`, "PUT");
  await click(".architect-dependencies details:last-of-type > summary");
  await set(".architect-dependencies input[type=search]", suite);
  const result = (title) => `[...document.querySelectorAll('[aria-label="Risultati per i prerequisiti"] li')].find(e=>e.textContent.includes(${q(title)}))`;
  await waitFor(result(other.title) + "!==undefined", "Risultati della ricerca");
  assert.ok(await page(result(child.title) + ".textContent.includes('stessa gerarchia')"), "Sottotask indicato come non ammesso");
  await page(result(other.title) + ".querySelector('button').click()");
  await panel("Le dipendenze sono cambiate mentre le modificavi");
  assert.deepEqual((await api(`/tasks/${mission.id}`)).blocking.map((entry) => entry.id), [third.id], "Nulla scritto prima della scelta");
  await button("Applica comunque la mia modifica");
  await noPanel();
  assert.deepEqual((await api(`/tasks/${mission.id}`)).blocking.map((entry) => entry.id).sort(), [other.id, third.id].sort());

  // 4 · Whole-series edit with an explicit choice, then a rule changed elsewhere, then a single occurrence changed elsewhere.
  await route(`#/task/${series.id}`);
  await editor(series.title);
  await module("Tempo");
  await waitFor("!!document.querySelector('.task-recurrence input[name=interval]')", "Editor della regola");
  await set(".task-recurrence input[name=interval]", "2");
  await button("Salva modifiche");
  await panel("Occorrenze future modificate a mano");
  assert.equal(await page("[...document.querySelectorAll('.architect-conflict button')].find(b=>b.textContent.startsWith('Applica')).disabled"), true, "Serve una scelta esplicita");
  assert.equal((await api(`/tasks/${series.id}/recurrence`)).rule.interval, 1, "Nulla scritto prima della scelta");
  await page("document.querySelector('.architect-conflict').scrollIntoView({block:'center'})");
  await capture("serie-scelta", 1280, 720);
  await page("document.querySelector('.architect-conflict input[value=keep]').click()");
  await button("Applica la nuova regola con queste scelte");
  await noPanel();
  await waitFor("[...document.querySelectorAll('[role=status]')].some(e=>e.textContent.startsWith('Regola della serie salvata'))", "Regola salvata");
  let state = await api(`/tasks/${series.id}/recurrence`);
  assert.deepEqual([state.rule.interval, state.effectiveFrom], [2, today]);
  let list = (await api(`/tasks/${series.id}/occurrences?from=${day(-3)}&to=${day(4)}`)).occurrences;
  // Days before today keep the daily rule; from today every other day from the same anchor, plus the occurrence kept by choice.
  assert.deepEqual(list.map((entry) => entry.key), [day(-3), day(-2), day(-1), day(1), day(2), day(3)]);
  assert.equal(list.find((entry) => entry.key === day(-2)).status, "completed", "Storico completato conservato");
  assert.equal(list.find((entry) => entry.key === day(2)).notes, "Spostata a mano " + suite, "Occorrenza conservata per scelta");

  await api(`/tasks/${series.id}/recurrence`, "PUT", { kind: "daily", anchorDate: day(-3), interval: 2, time: "07:00" });
  await waitFor("!!document.querySelector('.task-recurrence input[name=end]')", "Editor della regola");
  await set(".task-recurrence input[name=end]", day(30));
  await button("Salva modifiche");
  await panel("La regola della serie è cambiata mentre la modificavi");
  assert.ok(await page("document.querySelector('.architect-conflict').textContent.includes('Ora')"), "Campo cambiato elencato");
  await button("Salva la mia regola sopra la nuova versione");
  await noPanel();
  await waitFor("[...document.querySelectorAll('[role=status]')].some(e=>e.textContent.startsWith('Regola della serie salvata'))", "Regola salvata sopra");
  state = await api(`/tasks/${series.id}/recurrence`);
  assert.equal(state.rule.endDate, day(30));

  await click(".task-recurrence__occurrences > summary");
  const label = "Completa occorrenza " + new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${day(1)}T00:00:00Z`));
  const occurrence = `[...document.querySelectorAll('.task-recurrence__item')].find(li=>li.querySelector('button[aria-label^="Completa occorrenza"]')?.getAttribute('aria-label')===${q(label)})`;
  await waitFor(occurrence + "!==undefined", "Occorrenza di domani");
  await api(`/tasks/${series.id}/occurrences/${day(1)}`, "PATCH", { notes: "nota altrove" });
  await page(occurrence + ".querySelector('button[aria-label^=\"Completa occorrenza\"]').click()");
  await waitFor("[...document.querySelectorAll('.architect-conflict h2')].some(h=>h.textContent.startsWith('L\\'occorrenza'))", "Pannello dell'occorrenza");
  await button("Applica comunque la mia modifica");
  await noPanel();
  list = (await api(`/tasks/${series.id}/occurrences?from=${day(1)}&to=${day(1)}`)).occurrences;
  assert.deepEqual([list[0].status, list[0].notes], ["completed", "nota altrove"]);

  // Disabling the series keeps both completed exceptions and generated past dates.
  await set("[name=repeatMode]", "none");
  await button("Salva modifiche");
  await waitFor("document.querySelector('.task-recurrence [role=status]')?.textContent.includes('disattivata')", "Ricorrenza disattivata");
  assert.equal((await api(`/tasks/${series.id}/recurrence`)).rule, null);
  list = (await api(`/tasks/${series.id}/occurrences?from=${day(-3)}&to=${day(4)}`)).occurrences;
  assert.ok(list.some((entry) => entry.key === day(-3)), "Giornata passata senza eccezione conservata");
  assert.equal(list.find((entry) => entry.key === day(-2)).status, "completed");
  assert.ok(!list.some((entry) => entry.key === day(3)), "Le occorrenze future ordinarie cessano");
  await set("[name=repeatMode]", "target");
  await set("[name=timesPerWeek]", "4");
  await set("[name=estimatedMinutes]", "25");
  await button("Salva modifiche");
  await waitFor("!document.querySelector('.architect-time-action [role=status]')", "Configurazione missione e frequenza salvate");
  state = await api(`/tasks/${series.id}/recurrence`);
  assert.deepEqual([state.rule.kind, state.rule.timesPerWeek], ["weekly-target", 4]);
  assert.equal((await api(`/tasks/${series.id}`)).estimatedMinutes, 25);
  list = (await api(`/tasks/${series.id}/occurrences?from=${day(-3)}&to=${day(4)}`)).occurrences;
  assert.equal(list.find((entry) => entry.key === day(-2)).status, "completed");

  // 5 · Auto-completion switched on with every subtask already completed: asked, never silent.
  // (the prerequisites added in step 3 are completed first: open prerequisites hold auto-completion back)
  for (const id of [child.id, other.id, third.id]) await api(`/tasks/${id}`, "PATCH", { status: "COMPLETED" });
  await route(`#/task/${mission.id}`);
  await editor(mission.title);
  await reload(mission.title);
  await module("Struttura");
  await click(".architect-structure summary");
  await click("input[name=autoCompleteChildren]");
  await click(".architect-form button[type=submit]");
  await waitFor("[...document.querySelectorAll('.architect-delete h2')].some(h=>h.textContent==='Tutti i sottotask sono già completati')", "Richiesta di conferma");
  assert.equal((await api(`/tasks/${mission.id}`)).status, "TODO", "Non completata senza conferma");
  await capture("conferma-completamento", 1280, 720);
  await button("Completa ora la missione");
  await waitFor("![...document.querySelectorAll('.architect-delete h2')].some(h=>h.textContent==='Tutti i sottotask sono già completati')", "Conferma chiusa");
  assert.equal((await api(`/tasks/${mission.id}`)).status, "COMPLETED");
});

for (const id of [mission.id, other.id, third.id, series.id]) await api(`/tasks/${id}?scope=branch`, "DELETE");
process.stdout.write("PASS: pannello di conflitto su checklist, Mission Tree, dipendenze, regola e occorrenza; scelta esplicita sulla serie; conferma del completamento automatico." + "\n");
