// Sprint 08.4 · missioni progettate e create dalla chat centrale di JARVIS, nel browser. Solo simulatore («[Simulatore]»,
// nessuna AI reale) su un database "audit" usa e getta. Percorso: conversazione esplorativa → «creami un piano» → bozza visiva
// → due revisioni a parole → frasi negative, citate e ipotetiche → «crea le missioni» → missione aperta dal risultato, nel
// mondo e nel Reattore con gli stessi ID → pulsante con risposta persa → bozza cambiata in un'altra finestra → clic e frase
// simultanei → bozza scartata → cambio account durante la risposta → telefono e finestra stretta.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import console from "node:console";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit(?:_[a-z0-9]+)?$/u, "Serve un database temporaneo dedicato «audit» o «audit_*»");
assert.equal(new URL(testUrl).hostname, "127.0.0.1");
const suite = randomUUID().slice(0, 6);
const q = JSON.stringify;
const report = { suite, steps: [], timings: [], ids: {} };
const portfolio = ["Sito portfolio online", "Definire contenuti", "Realizzare il sito", "Verificare e pubblicare", "Realizzare il sito e verificare e pubblicare"];

await withChrome("sprint-08-4", async (tools) => {
  try { await acceptance(tools); } catch (error) {
    // Stato al momento del guasto: schermata e testo della chat, per capire senza rilanciare.
    const { data } = await tools.cdp("Page.captureScreenshot", { format: "png" }).catch(() => ({ data: "" }));
    if (data) writeFileSync(join(process.cwd(), ".local", "sprint-08-4", "errore.png"), Buffer.from(data, "base64"));
    console.error(await tools.page("document.querySelector('.jv-chat__thread')?.innerText.slice(-1500) ?? 'chat chiusa'").catch(() => ""));
    throw error;
  }
});
console.log("Sprint 08.4 · collaudo browser completato: " + report.steps.length + " passi.");

