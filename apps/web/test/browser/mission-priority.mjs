import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const { Pool } = createRequire(new URL("../../../api/package.json", import.meta.url))("pg");
const pool = new Pool({ connectionString: db.href });
async function api(path, method = "GET", body, status = 200) {
  const res = await globalThis.fetch(new URL("/api" + path, testUrl), {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const result = res.status === 204 ? undefined : await res.json();
  assert.equal(res.status, status, JSON.stringify(result));
  return result;
}
const tag = randomUUID().slice(0, 8);
let blocked;
try {
  const { rows } = await pool.query(`insert into the_plan.tasks(title,area_id,importance,essential,sort_order)
    values ($1,'lavoro',5,true,37) returning id,title`, ["Missione con prerequisito " + tag]);
  blocked = rows[0];
  assert.equal((await api("/tasks/" + blocked.id)).title, blocked.title);
} finally {
  await pool.end();
}
const prerequisite = await api("/tasks", "POST", { title: "Prerequisito " + tag }, 201);
await api(`/tasks/${blocked.id}/dependencies/${prerequisite.id}`, "PUT", undefined, 204);
const direct = await api("/tasks", "POST", { title: "Missione libera " + tag }, 201);

await withChrome("sprint-03-6-1a", async ({ viewport, page, waitFor, capture }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const select = (scope, name, value) => page(`(()=>{const e=document.querySelector(${q(scope+" select[name="+name+"]")});e.value=${q(value)};e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  const save = (scope) => page("document.querySelector("+q(scope+" .architect-form button[type=submit]")+").click()");
  async function priority(scope) {
    await waitFor("!!document.querySelector("+q(scope+" .architect-nav")+")","Editor");
    await page("[...document.querySelectorAll("+q(scope+" .architect-nav button")+")].find(b=>b.textContent==='Priorità').click()");
    assert.deepEqual(await page("[...document.querySelectorAll("+q(scope+" .architect-status input, "+scope+" .architect-status select")+")].map(e=>e.name)"),
      ["priority","priority","priority","priority","priorityMode","status"]);
    assert.equal(await page("document.querySelector("+q(scope+" select[name=priorityMode] option[value=ASSISTED]") + ").textContent"), "Mista");
  }
  await viewport(1440,900);
  await route("#/task/"+blocked.id);
  const scope = "main.mission-page";
  await priority(scope);
  await select(scope, "priorityMode", "ASSISTED");
  await save(scope);
  await waitFor("document.querySelector('main.mission-page [role=status]')?.textContent.includes('Task salvato')","Mista salvata");
  const mixed = await api("/tasks/"+blocked.id);
  assert.deepEqual([mixed.priorityMode,mixed.importance,mixed.essential,mixed.sortOrder],["ASSISTED",5,true,37]);

  await route("#/?proiezione="+blocked.id);
  const frame = '[data-projection="mission:'+blocked.id+'"]';
  await priority(frame);
  await select(frame, "status", "COMPLETED");
  assert.equal(await page("!!document.querySelector('input[name=overrideReason]')"),false);
  await save(frame);
  await waitFor("document.activeElement?.name==='overrideReason'","Motivazione contestuale in proiezione");
  assert.equal((await api("/tasks/"+blocked.id)).status,mixed.status);
  await capture("motivo-in-proiezione",1440,900);
  await select(frame, "status", "TODO");
  assert.equal(await page("!!document.querySelector('input[name=overrideReason]')"),false);
  await select(frame, "status", "COMPLETED");
  await save(frame);
  await waitFor("document.activeElement?.name==='overrideReason'","Motivazione richiesta di nuovo");
  await page(`(()=>{const e=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Verifica completamento con prerequisito ancora aperto');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await save(frame);
  await waitFor("document.querySelector("+q(frame+" .architect-head")+")?.textContent.includes('Completato')","Completamento motivato");
  const complete = await api("/tasks/"+blocked.id);
  assert.deepEqual([complete.status,complete.priorityMode,complete.importance,complete.essential,complete.sortOrder],["COMPLETED","ASSISTED",5,true,37]);
  assert.ok(complete.history.some((entry) => entry.action==="COMPLETED" && entry.changes.reason==="Verifica completamento con prerequisito ancora aperto"));
  assert.equal((await api("/tasks/"+prerequisite.id)).status,"TODO");

  await route("#/task/"+direct.id);
  await priority(scope);
  await select(scope, "status", "COMPLETED");
  await save(scope);
  await waitFor("document.querySelector('main.mission-page .architect-head')?.textContent.includes('Completato')","Completamento senza prerequisiti");
  assert.equal(await page("!!document.querySelector('input[name=overrideReason]')"),false);
});
process.stdout.write("PASS: modalità Mista, dati avanzati preservati, completamento con e senza prerequisiti, motivazione registrata.\n");
