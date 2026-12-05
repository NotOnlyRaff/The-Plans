// Sprint 03.4.1 · Context & Navigation: filters, tree branches, scroll, area section and module survive
// opening a mission, going back and reloading. Runs only against a disposable database called "audit".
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
    method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  assert.ok(response.ok, method + " " + path + " " + response.status);
  return response.json();
}

const root = await api("/tasks", "POST", { areaId: "lavoro", title: "Contesto radice " + suite });
const branch = await api("/tasks", "POST", { areaId: "lavoro", parentId: root.id, title: "Contesto ramo " + suite });
const leaf = await api("/tasks", "POST", { areaId: "lavoro", parentId: branch.id, title: "Contesto foglia " + suite });
const sibling = await api("/tasks", "POST", { areaId: "lavoro", parentId: root.id, title: "Contesto fratello " + suite });
const fillers = [];
for (let n = 1; n <= 45; n++) fillers.push(await api("/tasks", "POST", { areaId: "lavoro", title: `Contesto riempitivo ${String(n).padStart(2, "0")} ${suite}` }));
await api("/tasks", "POST", { areaId: "musica", title: "Contesto altra area " + suite });

await withChrome("sprint-03-4-1", async ({ viewport, page, click, waitFor, capture, cdp }) => {
  const q = JSON.stringify;
  const route = (hash) => page("location.hash=" + q(hash));
  const hash = () => page("location.hash");
  const scrollY = () => page("Math.round(scrollY)");
  const reload = async () => { await cdp("Page.reload", { ignoreCache: true }); await waitFor("!!document.getElementById('page-title')", "Pagina dopo ricarica"); };
  const editor = (title) => waitFor("document.querySelector('.architect-head h1')?.textContent===" + q(title), "Editor " + title);
  const module = (name) => page("Array.from(document.querySelectorAll('.architect-nav button')).find(e=>e.textContent===" + q(name) + ").click()");
  const activeModule = () => page("document.querySelector('.architect-nav [aria-current=page]')?.textContent");
  const linkTo = (title) => "Array.from(document.querySelectorAll('a')).find(e=>e.textContent===" + q(title) + ")";
  const expandButton = (title) => "document.querySelector('[aria-label$=" + q(" " + title) + "].mission-tree__expand')";
  const decision = async (choice) => {
    await waitFor("!!document.querySelector('.draft-dialog[open]')", "Scelta bozza mancante");
    await click('.draft-dialog button[value="' + choice + '"]');
    await waitFor("!document.querySelector('.draft-dialog')", "Scelta non applicata");
  };
  const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) <= 4, `${label}: ${actual} invece di ${expected}`);
  await viewport(1280, 720);

  // 1 · Task Matrix → missione → «Torna a Task Matrix»: filtri, ricerca, rami chiusi e scorrimento restano.
  const matrix = "#/tasks?area=lavoro&q=" + encodeURIComponent(suite);
  await route(matrix);
  await waitFor("document.querySelectorAll('.mission-tree__row').length===49", "Matrice filtrata");
  await page(expandButton(root.title) + ".click()");
  await waitFor(expandButton(root.title) + ".getAttribute('aria-expanded')==='false'", "Ramo chiuso");
  const target = fillers[30];
  await page(linkTo(target.title) + ".scrollIntoView({block:'center'})");
  await waitFor("scrollY > 300", "Scorrimento della matrice");
  const matrixScroll = await scrollY();
  await page(linkTo(target.title) + ".click()");
  await editor(target.title);
  assert.equal(await page("document.querySelector('.mission-page > a').textContent"), "← Torna a Task Matrix");
  assert.equal(await page("document.querySelector('.mission-page > a').getAttribute('href')"), matrix);
  assert.equal(await scrollY(), 0, "La missione si apre dall'inizio");
  await click(".mission-page > a");
  await waitFor("location.hash===" + q(matrix) + " && document.querySelectorAll('.mission-tree__row').length===46", "Ritorno alla matrice filtrata");
  assert.equal(await page("document.querySelector('.mission-filters select').value"), "lavoro");
  assert.equal(await page("document.querySelector('.mission-filters input').value"), suite);
  assert.equal(await page(expandButton(root.title) + ".getAttribute('aria-expanded')"), "false", "Ramo ancora chiuso");
  await waitFor("Math.abs(scrollY-" + matrixScroll + ")<=4", "Scorrimento ripristinato dopo il ritorno");

  // 2 · Indietro del browser: stessa posizione e stessi filtri.
  await page(linkTo(target.title) + ".click()");
  await editor(target.title);
  await page("history.back()");
  await waitFor("location.hash===" + q(matrix) + " && document.querySelectorAll('.mission-tree__row').length===46", "Indietro alla matrice");
  await waitFor("Math.abs(scrollY-" + matrixScroll + ")<=4", "Scorrimento ripristinato con Indietro");

  // 3 · Genitore → sottotask → genitore: modulo, rami e origine restano.
  await page("scrollTo(0,0)");
  await page(expandButton(root.title) + ".click()");
  await waitFor(expandButton(root.title) + ".getAttribute('aria-expanded')==='true'", "Ramo riaperto");
  await page(linkTo(root.title) + ".click()");
  await editor(root.title);
  await module("Struttura");
  await waitFor(expandButton(branch.title) + "?.getAttribute('aria-expanded')==='true'", "Albero della missione");
  await page(expandButton(branch.title) + ".click()");
  await waitFor("!" + linkTo(leaf.title), "Ramo del sottotask chiuso");
  await page(linkTo(sibling.title) + ".click()");
  await editor(sibling.title);
  assert.equal(await activeModule(), "Panoramica", "Il sottotask apre il proprio modulo");
  assert.equal(await page("document.querySelector('.mission-page > a').textContent"), "← Missione genitore");
  assert.equal(await page("document.querySelector('.mission-page__origin').getAttribute('href')"), matrix, "L'origine resta la matrice filtrata");
  await capture("sottotask-con-origine", 1280, 720);
  await click(".mission-page > a");
  await editor(root.title);
  assert.equal(await activeModule(), "Struttura", "Il genitore riapre il modulo Struttura");
  await waitFor(expandButton(branch.title) + "?.getAttribute('aria-expanded')==='false'", "Ramo del genitore ancora chiuso");
  assert.equal(await page("!!" + linkTo(leaf.title)), false);

  // 4 · Ricarica della missione: modulo e collegamento di ritorno restano.
  await reload();
  await editor(root.title);
  assert.equal(await activeModule(), "Struttura");
  assert.equal(await page("document.querySelector('.mission-page > a').getAttribute('href')"), matrix);

  // 5 · Mission Architect (nuova missione) dalla matrice filtrata: il ritorno conserva i filtri.
  await route(matrix);
  await waitFor("document.querySelectorAll('.mission-tree__row').length===49", "Matrice prima del Mission Architect");
  await click(".matrix-advanced");
  await waitFor("location.hash.startsWith('#/mission/new') && !!document.querySelector('.architect-form')", "Mission Architect");
  assert.equal(await page("document.querySelector('.mission-page > a').getAttribute('href')"), matrix);
  await click(".mission-page > a");
  await waitFor("location.hash===" + q(matrix), "Ritorno dal Mission Architect");
  assert.equal(await page("document.querySelector('.mission-filters input').value"), suite);

  // 6 · Area: la sezione è nell'indirizzo, sopravvive alla ricarica e al ritorno da una missione.
  await route("#/settori/lavoro");
  await waitFor("!!document.querySelector('.world-nav')", "Area Lavoro");
  await page("Array.from(document.querySelectorAll('.world-nav button')).find(e=>e.textContent==='Missioni e task').click()");
  await waitFor("location.hash==='#/settori/lavoro?panel=tasks' && document.querySelector('.world-nav [aria-current=page]')?.textContent==='Missioni e task'", "Sezione Missioni");
  await reload();
  await waitFor("document.querySelector('.world-nav [aria-current=page]')?.textContent==='Missioni e task' && document.querySelectorAll('.mission-tree__title').length>=40", "Sezione dopo ricarica");
  // The area may hold tasks of earlier runs too: pick whichever mission sits well below the fold.
  const areaRow = "document.querySelectorAll('.mission-tree__title')[35]";
  const areaTitle = await page(areaRow + ".textContent");
  await page(areaRow + ".scrollIntoView({block:'center'})");
  await waitFor("scrollY > 300", "Scorrimento dell'area");
  const areaScroll = await scrollY();
  await page(areaRow + ".click()");
  await editor(areaTitle);
  assert.equal(await page("document.querySelector('.mission-page > a').textContent"), "← Torna a Lavoro");
  await click(".mission-page > a");
  await waitFor("location.hash==='#/settori/lavoro?panel=tasks' && document.querySelector('.world-nav [aria-current=page]')?.textContent==='Missioni e task'", "Ritorno alla sezione dell'area");
  await waitFor("Math.abs(scrollY-" + areaScroll + ")<=4", "Scorrimento dell'area ripristinato");
  await reload();
  await waitFor("Math.abs(scrollY-" + areaScroll + ")<=4", "Scorrimento dell'area dopo ricarica");
  near(await scrollY(), areaScroll, "Ricarica area");

  // 7 · Sottosezione di Percorsi e contenuti: anche il tipo selezionato sopravvive alla ricarica.
  await page("Array.from(document.querySelectorAll('.world-nav button')).find(e=>e.textContent==='Percorsi e contenuti').click()");
  await waitFor("document.querySelectorAll('.world-kind-selector button').length>1", "Tipi di contenuto");
  const kind = await page("document.querySelectorAll('.world-kind-selector button')[1].textContent");
  await page("document.querySelectorAll('.world-kind-selector button')[1].click()");
  await waitFor("location.hash.includes('kind=')", "Tipo nell'indirizzo");
  await reload();
  await waitFor("document.querySelector('.world-kind-selector [aria-pressed=true]')?.textContent===" + q(kind), "Tipo dopo ricarica");

  // 8 · Protezione bozze (Sprint 03.3) sul cambio di sezione, ora guidato dall'indirizzo.
  await page("Array.from(document.querySelectorAll('.world-nav button')).find(e=>e.textContent==='Missioni e task').click()");
  await waitFor("!!document.querySelector('.world-quick input[name=title]')", "Modulo rapido");
  const before = await hash();
  await page(`(()=>{const e=document.querySelector('.world-quick input[name=title]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Bozza ${suite}');
    e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await page("Array.from(document.querySelectorAll('.world-nav button')).find(e=>e.textContent==='Progetti').click()");
  await decision("cancel");
  await waitFor("location.hash===" + q(before), "Indirizzo invariato dopo Annulla");
  assert.equal(await page("document.querySelector('.world-quick input[name=title]').value"), "Bozza " + suite, "Bozza conservata");
  assert.equal(await page("document.querySelector('.world-nav [aria-current=page]').textContent"), "Missioni e task");
  await page("Array.from(document.querySelectorAll('.world-nav button')).find(e=>e.textContent==='Progetti').click()");
  await decision("discard");
  await waitFor("location.hash==='#/settori/lavoro?panel=projects'", "Sezione Progetti dopo Scarta");

  // 9 · Dal Command Center l'area si apre nuova, dall'inizio della pagina.
  await route("#/");
  await waitFor("document.querySelectorAll('.satellite').length===6", "Home");
  await route("#/settori/lavoro");
  await waitFor("document.querySelector('.world-nav [aria-current=page]')?.textContent==='Panoramica'", "Panoramica con indirizzo semplice");
  assert.equal(await scrollY(), 0);
  process.stdout.write("PASS: filtri, ricerca, rami, scorrimento, origine, modulo, sezione e tipo dell'area dopo ritorno e ricarica; bozze protette.\n");
});