async function acceptance({ page, waitFor, cdp, capture, press, viewport }) {
  const step = (text) => { report.steps.push(text); console.log("✓ " + text); };
  const api = (path, init) => page(`fetch(${q("/api" + path)}, ${init ? q(init) : "{}"}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`, true);
  const json = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const setValue = (selector, value) => `(()=>{const e=document.querySelector(${q(selector)});Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${q(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`;
  const active = async (title) => ((await api(`/tasks?active=true&q=${encodeURIComponent(title)}`)).body ?? []).filter((task) => task.title === title);
  const conversationId = () => page("sessionStorage.getItem('the-plan:jarvis:open-conversation')");
  const card = (status = "awaiting_confirmation") => `document.querySelector('.jv-draft[data-status=${status}]')`;
  const rows = (selector = card()) => page(`[...(${selector}?.querySelectorAll(':scope > .jv-draft__tree > .jv-draft__node .jv-draft__name') ?? [])].map((e) => e.firstChild.textContent.trim())`);
  const lastReply = () => page("[...document.querySelectorAll('.jv-ai__message[data-role=assistant]')].at(-1)?.innerText ?? ''");

  async function retire(titles) {
    for (const title of titles) for (const task of await active(title)) await api(`/tasks/${task.id}`, json("PATCH", { status: "CANCELLED" }));
  }

  async function openChat({ writable = true } = {}) {
    await page("document.querySelector('.reactor-toggle')?.click()");
    await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Reattore non aperto");
    // Sprint 09.0 · Consolle continua: la chat è la superficie permanente, il Dock la riporta davanti ai moduli.
    await page("document.querySelector('[data-dock-module=chat]').click()");
    await waitFor(`document.querySelector('.cc-scene')?.dataset.chatFront === 'true' && !!document.querySelector(${q(writable ? "#jarvis-ai-input:not([disabled])" : "#jarvis-ai-input")})`, "Chat non aperta");
  }

  async function newChat() {
    await waitFor("!!document.querySelector('.jv-b-strip__new:not([disabled])')", "«Nuova chat» non disponibile");
    await page("document.querySelector('.jv-b-strip__new').click()");
    await waitFor("document.querySelector('.jv-chat__title')?.textContent === 'Nuova chat' || !document.querySelector('.jv-ai__message')", "Nuova chat non aperta");
    await delay(300);
  }

  /** Invia dal composer come un utente e attende la fine della risposta (simulata). */
  async function send(text, { wait = true } = {}) {
    const before = await page("document.querySelectorAll('.jv-ai__message[data-role=assistant]').length");
    await page(setValue("#jarvis-ai-input", text));
    const started = Date.now();
    await page("document.querySelector('.jv-b-composer').requestSubmit()");
    if (!wait) return null;
    await waitFor(`document.querySelectorAll('.jv-ai__message[data-role=assistant]').length > ${before} && !document.querySelector('.jv-chat__stop') && !document.querySelector('.jv-ai__message[aria-busy=true]')`, "Risposta non completata: " + text);
    const totalMs = Date.now() - started;
    // Tempi misurati dal server (simulatore): provider, anteprima della bozza e applicazione, separati dal totale percepito.
    const server = JSON.parse(await page("JSON.stringify(performance.getEntriesByName('jarvis:terminal').at(-1)?.detail ?? null)") ?? "null");
    report.timings.push({ text, totalMs, ...(server ? { firstDeltaMs: server.firstDeltaMs, providerMs: server.providerMs ?? null, previewMs: server.previewMs ?? null, applyMs: server.applyMs ?? null } : {}) });
    await delay(400);
    return lastReply();
  }

  // Preparazione: ambiente di test, connessione simulata pronta, nessun piano portfolio attivo.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: testUrl });
  await waitFor("!!document.querySelector('.reactor-toggle')", "Home non disponibile");
  const environment = await api("/environment");
  assert.equal(environment.body.mode, "test");
  assert.match(environment.body.database, /^audit(?:_[a-z0-9]+)?$/u);
  assert.equal(environment.body.ai.realProviders, false, "Il collaudo automatico non usa provider reali");
  await retire(portfolio);
  const primary = await api("/ai/connections", json("POST", { provider: "mock", label: "Bozze " + suite }));
  assert.equal(primary.status, 201);
  await api(`/ai/connections/${primary.body.id}`, json("PATCH", { modes: { bilanciata: { model: "mock-bilanciato" } } }));
  // un secondo account simulato, per il cambio di account durante una risposta (passo M)
  const second = await api("/ai/connections", json("POST", { provider: "mock", label: "Altro account " + suite }));
  await api(`/ai/connections/${second.body.id}`, json("PATCH", { modes: { bilanciata: { model: "mock-bilanciato" } } }));
  await api(`/ai/connections/${primary.body.id}/activate`, json("POST", {}));
  await page("sessionStorage.clear()");
  await page("location.reload()");
  await waitFor("!!document.querySelector('.reactor-toggle')", "Ricarica non riuscita");
  await openChat();
  await newChat();
  const missionsBefore = await page("document.querySelector('.cc-topbar__stat')?.textContent ?? ''");

  // A · conversazione esplorativa: una domanda mirata, nessuna bozza.
  const explore = await send("Sto cercando di capire come organizzare il mio sito portfolio");
  assert.match(explore, /domanda/iu);
  assert.equal(await page("document.querySelectorAll('.jv-draft').length"), 0, "Una conversazione esplorativa non prepara bozze");
  step("Esplorazione: una sola domanda mirata, nessuna bozza");

  // B · richiesta diretta: bozza leggibile subito, nessuna missione salvata.
  await send("Creami un piano per fare un sito web portfolio");
  await waitFor(`${card()}?.innerText.includes('Sito portfolio online')`, "Bozza del portfolio non mostrata");
  assert.equal(await page(`${card()}.querySelector('.jv-draft__create').textContent`), "Crea missione con 3 sotto-missioni");
  assert.deepEqual(await rows(), ["Definire contenuti", "Realizzare il sito", "Verificare e pubblicare"]);
  assert.match(await page(`${card()}.querySelector('.jv-draft__head').innerText`), /Bozza[\s\S]*Lavoro[\s\S]*ipotesi/iu);
  assert.equal((await active("Sito portfolio online")).length, 0, "La bozza non salva missioni");
  assert.equal(await page("document.querySelectorAll('.jv-draft[data-status=awaiting_confirmation]').length"), 1);
  // la scheda sta subito dopo la risposta che la introduce
  assert.equal(await page(`${card()}.closest('li').previousElementSibling?.dataset.role`), "assistant");
  const before = { revision: await page(`${card()}.dataset.revision`), tree: await rows() };
  await page(`${card()}.scrollIntoView({ block: 'start' })`);
  await capture("1-bozza-desktop", 1440, 900);
  step("Richiesta diretta: bozza «Sito portfolio online» con 3 sotto-missioni, nessuna missione salvata");

  // Dettagli su richiesta, da tastiera: checklist e dipendenze.
  await page(`${card()}.querySelector('.jv-draft__node:nth-child(3) summary').focus()`);
  await press("Enter", 13);
  await waitFor(`${card()}.querySelector('.jv-draft__node:nth-child(3) details').open`, "I dettagli non si aprono da tastiera");
  const details = await page(`${card()}.querySelector('.jv-draft__node:nth-child(3) .jv-draft__detail').innerText`);
  assert.match(details, /Controllare il modulo contatti/u);
  assert.match(details, /Dopo\s+«Realizzare il sito»/u);
  await capture("2-dettagli-da-tastiera", 1440, 900);
  await press("Enter", 13);
  step("Dettagli su richiesta da tastiera: checklist «Controllare il modulo contatti» e dipendenza dichiarata");

  // C · due revisioni a parole: una sola scheda confermabile, la modifica è detta in una frase.
  await send("unisci le ultime due");
  await waitFor(`${card()}?.dataset.revision === '2'`, "Revisione 2 non mostrata");
  assert.deepEqual(await rows(), ["Definire contenuti", "Realizzare il sito e verificare e pubblicare"]);
  assert.match(await page(`${card()}.querySelector('.jv-draft__change').innerText`), /Aggiornata/u);
  assert.equal(await page(`${card()}.querySelector('.jv-draft__create').textContent`), "Crea missione con 2 sotto-missioni");
  await capture("3-revisione-unisci", 1440, 900);
  await send("i contenuti sono già pronti");
  await waitFor(`${card()}?.dataset.revision === '3'`, "Revisione 3 non mostrata");
  const after = { revision: "3", tree: await rows(), change: await page(`${card()}.querySelector('.jv-draft__change').innerText`) };
  assert.deepEqual(after.tree, ["Realizzare il sito e verificare e pubblicare"]);
  assert.equal(await page("document.querySelectorAll('.jv-draft[data-status=awaiting_confirmation]').length"), 1, "Una sola scheda confermabile per piano");
  report.revision = { before, after };
  step("Due revisioni a parole: «unisci le ultime due», «i contenuti sono già pronti» → una sola bozza, revisione 3");

  // Tempo disponibile ≠ stima: nessuna nuova revisione.
  const hours = await send("ho solo quattro ore");
  assert.match(hours, /4 ore a disposizione[\s\S]*stima/u);
  assert.equal(await page(`${card()}.dataset.revision`), "3");
  step("«Ho solo quattro ore»: tempo disponibile distinto dalla stima, proposta di ridurre il perimetro");

  // Dopo una ricarica la bozza è quella concordata e gli elementi tolti restano fuori.
  await page("location.reload()");
  await waitFor("!!document.querySelector('.reactor-toggle')", "Ricarica non riuscita");
  await openChat();
  await waitFor(`${card()}?.dataset.revision === '3'`, "Bozza non ritrovata dopo la ricarica");
  assert.deepEqual(await rows(), ["Realizzare il sito e verificare e pubblicare"]);
  assert.ok(!(await page(`${card()}.innerText`)).includes("Definire contenuti"));
  step("Ricarica: stessa bozza alla revisione 3, «Definire contenuti» resta esclusa");

  // D · negazioni, citazioni e ipotesi non creano nulla.
  for (const text of ["non creare le missioni", "se ti dicessi crea le missioni?", "«crea le missioni»", "cambia la prima in Pubblicare il sito e poi crea tutto"]) {
    await send(text);
    assert.equal((await active("Sito portfolio online")).length, 0, "Nessuna missione per: " + text);
  }
  await waitFor(`${card()}?.dataset.revision === '4'`, "«Cambia… e poi crea» deve solo modificare");
  assert.deepEqual(await rows(), ["Pubblicare il sito"]);
  step("Negazione, ipotesi, citazione e «cambia e poi crea»: nessuna missione, mostrata prima la revisione 4");

  // E · «crea le missioni»: salva esattamente l'ultima revisione mostrata, il fuoco resta nel composer.
  await page("document.querySelector('#jarvis-ai-input').focus()");
  const created = await send("crea le missioni");
  assert.match(created, /Creata «Sito portfolio online» con 1 sotto-missione in Lavoro/u);
  await waitFor(`!!${card("applied")}?.querySelector('button[data-task-id]')`, "Esito non mostrato nella scheda");
  assert.equal(await page("document.activeElement?.id"), "jarvis-ai-input", "Con la frase il fuoco resta nel composer");
  const rootId = await page(`${card("applied")}.querySelector('button[data-task-id]').dataset.taskId`);
  const childId = await page(`${card("applied")}.querySelector('.jv-draft__node[data-task-id]').dataset.taskId`);
  const root = (await api(`/tasks/${rootId}`)).body;
  assert.equal(root.title, "Sito portfolio online");
  assert.equal(root.areaId, "lavoro");
  assert.equal(root.priority, "HIGH");
  const child = (await api(`/tasks/${childId}`)).body;
  assert.equal(child.title, "Pubblicare il sito");
  assert.equal(child.parentId, rootId);
  assert.equal(child.estimatedMinutes, 600);
  assert.equal(child.dueOn ?? null, null, "Una scadenza non indicata resta aperta");
  assert.equal((await active("Sito portfolio online")).length, 1);
  assert.equal((await active("Definire contenuti")).length, 0, "Gli elementi tolti non vengono creati");
  report.ids.chat = { rootId, childId };
  await waitFor(`document.querySelector('.cc-topbar__stat')?.textContent !== ${q(missionsBefore)}`, "Conteggio del Reattore non aggiornato");
  await capture("4-creata-dalla-chat", 1440, 900);
  step(`«Crea le missioni»: creata la revisione 4 (radice ${rootId}), conteggio del Reattore aggiornato senza ricaricare`);

  // Stessa frase di nuovo: stesso esito, nessuna seconda copia.
  const again = await send("crea le missioni");
  assert.match(again, /già stata creata|nessuna seconda copia|non è confermabile|già creata/iu);
  assert.equal((await active("Sito portfolio online")).length, 1);
  step("Seconda «crea le missioni»: nessuna seconda copia");

  // F · aperta dal risultato (Reattore), poi nel mondo e nella vista Missioni con gli stessi ID.
  await page(`${card("applied")}.querySelector('button[data-task-id]').click()`);
  await waitFor(`!!document.querySelector('[data-projection="mission:${rootId}"]')`, "Missione non aperta nel Reattore");
  await delay(600);
  await capture("5-aperta-nel-reattore", 1440, 900);
  await page("document.querySelector('[data-dock-module=priorities]').click()");
  await waitFor(`!!document.querySelector('.mp-item[data-row="${rootId}"]')`, "La missione non è nella vista Missioni del Reattore");
  const worldHref = await page(`${card("applied")}.querySelector('a.jv-draft__world-link').getAttribute('href')`);
  assert.match(worldHref, new RegExp(`/missioni\\?task=${rootId}$`, "u"));
  await page(`location.hash = ${q(worldHref)}`);
  await waitFor("!!document.querySelector('[role=dialog]')", "Missione non aperta nel mondo");
  await waitFor(`(() => { const d = document.querySelector('[role=dialog]'); return d.innerText.includes('Sito portfolio online') || [...d.querySelectorAll('input, textarea')].some((e) => e.value === 'Sito portfolio online'); })()`, "Il mondo non mostra la missione creata");
  await capture("6-aperta-nel-mondo", 1440, 900);
  step(`Missione aperta dal risultato nel Reattore, nella vista Missioni e nel mondo con l'ID ${rootId}`);

  // G · pulsante con risposta persa dopo il salvataggio: stessa chiave, un solo albero, fuoco su «Apri missione».
  await page("location.hash = '#/'");
  await waitFor("!!document.querySelector('.reactor-toggle')", "Home non disponibile");
  await openChat();
  await newChat();
  const topicB = "preparare l'esame di storia " + suite;
  await send("Creami un piano per " + topicB);
  const titleB = "Preparare l'esame di storia " + suite;
  await waitFor(`${card()}?.innerText.includes(${q(titleB)})`, "Bozza generica non mostrata");
  await page(`(() => {
    window.__confirmKeys = []; window.__dropNext = true;
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).endsWith('/confirm') && init?.method === 'POST') {
        window.__confirmKeys.push(JSON.parse(init.body).confirmationKey);
        const response = await original(input, init);
        if (window.__dropNext) { window.__dropNext = false; await response.text(); throw new TypeError('Failed to fetch'); }
        return response;
      }
      return original(input, init);
    };
  })()`);
  await page(`${card()}.querySelector('.jv-draft__create').click()`);
  await waitFor(`!!${card("applied")}?.querySelector('button[data-task-id]')`, "Creazione dal pulsante non confermata");
  await waitFor("document.activeElement?.textContent === 'Apri missione'", "Dopo la creazione il fuoco deve andare su «Apri missione»");
  const keys = await page("window.__confirmKeys");
  assert.equal(keys.length, 2, "Un nuovo tentativo dopo la risposta persa");
  assert.equal(new Set(keys).size, 1, "Il nuovo tentativo riusa la stessa chiave");
  assert.equal((await active(titleB)).length, 1, "Un solo albero dopo la risposta persa");
  const rootB = await page(`${card("applied")}.querySelector('button[data-task-id]').dataset.taskId`);
  report.ids.button = { rootId: rootB };
  await capture("7-creata-dal-pulsante", 1440, 900);
  // un'altra finestra: conferma con un'altra chiave e frase «crea le missioni» → stesso esito
  const chatB = await conversationId();
  const [draftB] = (await api(`/ai/proposals?conversationId=${chatB}`)).body.filter((item) => item.kind === "missions");
  const other = await api(`/ai/proposals/${draftB.id}/confirm`, json("POST", { revision: draftB.revision, hash: draftB.hash, confirmationKey: randomUUID().replaceAll("-", "") }));
  assert.equal(other.status, 409);
  assert.equal(other.body.code, "already_applied");
  assert.equal(other.body.operation.id, draftB.result.operationId);
  assert.equal((await active(titleB)).length, 1);
  step("Pulsante: risposta persa dopo il salvataggio → stessa chiave, un solo albero; altra finestra → «già applicata», stesso esito");

  // H · un'altra finestra aggiorna la bozza: il clic non applica la versione vecchia, la frase nemmeno.
  await newChat();
  const topicC = "riordinare la libreria " + suite;
  const titleC = "Riordinare la libreria " + suite;
  await send("Creami un piano per " + topicC);
  await waitFor(`${card()}?.innerText.includes(${q(titleC)})`, "Bozza C non mostrata");
  const chatC = await conversationId();
  const shown = async () => (await api(`/ai/proposals?conversationId=${chatC}`)).body.filter((item) => item.kind === "missions" && item.status === "awaiting_confirmation")
    .map((item) => ({ proposalId: item.id, revision: item.revision, hash: item.hash }));
  const elsewhere = (content, drafts) => api(`/ai/conversations/${chatC}/messages`, json("POST", { content, idempotencyKey: randomUUID().replaceAll("-", ""), connectionId: primary.body.id, mode: "bilanciata", model: "mock-bilanciato", shownDrafts: drafts }));
  await elsewhere("togli la terza", await shown());
  assert.equal(await page(`${card()}.dataset.revision`), "1", "Questa finestra mostra ancora la revisione 1");
  await page(`${card()}.querySelector('.jv-draft__create').click()`);
  await waitFor(`${card()}?.dataset.revision === '2' && ${card()}.innerText.includes('revisione 2')`, "La revisione corrente non è stata presentata");
  assert.equal((await active(titleC)).length, 0, "Il clic su una revisione vecchia non crea nulla");
  await elsewhere("togli la seconda", await shown());
  const stale = await send("crea le missioni");
  assert.match(stale, /aggiornata \(revisione 3\)[\s\S]*non ho creato nulla/u);
  assert.equal((await active(titleC)).length, 0);
  await waitFor(`${card()}?.dataset.revision === '3'`, "Dopo la risposta la scheda mostra la revisione 3");
  await send("crea le missioni");
  await waitFor(`!!${card("applied")}`, "Revisione 3 non creata");
  assert.equal((await active(titleC)).length, 1);
  step("Altra finestra aggiorna la bozza: clic e frase sulla revisione vecchia non creano nulla, si presenta la corrente");

  // I · clic e frase nello stesso istante: un solo albero.
  await newChat();
  const titleD = "Imparare la chitarra " + suite;
  await send("Creami un piano per imparare la chitarra " + suite);
  await waitFor(`${card()}?.innerText.includes(${q(titleD)})`, "Bozza D non mostrata");
  const chatD = await conversationId();
  const [draftD] = (await api(`/ai/proposals?conversationId=${chatD}`)).body.filter((item) => item.kind === "missions");
  await page(`Promise.all([
    Promise.resolve(document.querySelector('.jv-draft[data-status=awaiting_confirmation] .jv-draft__create').click()),
    fetch('/api/ai/conversations/${chatD}/messages', ${q(json("POST", { content: "crea le missioni", idempotencyKey: randomUUID().replaceAll("-", ""), connectionId: primary.body.id, mode: "bilanciata", model: "mock-bilanciato", shownDrafts: [{ proposalId: draftD.id, revision: draftD.revision, hash: draftD.hash }] }))}).then((r) => r.text()),
  ])`, true);
  await waitFor(`!!${card("applied")}`, "Bozza D non creata");
  await delay(500);
  assert.equal((await active(titleD)).length, 1, "Clic e frase simultanei: un solo albero");
  assert.equal((await api(`/ai/operations?proposalId=${draftD.id}`)).body.filter((item) => item.status === "applied").length, 1);
  step("Clic e «crea le missioni» simultanei: una sola applicazione");

  // L · scartare lascia libera la conversazione.
  await newChat();
  const titleE = "Organizzare il trasloco " + suite;
  await send("Creami un piano per organizzare il trasloco " + suite);
  await waitFor(`${card()}?.innerText.includes(${q(titleE)})`, "Bozza E non mostrata");
  await page(`[...${card()}.querySelectorAll('button')].find((b) => b.textContent === 'Scarta').click()`);
  await waitFor(`!!${card()}?.querySelector('.jv-draft__danger')`, "Conferma dello scarto non mostrata");
  await page(`${card()}.querySelector('.jv-draft__danger').click()`);
  await waitFor(`!!${card("rejected")}`, "Bozza non scartata");
  assert.equal(await page("document.activeElement?.id"), "jarvis-ai-input");
  const afterReject = await send("crea le missioni");
  assert.match(afterReject, /scartata: non ho creato nulla/u);
  assert.equal((await active(titleE)).length, 0, "Una bozza scartata non viene creata");
  const free = await send("Sto pensando a come organizzare la settimana");
  assert.match(free, /domanda/iu);
  step("Bozza scartata: nulla creato, la conversazione prosegue normalmente");

  // M · cambio account durante la risposta: la bozza resta della sua chat e non si crea da un'altra.
  await newChat();
  const titleF = "Preparare la maratona " + suite;
  await send("Creami un piano per preparare la maratona " + suite, { wait: false });
  await waitFor("!!document.querySelector('.jv-chat__stop')", "Risposta non partita");
  const chatF = await waitFor("sessionStorage.getItem('the-plan:jarvis:open-conversation')", "Conversazione F sconosciuta");
  // selettore account accanto al composer (Consolle B)
  await page("document.querySelector('.jv-b-account-btn').click()");
  await waitFor("!!document.querySelector('#jarvis-account-popover')", "Selettore account non aperto");
  await page(`[...document.querySelectorAll('.jv-b-popover__option')].find((b) => b.textContent.includes(${q("Altro account " + suite)})).click()`);
  await waitFor(`document.querySelector('.jv-b-account-btn')?.textContent.includes(${q("Altro account " + suite)})`, "Account non cambiato");
  await page("document.querySelector('#jarvis-account-popover') && document.querySelector('.jv-b-account-btn').click()");
  // la risposta prosegue nella sua chat: si può scrivere con l'altro account quando termina
  await waitFor("!!document.querySelector('.jv-ai__elsewhere')", "La risposta in corso nell'altra chat non è segnalata");
  await waitFor("!document.querySelector('.jv-ai__elsewhere')", "Risposta F non conclusa");
  assert.equal((await api(`/ai/conversations/${chatF}`)).body.generating, false);
  await delay(400);
  const otherChat = await send("crea le missioni");
  assert.doesNotMatch(otherChat, /^Creata/u);
  assert.equal((await active(titleF)).length, 0, "Da un altro account non si crea la bozza di un'altra chat");
  // la chat F riaperta (per esempio dopo una ricarica) mentre è attivo l'altro account: si legge, ma non si crea
  await page(`sessionStorage.setItem('the-plan:jarvis:open-conversation', ${q(chatF)})`);
  await page("location.reload()");
  await waitFor("!!document.querySelector('.reactor-toggle')", "Ricarica non riuscita");
  await openChat({ writable: false });
  await waitFor(`${card()}?.innerText.includes(${q(titleF)})`, "Bozza F non visibile nella sua chat");
  await waitFor(`${card()}.querySelector('.jv-draft__create').disabled && ${card()}.innerText.includes('altro account')`, "La scheda di un'altra chat deve essere bloccata");
  await api(`/ai/connections/${primary.body.id}/activate`, json("POST", {}));
  step("Cambio account durante la risposta: la bozza resta nella sua chat, bloccata da un altro account, nulla creato");

  // N · lettura durante lo streaming: chi legge più in alto non viene spostato.
  await page(`location.reload()`);
  await waitFor("!!document.querySelector('.reactor-toggle')", "Ricarica non riuscita");
  await openChat();
  await newChat();
  for (const text of ["Sto pensando a come organizzare lo studio", "Sto pensando a come dividere le giornate", "Sto pensando a come tenere il ritmo"]) await send(text);
  await send("Creami un piano per scrivere la tesi " + suite, { wait: false });
  await waitFor("!!document.querySelector('.jv-chat__stop')", "Risposta non partita");
  await page("(() => { const l = document.querySelector('.jv-chat__thread'); l.scrollTop = 0; l.dispatchEvent(new Event('scroll')); })()");
  await waitFor("!document.querySelector('.jv-chat__stop') && !!document.querySelector('.jv-draft[data-status=awaiting_confirmation]')", "Bozza non arrivata");
  await delay(500);
  const scrollTop = await page("document.querySelector('.jv-chat__thread').scrollTop");
  assert.ok(scrollTop < 40, `La lettura è stata spostata (scrollTop ${scrollTop})`);
  assert.ok(await page("!!document.querySelector('.jv-latest')"), "Manca «Ultima risposta»");
  await page("document.querySelector('.jv-latest').click()");
  await delay(300);
  step("Streaming e arrivo della bozza non spostano chi sta leggendo più in alto; «Ultima risposta» riporta giù");

  // O · telefono (390×844) e finestra stretta: albero leggibile, nessuno scorrimento orizzontale, azioni raggiungibili.
  const chatTesi = await conversationId();
  for (const [name, width, height, mobile] of [["8-telefono", 390, 844, true], ["9-finestra-stretta", 700, 900, false]]) {
    await viewport(width, height, mobile, testUrl);
    await page(`sessionStorage.setItem('the-plan:jarvis:open-conversation', ${q(chatTesi)})`);
    await page("location.reload()");
    await waitFor("!!document.querySelector('.reactor-toggle')", "Home non disponibile");
    await openChat();
    await waitFor(`${card()}?.innerText.includes(${q("Scrivere la tesi " + suite)})`, "Bozza non visibile su " + name);
    assert.equal(await page("document.querySelector('.jv-chat').dataset.narrow"), "true");
    await page(`${card()}.scrollIntoView({ block: 'start' })`);
    await delay(300);
    const overflow = await page(`(() => { const c = ${card()}; return { card: c.scrollWidth - c.clientWidth, names: [...c.querySelectorAll('.jv-draft__name')].map((e) => e.scrollWidth - e.clientWidth), thread: document.querySelector('.jv-chat__thread').scrollWidth - document.querySelector('.jv-chat__thread').clientWidth }; })()`);
    assert.ok(overflow.card <= 1 && overflow.thread <= 1 && overflow.names.every((value) => value <= 1), name + ": testo tagliato " + JSON.stringify(overflow));
    const button = await page(`${card()}.querySelector('.jv-draft__create').getBoundingClientRect().toJSON()`);
    assert.ok(button.height >= 38 && button.width > width * 0.5, name + ": azione primaria troppo piccola");
    // azioni secondarie su una riga sola, con il nome accessibile completo anche se l'etichetta visibile è breve
    const secondary = await page(`[...${card()}.querySelectorAll('.jv-draft__actions > button:not(.jv-draft__create)')].map((b) => ({ text: b.textContent, height: b.getBoundingClientRect().height, wraps: b.scrollHeight > b.clientHeight + 1 }))`);
    assert.deepEqual(secondary.map((b) => b.text), ["Scarta", "Modifica scrivendo"], name + ": azioni secondarie");
    assert.ok(secondary.every((b) => b.height < 48 && !b.wraps), name + ": etichetta delle azioni su più righe " + JSON.stringify(secondary));
    await capture(name, width, height);
  }
  step("Telefono 390×844 e finestra stretta 700×900: albero leggibile, nessun testo tagliato, azione primaria a tutta larghezza");

  writeFileSync(join(process.cwd(), ".local", "sprint-08-4", "report.json"), JSON.stringify(report, null, 2));
}
