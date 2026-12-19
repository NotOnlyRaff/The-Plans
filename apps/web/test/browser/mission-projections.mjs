// Sprint 03.4.4 · Holographic Mission Architect: missions opened as projections of the Command Center.
// Several missions at once, no duplicates, independent drafts, saving, 409 conflicts, closing with unsaved
// changes, minimise/restore, return to the projection or page of origin, small windows and phones.
// Runs only against a disposable database called "audit".
import assert from "node:assert/strict";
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
async function api(path, method = "GET", body) {
  const response = await globalThis.fetch(new URL("/api" + path, testUrl), {
    method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.ok(response.ok, method + " " + path + " " + response.status + " " + await response.clone().text());
  return response.status === 204 ? undefined : response.json();
}

const alpha = await api("/tasks", "POST", { areaId: "lavoro", title: "Proiezione Alfa " + suite, description: "Descrizione Alfa" });
const child = await api("/tasks", "POST", { areaId: "lavoro", parentId: alpha.id, title: "Proiezione Figlio " + suite });
const beta = await api("/tasks", "POST", { areaId: "lavoro", title: "Proiezione Beta " + suite, description: "Descrizione Beta" });
const matrix = `#/tasks?area=lavoro&q=${encodeURIComponent("Proiezione")}`;

await withChrome("sprint-03-4-4", async ({ viewport, page, waitFor, capture, cdp, bounds }) => {
  const q = JSON.stringify;
  const frame = (task) => `[data-projection="mission:${task.id}"]`;
  const inFrame = (task, selector) => `document.querySelector(${q(frame(task) + " " + selector)})`;
  const route = (hash) => page("location.hash=" + q(hash));
  const opened = (task) => waitFor(`!!document.querySelector(${q(frame(task))}) && document.querySelector(${q(frame(task))}).dataset.active === 'true'`, "Proiezione attiva: " + task.title);
  const gone = (task) => waitFor(`!document.querySelector(${q(frame(task))})`, "Proiezione chiusa: " + task.title);
  const loaded = (task) => waitFor(`${inFrame(task, ".architect-nav")} !== null && ${inFrame(task, "input[name=title]")}?.value === ${q(task.title)}`, "Editor caricato: " + task.title);
  const module = (task, name) => page(`[...document.querySelectorAll(${q(frame(task) + " .architect-nav button")})].find(b=>b.textContent===${q(name)}).click()`);
  const set = (task, selector, value) => page(`(()=>{const e=${inFrame(task, selector)};
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${q(value)});
    e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  const value = (task, selector) => page(`${inFrame(task, selector)}?.value`);
  const unsaved = (task) => page(`[...document.querySelectorAll(${q(frame(task) + " [role=status]")})].some(e=>e.textContent.includes('Modifiche non salvate'))`);
  const save = (task) => page(`${inFrame(task, "form.architect-form button[type=submit]")}.click()`);
  const control = (task, label) => page(`${inFrame(task, `.cc-projection__controls [aria-label^=${q(label)}]`)}.click()`);
  const dialogChoice = async (choice) => {
    await waitFor("!!document.querySelector('dialog.draft-dialog[open]')", "Richiesta di conferma delle modifiche non salvate");
    await page(`document.querySelector('dialog.draft-dialog button[value=${choice}]').click()`);
    await waitFor("!document.querySelector('dialog.draft-dialog')", "Conferma chiusa");
  };
  const stack = (task) => page(`Number(getComputedStyle(document.querySelector(${q(frame(task))})).zIndex)`);
  const missionFrames = () => page("document.querySelectorAll('.cc-projection--mission').length");

  await viewport(1440, 900);

  // 1 · From the Task Matrix: the projection link opens the mission inside the holographic environment.
  await route(matrix);
  await waitFor(`[...document.querySelectorAll('.mission-tree__title')].some(a=>a.textContent===${q(alpha.title)})`, "Alfa nella Task Matrix");
  const normalLinks = await page(`[...document.querySelectorAll('.mission-tree__title')].filter(a=>a.textContent===${q(alpha.title)}).map(a=>a.getAttribute('href'))`);
  assert.deepEqual(normalLinks, [`#/task/${alpha.id}`], "Il link normale alla pagina missione resta invariato");
  await page(`document.querySelector('a.projection-link[href$=${q(alpha.id)}]').closest("details").querySelector("summary").click()`);
  await page(`document.querySelector('a.projection-link[href$=${q(alpha.id)}]').click()`);
  await waitFor("document.querySelector('#holographic-workspace')?.dataset.open === 'true'", "Ambiente olografico aperto");
  await opened(alpha);
  await loaded(alpha);
  assert.equal(await page("location.hash"), "#/", "La richiesta di proiezione è consumata");
  assert.equal(await page("document.querySelector('.command-center').hidden"), false, "Si resta nel Command Center");
  assert.match(await page(inFrame(alpha, ".cc-projection__footer") + ".textContent"), /Aperta da Task Matrix/);
  assert.equal(await page(inFrame(alpha, "h2") + ".textContent"), alpha.title, "Titolo della proiezione");
  assert.equal(await page("document.querySelectorAll('h1#page-title').length"), 1, "Un solo titolo di pagina");

  // 2 · Same editor and modules as the mission page; a subtask link opens a second projection, closing it goes back.
  assert.deepEqual(await page(`[...document.querySelectorAll(${q(frame(alpha) + " .architect-nav button")})].map(b=>b.textContent)`),
    ["Panoramica", "Identità", "Priorità", "Tempo", "Struttura", "Materiali", "Relazioni"]);
  await module(alpha, "Struttura");
  await waitFor(`[...document.querySelectorAll(${q(frame(alpha) + " .mission-tree__title")})].some(a=>a.textContent===${q(child.title)})`, "Figlio nel Mission Tree della proiezione");
  await page(`[...document.querySelectorAll(${q(frame(alpha) + " .mission-tree__title")})].find(a=>a.textContent===${q(child.title)}).click()`);
  await opened(child);
  assert.equal(await page("location.hash"), "#/", "Il link al sottotask non lascia l'ambiente olografico");
  assert.ok(await stack(child) > await stack(alpha), "Il sottotask è sopra la missione di provenienza");
  assert.match(await page(inFrame(child, ".cc-projection__footer") + ".textContent"), new RegExp("Aperta da " + alpha.title));
  await control(child, "Chiudi");
  await gone(child);
  await opened(alpha);

  // 3 · Several missions together; asking again for an open one brings it to the front without a duplicate.
  await route(`#/?proiezione=${beta.id}`);
  await opened(beta);
  await loaded(beta);
  await route(`#/?proiezione=${alpha.id}`);
  await opened(alpha);
  assert.equal(await missionFrames(), 2, "Nessun duplicato");
  assert.ok(await stack(alpha) > await stack(beta), "Alfa riportata in primo piano");
  assert.equal(await page("document.querySelectorAll('.cc-mission-dock__item').length"), 2, "Due missioni sul dock");
  await capture("piu-missioni", 1440, 900);

  // 4 · Independent drafts: editing Alfa does not touch Beta; saving Beta keeps Alfa's draft.
  await module(alpha, "Identità");
  await set(alpha, "input[name=title]", alpha.title + " bozza");
  assert.equal(await unsaved(alpha), true);
  await module(beta, "Identità");
  assert.equal(await unsaved(beta), false, "La bozza di Alfa non compare in Beta");
  await set(beta, "textarea[name=description]", "Beta salvata dalla proiezione");
  await save(beta);
  await waitFor(`[...document.querySelectorAll(${q(frame(beta) + " [role=status]")})].some(e=>e.textContent==='Task salvato.')`, "Beta salvata");
  assert.equal((await api(`/tasks/${beta.id}`)).description, "Beta salvata dalla proiezione");
  assert.equal(await value(alpha, "input[name=title]"), alpha.title + " bozza", "La bozza di Alfa è intatta");
  assert.equal((await api(`/tasks/${alpha.id}`)).title, alpha.title, "Alfa non è stata salvata");

  // 5 · Data stays in sync across projections: a subtask renamed in its own projection appears in Alfa's tree.
  await route(`#/?proiezione=${child.id}`);
  await opened(child);
  await loaded(child);
  await module(child, "Identità");
  await set(child, "input[name=title]", child.title + " rinominato");
  await save(child);
  await waitFor(`[...document.querySelectorAll(${q(frame(child) + " [role=status]")})].some(e=>e.textContent==='Task salvato.')`, "Figlio salvato");
  await waitFor(`${inFrame(child, "h2")}?.textContent === ${q(child.title + " rinominato")}`, "Titolo aggiornato nella proiezione del figlio");
  await waitFor(`[...document.querySelectorAll('.cc-mission-dock__label')].some(e=>e.textContent===${q(child.title + " rinominato")})`, "Titolo aggiornato sul dock");
  assert.equal(await value(alpha, "input[name=title]"), alpha.title + " bozza", "La bozza di Alfa sopravvive al cambiamento del figlio");

  // 6 · 409 conflict inside a projection: Alfa changed elsewhere, the save is refused and the shared panel opens.
  await api(`/tasks/${alpha.id}`, "PATCH", { notes: "Note scritte altrove " + suite });
  await save(alpha);
  await waitFor(`${inFrame(alpha, ".architect-conflict h2")}?.textContent === 'La missione è cambiata mentre la modificavi'`, "Pannello di conflitto in Alfa");
  assert.equal((await api(`/tasks/${alpha.id}`)).title, alpha.title, "Nulla scritto prima della scelta");
  assert.equal(await page("document.querySelectorAll('.architect-conflict').length"), 1, "Il conflitto resta nella sua proiezione");
  await capture("conflitto-in-proiezione", 1440, 900);
  await page(`[...document.querySelectorAll(${q(frame(alpha) + " .architect-conflict button")})].find(b=>b.textContent.startsWith('Salva le mie modifiche')).click()`);
  await waitFor(`!${inFrame(alpha, ".architect-conflict")}`, "Conflitto risolto");
  await waitFor(`[...document.querySelectorAll(${q(frame(alpha) + " [role=status]")})].some(e=>e.textContent==='Task salvato.')`, "Alfa salvata sopra la nuova versione");
  let stored = await api(`/tasks/${alpha.id}`);
  assert.equal(stored.title, alpha.title + " bozza", "Titolo salvato sopra la nuova versione");
  assert.equal(stored.notes, "Note scritte altrove " + suite, "Le note scritte altrove restano");

  // 7 · Minimise and restore from the dock.
  await control(beta, "Minimizza");
  await gone(beta);
  // Sprint 09.4 · con più Dossier il Dock li raccoglie nel menu «Dossier · N»; con uno solo resta la sua pillola.
  if (await page(`!!document.querySelector('[data-dock-module="mission:${beta.id}"]')`)) {
    await waitFor(`document.querySelector('[data-dock-module="mission:${beta.id}"]')?.dataset.status === 'minimized'`, "Beta minimizzata sul dock");
    await page(`document.querySelector('[data-dock-module="mission:${beta.id}"]').click()`);
  } else {
    await page("document.querySelector('[data-dock-module=dossiers]').click()");
    await waitFor(`document.querySelector('.cc-dock-menu [data-menu-item="${beta.id}"]')?.textContent.includes('Minimizzata')`, "Beta minimizzata nel menu dei Dossier");
    await page(`document.querySelector('.cc-dock-menu [data-menu-item="${beta.id}"]').click()`);
  }
  await opened(beta);
  await loaded(beta);

  // 8 · Small window: resized to the minimum, the editor stays readable without horizontal overflow.
  const grip = await bounds(`${frame(beta)} [data-window-control="resize"]`);
  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", clickCount: 1, buttons: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: start.x - 900, y: start.y - 700, button: "left", buttons: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: start.x - 900, y: start.y - 700, button: "left", clickCount: 1, buttons: 0 });
  await delay(600);
  const small = await page(`(()=>{const f=document.querySelector(${q(frame(beta))});const b=f.querySelector('.cc-projection__body');
    return { width: f.offsetWidth, height: f.offsetHeight, overflow: b.scrollWidth - b.clientWidth, columns: getComputedStyle(f.querySelector('.architect-nav')).gridTemplateColumns.split(' ').length };})()`);
  assert.ok(small.width <= 260 && small.height <= 280, "Finestra ridotta al minimo: " + JSON.stringify(small));
  assert.ok(small.overflow <= 1, "Nessuno scorrimento orizzontale: " + JSON.stringify(small));
  assert.equal(small.columns, 2, "Moduli su due colonne in una finestra stretta");
  await module(beta, "Tempo");
  assert.ok(await page(`(()=>{const b=document.querySelector(${q(frame(beta) + " .cc-projection__body")});return b.scrollWidth - b.clientWidth <= 1;})()`), "Modulo Tempo leggibile");
  await capture("finestra-piccola", 1440, 900);

  // 9 · Closing with unsaved changes asks first; "Annulla" keeps the projection and the draft.
  await module(alpha, "Identità");
  await set(alpha, "textarea[name=description]", "Descrizione mai salvata");
  await control(alpha, "Chiudi");
  await dialogChoice("cancel");
  assert.ok(await page(`!!document.querySelector(${q(frame(alpha))})`), "Annulla lascia aperta la proiezione");
  assert.equal(await value(alpha, "textarea[name=description]"), "Descrizione mai salvata", "La bozza resta");
  assert.equal(await unsaved(beta), false, "Beta non è coinvolta");

  // 10 · "Scarta" closes and goes back to the page of origin (the filtered Task Matrix), nothing saved.
  await control(alpha, "Chiudi");
  await dialogChoice("discard");
  await waitFor(`location.hash === ${q(matrix)}`, "Ritorno alla Task Matrix filtrata");
  await waitFor(`[...document.querySelectorAll('.mission-tree__title')].some(a=>a.textContent===${q(alpha.title + " bozza")})`, "Task Matrix ricaricata");
  stored = await api(`/tasks/${alpha.id}`);
  assert.equal(stored.description, "Descrizione Alfa", "La bozza scartata non è stata salvata");

  // 11 · Back to the Command Center: the other projections are still there, Alfa is not.
  await route("#/");
  await waitFor(`!!document.querySelector(${q(frame(beta))})`, "Beta ancora aperta");
  assert.ok(await page(`!document.querySelector(${q(frame(alpha))})`), "Alfa chiusa");
  assert.ok(await page(`!!document.querySelector(${q(frame(child))})`), "Il figlio è ancora aperto");

  // 12 · The normal mission page from the area still works as before.
  await route("#/settori/lavoro?panel=tasks");
  // The area lists 50 missions at a time: show more until Beta appears (the isolated database grows with each run).
  await waitFor(`(()=>{if([...document.querySelectorAll('a')].some(a=>a.getAttribute('href')===${q("#/task/" + beta.id)}))return true;
    [...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Mostra altre missioni'))?.click();return false;})()`, "Beta nell'area");
  assert.ok(await page(`!!document.querySelector('a.projection-link[href$=${q(beta.id)}]')`), "Percorso aggiuntivo: link di proiezione nell'area");
  await page(`[...document.querySelectorAll('a')].find(a=>a.getAttribute('href')===${q("#/task/" + beta.id)}).click()`);
  await waitFor(`document.querySelector('.architect-head h1')?.textContent === ${q(beta.title)}`, "Pagina missione di Beta");
  assert.equal(await page("document.querySelector('.command-center').hidden"), true, "La pagina missione è fuori dal Command Center, come prima");
  await route("#/");
  await waitFor(`!!document.querySelector(${q(frame(beta))})`, "Proiezioni ritrovate tornando alla Home");
  await control(beta, "Chiudi");
  await gone(beta);
  await control(child, "Chiudi");
  await gone(child);

  // 13 · Phone: one projection at a time, full width, readable.
  await viewport(390, 844, true);
  await route(`#/?proiezione=${alpha.id}`);
  await opened(alpha);
  await waitFor(`${inFrame(alpha, ".architect-nav")} !== null`, "Editor su telefono");
  const phone = await page(`(()=>{const f=document.querySelector(${q(frame(alpha))}).getBoundingClientRect();const b=document.querySelector(${q(frame(alpha) + " .cc-projection__body")});
    return { left: f.left, right: f.right, width: f.width, height: f.height, overflow: b.scrollWidth - b.clientWidth };})()`);
  assert.ok(phone.left >= 0 && phone.right <= 390 && phone.width >= 330, "Proiezione a tutta larghezza: " + JSON.stringify(phone));
  assert.ok(phone.height >= 450, "Altezza utile su telefono: " + JSON.stringify(phone));
  assert.ok(phone.overflow <= 1, "Nessuno scorrimento orizzontale su telefono: " + JSON.stringify(phone));
  await module(alpha, "Struttura");
  await waitFor(`${inFrame(alpha, ".mission-tree__title")} !== null`, "Mission Tree su telefono");
  await delay(900); // the reactor's principle fades out when the workspace opens
  await capture("telefono", 390, 844);
  await control(alpha, "Chiudi");
  await gone(alpha);
});

process.stdout.write("Sprint 03.4.4 · proiezioni missione verificate\n");
