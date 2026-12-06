/* global console */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import process from "node:process";
import {URL} from "node:url";
import {testUrl,withChrome} from "./chrome-harness.mjs";
const {Pool}=createRequire(new URL("../../../api/package.json",import.meta.url))("pg");
const db=new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/audit");
const pool=new Pool({connectionString:db.href});
const suite=randomUUID().slice(0,8),q=JSON.stringify;
async function api(path,method="GET",body){
 const r=await globalThis.fetch(new URL("/api"+path,testUrl),{method,headers:{"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
 assert.ok(r.ok,path+" "+r.status+" "+await r.clone().text());return r.status===204?null:r.json();
}
try{
 assert.equal((await pool.query("select current_database() as db")).rows[0].db,"audit");
 const probe=(await pool.query("insert into the_plan.tasks(title,area_id) values($1,'musica') returning id,title",["Temporal browser "+suite])).rows[0];
 // Verify exact proxy/DB identity BEFORE browser writes.
 assert.equal((await api("/tasks/"+probe.id)).title,probe.title);
 await withChrome("sprint04-browser",async({viewport,page,click,waitFor,capture,cdp,bounds})=>{
  const set=(selector,value)=>page(`(()=>{const e=document.querySelector(${q(selector)});Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
  const route=hash=>page("location.hash="+q(hash));
  const settled=()=>waitFor("!!document.querySelector('.temporal-toolbar') && !document.querySelector('.temporal [role=alert]')","Calendario non pronto");
  const save=async()=>{await click(".temporal-editor button[type=submit]");await waitFor("!document.querySelector('.temporal-editor')","Salvataggio non riuscito");};
  await cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await cdp("Page.addScriptToEvaluateOnNewDocument",{source:"localStorage.setItem('the-plan.graphics-quality','eco')"});
  await viewport(1440,900);
  await page("window.confirm=()=>true;void(window.__cosmic=document.querySelector('.deep-space canvas'))");
  await route("#/calendar?date=2031-02-20&view=week");await settled();
  await click(".temporal-toolbar>button:nth-of-type(4)");
  await waitFor("!!document.querySelector('.temporal-editor[open]')","Editor non aperto");
  const title="Appuntamento browser "+suite;
  await set(".temporal-editor input[name=title]",title);
  await click(".temporal-editor input[type=checkbox]");
  await set(".temporal-editor input[name=start]","2031-02-20T18:00");
  await set(".temporal-editor input[name=end]","2031-02-20T19:00");
  await save();
  let state=await api("/calendar?from=2031-02-20&to=2031-02-24");
  let event=state.events.find(e=>e.title===title);assert.ok(event);
  await page("document.querySelector('.temporal-days').scrollTop=1100");
  const selector=".temporal-item[data-title="+q(title)+"]";
  await click(selector);
  await set(".temporal-editor input[name=end]","2031-02-20T19:30");await save();
  state=await api("/calendar?from=2031-02-20&to=2031-02-24");event=state.events.find(e=>e.id===event.id);
  assert.equal(event.endsAt,"2031-02-20T18:30:00.000Z");
  // Native HTML drop delivery opens a preview; no write before confirmation.
  await page(`(()=>{const d=new DataTransfer();d.setData('text/plan-item',${q(event.id)});document.querySelector('[data-date="2031-02-21"]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d}));})()`);
  await waitFor("!!document.querySelector('.temporal-editor[open]')","Anteprima drop mancante");
  assert.equal(await page("document.querySelector('.temporal-editor input[name=start]').value"),"2031-02-21T18:00");
  assert.equal((await api("/calendar?from=2031-02-20&to=2031-02-21")).events.find(e=>e.id===event.id).startsAt,event.startsAt);
  await save();
  state=await api("/calendar?from=2031-02-21&to=2031-02-22");event=state.events.find(e=>e.id===event.id);
  assert.equal(event.startsAt,"2031-02-21T17:00:00.000Z");
  // Resize via real pointer input; preview must survive the subsequent click event.
  await page("document.querySelector('.temporal-days').scrollTop=1050");
  const resizeSelector=".temporal-positioned:has("+selector+") .temporal-resize";
  await page("document.querySelector("+q(resizeSelector)+").scrollIntoView({block:'center'})");
  const rect=await bounds(resizeSelector);
  await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:rect.x+rect.width/2,y:rect.y+rect.height/2});
  await cdp("Input.dispatchMouseEvent",{type:"mousePressed",x:rect.x+rect.width/2,y:rect.y+rect.height/2,button:"left",clickCount:1});
  await cdp("Input.dispatchMouseEvent",{type:"mouseMoved",x:rect.x+rect.width/2,y:rect.y+rect.height/2+28,button:"left",buttons:1});
  await cdp("Input.dispatchMouseEvent",{type:"mouseReleased",x:rect.x+rect.width/2,y:rect.y+rect.height/2+28,button:"left",clickCount:1});
  await waitFor("!!document.querySelector('.temporal-editor[open]')","Anteprima resize mancante");
  assert.equal(await page("document.querySelector('.temporal-editor input[name=end]').value"),"2031-02-21T20:00");
  await save();
  // Dirty close: cancel retains the draft; discard exits.
  await click(selector);await set(".temporal-editor input[name=title]","Bozza da conservare");
  await click(".temporal-editor [aria-label='Chiudi dettaglio']");
  await waitFor("!!document.querySelector('.draft-dialog[open]')","Protezione bozza assente");
  await click(".draft-dialog button[value=cancel]");
  await waitFor("!document.querySelector('.draft-dialog')","Decisione annullamento non completata");
  assert.equal(await page("document.querySelector('.temporal-editor input[name=title]').value"),"Bozza da conservare");
  await click(".temporal-editor [aria-label='Chiudi dettaglio']");await waitFor("!!document.querySelector('.draft-dialog[open]')","Conferma scarto assente");await click(".draft-dialog button[value=discard]");
  await waitFor("!document.querySelector('.temporal-editor')","Bozza non scartata");
  assert.equal(await page("window.__cosmic===document.querySelector('.deep-space canvas')"),true);
  // All four views, mobile and period state after reload.
  for(const view of ["day","week","month","agenda"]){
   await set(".temporal-toolbar select",view);await settled();
   assert.equal(await page("document.querySelector('.temporal-toolbar select').value"),view);
  }
  await page("window.__beforeTemporalReload=true");
  await cdp("Page.reload",{ignoreCache:true});await waitFor("!window.__beforeTemporalReload && !!document.querySelector('.temporal-toolbar select')","Reload calendario incompleto");await settled();
  assert.equal(await page("document.querySelector('.temporal-toolbar select').value"),"agenda");
  await capture("calendar-audit-desktop",1440,900);
  await route("#/calendar?task="+probe.id+"&date=2031-02-20&view=week");await settled();
  for(const date of ["2031-02-20","2031-02-21","2031-02-22"]){
   await click(".temporal-toolbar>button:nth-of-type(4)");await waitFor("!!document.querySelector('.temporal-editor[open]')","Editor missione");
   await set(".temporal-editor input[name=date]",date);await save();
  }
  assert.equal((await api("/calendar?from=2031-02-20&to=2031-02-23&taskId="+probe.id)).blocks.length,3);
  await route("#/task/"+probe.id);
  await waitFor("!!document.querySelector('.architect-nav')","Architect non disponibile");
  await page("[...document.querySelectorAll('.architect-nav button')].find(e=>e.textContent==='Tempo').click()");
  await waitFor("document.querySelectorAll('.mission-schedules li').length===3","Date non sincronizzate con Architect");
  await capture("architect-multidate-audit",1440,900);
  await set(".architect-form input[name=estimatedMinutes]","45");
  await click(".mission-schedules header button");await waitFor("!!document.querySelector('.temporal-editor[open]')","Nuova sessione nell'Architect");
  await set(".temporal-editor input[name=date]","2031-02-23");await save();
  assert.equal(await page("document.querySelector('.architect-form input[name=estimatedMinutes]').value"),"45");
  await click(".architect-time-action button");
  await waitFor("!!document.querySelector('.architect-conflict')","409 dell'Architect non mostrato");
  assert.equal(await page("document.querySelector('.architect-form input[name=estimatedMinutes]').value"),"45");
  await page("[...document.querySelectorAll('.architect-conflict button')].find(e=>e.textContent.includes('Salva le mie')).click()");
  await waitFor("!document.querySelector('.architect-conflict') && [...document.querySelectorAll('[role=status]')].some(e=>e.textContent==='Task salvato.')","Salvataggio dopo il conflitto non completato");
  assert.equal((await api("/tasks/"+probe.id)).estimatedMinutes,45);
  assert.equal((await api("/calendar?from=2031-02-20&to=2031-02-24&taskId="+probe.id)).blocks.length,4);

  await route("#/calendar?date=2027-10-31&view=day");await settled();
  await click('.temporal-slot[data-instant="2027-10-31T01:30:00.000Z"]');
  await waitFor("!!document.querySelector('.temporal-editor[open]')","Slot della seconda 02:30 assente");
  await set(".temporal-editor input[name=title]","DST autunno "+suite);await save();
  const dst=(await api("/calendar?from=2027-10-31&to=2027-11-01")).events.find(e=>e.title==="DST autunno "+suite);
  assert.equal(dst.startsAt,"2027-10-31T01:30:00.000Z");assert.equal(dst.endsAt,"2027-10-31T02:30:00.000Z");
  await viewport(390,844,true);
  await route("#/calendar?date=2031-02-21&view=agenda");await settled();
  assert.equal(await page("document.documentElement.scrollWidth<=innerWidth"),true);
  await capture("calendar-audit-mobile",390,844);
  console.log("PASS: evento, modifica durata, drop con anteprima, resize pointer, bozze, quattro viste, reload, mobile, renderer persistente, Architect multidata e 409, slot DST.");
 },{disableWebgl:true});
}finally{await pool.end();}
