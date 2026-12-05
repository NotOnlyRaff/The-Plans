import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import process from "node:process";
import { URL, fileURLToPath } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const { Pool } = createRequire(new URL("../../../api/package.json", import.meta.url))("pg");
const pool = new Pool({ connectionString: db.href });
async function api(path) {
  const response = await globalThis.fetch(new URL("/api" + path, testUrl));
  assert.ok(response.ok, path + " " + response.status);
  return response.json();
}
const tag = randomUUID().slice(0, 8);
const title = "Missione rapida " + tag;
const childTitle = "Figlio diretto " + tag;
try {
  const { rows } = await pool.query("insert into the_plan.tasks(title,area_id) values ($1,'universita') returning id,title", ["Verifica isolamento " + tag]);
  assert.equal((await api("/tasks/" + rows[0].id)).title, rows[0].title);
} finally {
  await pool.end();
}

await withChrome("sprint-03-6-2", async ({ viewport, page, click, waitFor, cdp }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const module = (name) => page("[...document.querySelectorAll('.architect-nav button')].find(e=>e.textContent===" + q(name) + ").click()");
  const set = (selector, value) => page(`(()=>{const e=document.querySelector(${q(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});
    e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const edit = (name) => waitFor("document.querySelector('.architect-head h1')?.textContent===" + q(name), "Editor " + name);
  await viewport(390, 844, true);
  await route("#/tasks?area=lavoro&q=" + tag);
  await waitFor("!!document.querySelector('.mission-quick')", "Creazione rapida");
  assert.deepEqual(await page("[...document.querySelectorAll('.mission-quick input')].map(e=>[e.name,e.required])"), [["title", true]]);
  await set(".mission-quick input", title);
  await click(".mission-quick button");
  await waitFor("document.querySelector('.mission-tree__title')?.textContent===" + q(title), "Missione visibile nella matrice");
  const [task] = await api("/tasks?areaId=lavoro&q=" + encodeURIComponent(title));
  assert.deepEqual([task.parentId, task.dueOn, task.scheduledOn, task.estimatedMinutes], [null, null, null, null]);

  await click(".mission-tree__more summary");
  await waitFor("!!document.querySelector('.mission-tree__more[open] .mission-tree__add')?.getClientRects().length", "Azioni contestuali su mobile");
  await click(".mission-tree__add");
  await set(".mission-tree__inline input", childTitle);
  await click(".mission-tree__inline button");
  await waitFor("[...document.querySelectorAll('.mission-tree__title')].some(e=>e.textContent===" + q(childTitle) + ")", "Sottotask visibile");
  const [child] = await api("/tasks?parentId=" + task.id);
  assert.equal(child.title, childTitle);
  assert.equal(child.parentId, task.id);

  await page("[...document.querySelectorAll('.mission-tree__title')].find(e=>e.textContent==="+q(title)+").click()");
  await edit(title);
  await module("Identità");
  assert.equal(await page("document.querySelector('input[name=label]').closest('details').open"), false);
  await click(".architect-essential:not([hidden]) summary");
  await set("input[name=label]", "DAILY-" + tag);
  await module("Materiali");
  await set("textarea[name=notes]", "Nota di prova");
  await click(".architect-essential:not([hidden]) summary");
  await set("textarea[name=links]", "https://example.com/mission");
  await click(".architect-form button[type=submit]");
  await waitFor("[...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Task salvato.')", "Bozza di due moduli salvata");
  const saved = await api("/tasks/" + task.id);
  assert.deepEqual([saved.label, saved.notes, saved.links[0]], ["DAILY-" + tag, "Nota di prova", "https://example.com/mission"]);

  await click(".architect-documents summary");
  const { root } = await cdp("DOM.getDocument");
  const { nodeId } = await cdp("DOM.querySelector", { nodeId: root.nodeId, selector: 'input[name="attachment"]' });
  assert.ok(nodeId);
  await cdp("DOM.setFileInputFiles", { nodeId, files: [fileURLToPath(new URL("../../../api/scripts/demo/materials/cortile-piano-roll.png", import.meta.url))] });
  await click(".architect-documents form button");
  await waitFor("!!document.querySelector('.architect-documents li a')", "Documento caricato");
  assert.equal((await api("/tasks/" + task.id)).attachments.length, 1);

  await module("Struttura");
  await waitFor("document.querySelector('.mission-tree__branch-progress strong')?.textContent==='0/1 completati'", "Progresso del ramo");
  await click(".architect-checklist > summary");
  await set(".architect-checklist__add input", "Voce rapida");
  await click(".architect-checklist__add button");
  await waitFor("document.querySelector('.architect-checklist__items label')?.textContent==='Voce rapida'", "Checklist salvata");
  await click(".architect-checklist__items input");
  await waitFor("document.querySelector('.architect-checklist > summary')?.textContent.includes('1/1')", "Progresso checklist");
  assert.equal(await page("document.documentElement.scrollWidth>innerWidth"), false);
});
process.stdout.write("PASS: creazione con solo titolo, sottotask contestuale, bozza tra moduli, link, documento e checklist su mobile.\n");
