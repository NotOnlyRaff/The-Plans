import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const { Pool } = createRequire(new URL("../../../api/package.json", import.meta.url))("pg");
const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit", "Serve un database temporaneo dedicato chiamato audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const pool = new Pool({ connectionString: db.href });
const suite = randomUUID().slice(0, 8);
async function api(path, method = "GET", body) {
  const response = await globalThis.fetch(new URL("/api" + path, testUrl), {
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  assert.ok(response.ok, method + " " + path + " " + response.status);
  return response.json();
}

// Verify the frontend proxy points at this exact disposable database before any browser write.
const root = (await pool.query("insert into the_plan.tasks(title,area_id) values ($1,'rap') returning id,title", ["Ramo " + suite])).rows[0];
assert.equal((await api("/tasks/" + root.id)).title, root.title);
const children = (await pool.query(`insert into the_plan.tasks(title,parent_id,area_id,sort_order)
  select 'Figlio ' || n || ' ' || $1::text,$2,'rap',n from generate_series(1,256) as n returning id,title,sort_order`, [suite, root.id])).rows;
await pool.query(`insert into the_plan.tasks(title,area_id) select 'Altra ' || n || ' ' || $1::text,'rap' from generate_series(1,60) as n`, [suite]);
const late = children.find((item) => item.sort_order === 256);
const deep = await api("/tasks", "POST", { areaId: "musica", title: "Gerarchia " + suite });
let parent = deep.id;
for (let level = 2; level <= 12; level++) {
  parent = (await api("/tasks", "POST", { areaId: "musica", parentId: parent, title: "Sessione di studio al livello " + level })).id;
}
const relation = {};
for (const [collection, field] of [["projects", "projectId"], ["goals", "goalId"], ["topics", "topicId"], ["resources", "resourceId"]]) {
  relation[field] = (await api("/worlds/rap/" + collection, "POST", { title: "Collegamento " + suite })).id;
}
const { resourceId, ...links } = relation;
const editing = await api("/tasks", "POST", { areaId: "rap", title: "Prova editor " + suite, parentId: late.id, ...links, resourceIds: [resourceId] });
await pool.end();

await withChrome("sprint-03-3", async ({ viewport, page, click, waitFor, capture, cdp }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const module = (name) => page("Array.from(document.querySelectorAll('.architect-nav button')).find(e=>e.textContent===" + q(name) + ").click()");
  const set = (selector, value) => page(`(()=>{const e=document.querySelector(${q(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});
    e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))})()`);
  const decision = async (choice) => {
    await waitFor("!!document.querySelector('.draft-dialog[open]')", "Scelta bozza mancante");
    await click('.draft-dialog button[value="' + choice + '"]');
    await waitFor("!document.querySelector('.draft-dialog')", "Scelta non applicata");
  };
  const editor = (title) => waitFor("document.querySelector('.architect-head h1')?.textContent===" + q(title), "Editor " + title);
  const titleField = ".architect-form input[name=title]";
  await viewport(1440, 900);
  await route("#/settori/rap");
  const total = (await api("/areas/stats")).rap.pendingTasks;
  assert.ok(total > 300);
  await waitFor("document.querySelector('.world-overview__status span')?.textContent===" + q(total + " missioni aperte"), "Totale area oltre 300");
  await route("#/tasks?q=" + encodeURIComponent(root.title));
  await waitFor("document.querySelector('.mission-tree__meta')?.textContent.includes('0/256')", "Progresso filtrato");
  await route("#/task/" + root.id);
  await editor(root.title);
  await module("Struttura");
  await waitFor("document.querySelectorAll('.mission-tree__row').length===51", "Primo gruppo di figli");
  for (let i = 0; i < 5; i++) {
    await page("Array.from(document.querySelectorAll('.mission-tree button')).find(e=>e.textContent.includes('Mostra altre missioni')).click()");
  }
  await waitFor("document.querySelectorAll('.mission-tree__row').length===258", "Ultimo gruppo di figli");
  await waitFor("document.querySelector('.mission-tree__branch-progress strong')?.textContent==='0/257 completati'", "Progresso completo del ramo");
  await page(`document.querySelector('.mission-tree__title[href$="${late.id}"]').click()`);
  await editor(late.title);
  await click(".mission-page > a");
  await editor(root.title);
  await waitFor("document.querySelectorAll('.mission-tree__row').length===258", "Rami caricati mantenuti al ritorno");
  await route("#/tasks?q=" + encodeURIComponent(root.title));
  await waitFor("document.querySelectorAll('.mission-tree__row').length===1", "Un solo risultato nel filtro");
  await click(".mission-tree__complete");
  await waitFor("document.querySelectorAll('.mission-tree__completion-list input').length===257", "Ramo completo fuori dal filtro");
  await page("Array.from(document.querySelectorAll('.mission-tree__completion-list label')).find(e=>e.textContent===" + q(late.title) + ").querySelector('input').click()");
  await capture("completamento-selettivo", 1440, 900);
  await click(".mission-tree__completion-actions button:nth-child(2)");
  await waitFor("document.querySelector('.mission-tree__meta')?.textContent.includes('1/256')", "Progresso dopo completamento");
  assert.equal((await api("/tasks/" + late.id)).status, "COMPLETED");
  assert.equal((await api("/tasks/" + editing.id)).status, "TODO");

  await route("#/task/" + editing.id);
  await editor(editing.title);
  await module("Relazioni");
  await click(".architect-essential:not([hidden]) summary");
  await waitFor("document.querySelector('select[name=parentId]')?.selectedOptions[0]?.textContent===" + q(late.title), "Genitore oltre la prima pagina");
  await module("Identità");
  await set(titleField, "Titolo con bozza " + suite);
  assert.equal(await page("!dispatchEvent(new Event('beforeunload',{cancelable:true}))"), true);
  await click(".mission-page > a");
  await decision("cancel");
  assert.equal(await page("document.querySelector(" + q(titleField) + ").value"), "Titolo con bozza " + suite);
  await set("select[name=areaId]", "musica");
  await module("Materiali");
  await waitFor("Array.from(document.querySelectorAll('input[name=resourceIds]')).some(e=>e.checked && e.parentElement.textContent.includes('fuori da quest'))", "Risorsa fuori area");
  await module("Identità");
  await set(titleField, "");
  await click(".mission-page > a");
  await decision("save");
  await waitFor("document.querySelector('.mission-page [role=alert]')?.textContent.includes('titolo')", "Validazione con bozza");
  await set(titleField, "Salvato " + suite);
  await click(".mission-page > a");
  await decision("save");
  await editor(late.title);
  const saved = await api("/tasks/" + editing.id);
  assert.equal(saved.title, "Salvato " + suite);
  assert.equal(saved.areaId, "musica");
  assert.equal(saved.parentId, late.id);
  for (const [key, id] of Object.entries(links)) assert.equal(saved[key], id);
  assert.ok(saved.resources.some((item) => item.id === resourceId));
  await module("Identità");
  await set(titleField, "Non salvare");
  await api("/tasks/" + late.id, "PATCH", { notes: "Aggiornamento concorrente" });
  await click(".site-brand");
  await decision("save");
  await waitFor("document.querySelector('.architect-conflict')?.textContent.includes('Cambiati altrove: Note')", "Conflitto di versione spiegato");
  await capture("conflitto-versione-architect", 1440, 900);
  assert.equal(await page("document.querySelector(" + q(titleField) + ").value"), "Non salvare");
  assert.equal(await page("location.hash"), "#/task/" + late.id, "Il salvataggio rifiutato non deve lasciare l'editor");
  await page("history.back()");
  await decision("cancel");
  await waitFor("location.hash===" + q("#/task/" + late.id), "Annulla Indietro");
  assert.equal(await page("document.querySelector(" + q(titleField) + ").value"), "Non salvare");
  await click(".site-brand");
  await decision("discard");
  await waitFor("document.querySelectorAll('.satellite').length===6", "Home dopo scarto");
  assert.equal((await api("/tasks/" + late.id)).title, late.title);

  // 409 · salva sopra la nuova versione: solo i campi cambiati dall'utente, le note altrui restano.
  const conflictSubmit = ".architect-form button[type=submit]";
  const conflictButton = (label) => page("Array.from(document.querySelectorAll('.architect-conflict button')).find(e=>e.textContent.startsWith(" + q(label) + ")).click()");
  await route("#/task/" + late.id);
  await editor(late.title);
  await module("Identità");
  await set(titleField, "Mio titolo " + suite);
  await api("/tasks/" + late.id, "PATCH", { notes: "Note da un'altra scheda" });
  await click(conflictSubmit);
  await waitFor("!!document.querySelector('.architect-conflict')", "Conflitto al salvataggio diretto");
  await conflictButton("Salva le mie modifiche");
  await waitFor("!document.querySelector('.architect-conflict') && document.querySelector('.architect-head h1')?.textContent===" + q("Mio titolo " + suite), "Salvataggio sopra la nuova versione");
  const merged = await api("/tasks/" + late.id);
  assert.equal(merged.title, "Mio titolo " + suite);
  assert.equal(merged.notes, "Note da un'altra scheda", "Le note cambiate altrove non devono essere sovrascritte");

  // 409 · scarta e carica la nuova versione.
  await module("Identità");
  await set(titleField, "Titolo da scartare " + suite);
  await api("/tasks/" + late.id, "PATCH", { title: "Titolo remoto " + suite });
  await click(conflictSubmit);
  await waitFor("document.querySelector('.architect-conflict')?.textContent.includes('Titolo')", "Conflitto sul titolo");
  await conflictButton("Scarta le mie modifiche");
  await waitFor("document.querySelector('.architect-head h1')?.textContent===" + q("Titolo remoto " + suite), "Versione aggiornata caricata");
  await module("Identità");
  assert.equal(await page("document.querySelector(" + q(titleField) + ").value"), "Titolo remoto " + suite);
  assert.equal(await page("dispatchEvent(new Event('beforeunload',{cancelable:true}))"), true, "Nessuna bozza dopo lo scarto");

  await route("#/settori/rap?entity=resources&id=" + resourceId);
  await waitFor("!!document.querySelector('.world-item[open] .world-item__actions button')", "Risorsa");
  await click(".world-item[open] .world-item__actions button");
  await set(".world-editor input[name=title]", "Risorsa salvata " + suite);
  await click(".world-editor__head button");
  await decision("cancel");
  await click(".world-editor__head button");
  await waitFor("!!document.querySelector('.draft-dialog[open]')", "Dialogo modale");
  await capture("modifiche-non-salvate", 1440, 900);
  await decision("save");
  await waitFor("!document.querySelector('.world-editor')", "Chiusura dopo salvataggio");
  assert.equal((await api("/worlds/rap/resources/" + resourceId)).title, "Risorsa salvata " + suite);

  // 409 nell'editor delle aree: la bozza resta nel dialogo, poi si salva sopra senza perdere le note altrui.
  await waitFor("!!document.querySelector('.world-item[open] .world-item__actions button')", "Risorsa dopo salvataggio");
  await click(".world-item[open] .world-item__actions button");
  await set(".world-editor input[name=title]", "Risorsa in conflitto " + suite);
  await api("/worlds/rap/resources/" + resourceId, "PATCH", { notes: "Nota da un'altra scheda" });
  await click(".world-editor button[type=submit]");
  await waitFor("document.querySelector('.world-editor__conflict')?.textContent.includes('Note')", "Conflitto nell'editor delle aree");
  await capture("conflitto-versione-aree", 1440, 900);
  assert.equal(await page("document.querySelector('.world-editor input[name=title]').value"), "Risorsa in conflitto " + suite);
  await click(".world-editor__head button");
  await decision("cancel");
  await page("Array.from(document.querySelectorAll('.world-editor__conflict button')).find(e=>e.textContent.startsWith('Salva le mie modifiche')).click()");
  await waitFor("!document.querySelector('.world-editor')", "Chiusura dopo salvataggio sopra la nuova versione");
  const resourceNow = await api("/worlds/rap/resources/" + resourceId);
  assert.equal(resourceNow.title, "Risorsa in conflitto " + suite);
  assert.equal(resourceNow.notes, "Nota da un'altra scheda");

  await viewport(390, 844, true);
  await route("#/task/" + deep.id);
  await editor(deep.title);
  await module("Tempo");
  await waitFor("!!document.querySelector('[name=repeatMode]')", "Ripetizione");
  await page("(()=>{const e=document.querySelector('[name=repeatMode]');e.value='periodic';e.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await waitFor("!!document.querySelector('.task-recurrence input[name=interval]')", "Editor ricorrenza");
  await set(".task-recurrence input[name=interval]", "3");
  await module("Struttura");
  await decision("save");
  await waitFor("!!document.querySelector('.mission-tree')", "Cambio modulo dopo il salvataggio della frequenza");
  assert.equal((await api("/tasks/" + deep.id + "/recurrence")).rule.interval, 3);
  const leaf = '.mission-tree__branch[data-depth="11"] > .mission-tree__row';
  await waitFor("!!document.querySelector(" + q(leaf) + ")", "Dodicesimo livello");
  const geometry = await page(`(()=>{const row=document.querySelector(${q(leaf)});row.scrollIntoView({block:'center'});
    const title=row.querySelector('a').getBoundingClientRect();return {width:title.width,height:title.height,right:row.getBoundingClientRect().right}})()`);
  assert.ok(geometry.width >= 120 && geometry.height < 80 && geometry.right <= 390, JSON.stringify(geometry));
  await capture("gerarchia-livello-12-390x844", 390, 844);
  await module("Relazioni");
  await click(".architect-essential:not([hidden]) summary");
  const aligned = await page(`(()=>{const label=document.querySelector('.architect-area-checks label');label.scrollIntoView({block:'center'});
    const input=label.querySelector('input').getBoundingClientRect();const range=document.createRange();range.selectNodeContents(label.lastChild);
    const text=range.getBoundingClientRect();return input.right<=text.left && Math.abs(input.y+input.height/2-text.y-text.height/2)<4})()`);
  assert.ok(aligned, "Checkbox e testo sulla stessa riga");
  await capture("aree-collegate-390x844", 390, 844);
  await cdp("Page.reload", { ignoreCache: true });
  await editor(deep.title);
  process.stdout.write("PASS: area " + total + ", progresso e selezione su 257 discendenti, genitore oltre 250, collegamenti, bozze, ritorno e geometria mobile.\n");
});
