// Sprint 09.0 · Consolle continua del Reattore e chat centrale di JARVIS, nel browser. Solo simulatore («[Simulatore]»,
// nessuna AI reale) su un database "audit" usa e getta, con account e conversazioni sintetiche create dal collaudo.
// Percorsi: ingresso (caricamento lento, nessun account, account da ricollegare, cronologia, «Nuova chat» durante il
// ripristino) → composer (crescita, IME, doppio Invio, invio non confermato con la stessa chiave) → chat aperte e account
// (bozze per chat e per account, titoli uguali, lettura, Interrompi mirato, chiusura dell'ultima scheda) → dimostrazione
// finale (risposta lunga con bozza mentre si consulta un Dossier, revisione, conferma e Dossier corrispondente) → moduli,
// Escape, layout precedenti, collegamento diretto → telefono 390×844, finestra stretta 520×900 e altezza ridotta.
// Esecuzione: con API (THE_PLAN_AI_MOCK=1, database «audit») e Vite avviati, `node apps/web/test/browser/reactor-console.mjs`.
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
const report = { suite, steps: [], expectedErrors: [], measures: {}, ids: {} };
const output = join(process.cwd(), ".local", "sprint-09-0");

await withChrome("sprint-09-0", async (tools) => {
  try { await acceptance(tools); } catch (error) {
    const { data } = await tools.cdp("Page.captureScreenshot", { format: "png" }).catch(() => ({ data: "" }));
    if (data) writeFileSync(join(output, "errore.png"), Buffer.from(data, "base64"));
    console.error(await tools.page("document.querySelector('.jv-b')?.innerText.slice(-1200) ?? 'chat assente'").catch(() => ""));
    throw error;
  } finally {
    writeFileSync(join(output, "report.json"), JSON.stringify(report, null, 2));
  }
});
console.log("Sprint 09.0 · collaudo della Consolle completato: " + report.steps.length + " passi.");

async function acceptance({ cdp, page, waitFor, capture, press, viewport }) {
  const step = (text) => { report.steps.push(text); console.log("✓ " + text); };
  const api = (path, init) => page(`fetch(${q("/api" + path)}, ${init ? q(init) : "{}"}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`, true);
  const json = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const key = () => randomUUID().replaceAll("-", "");
  const input = "#jarvis-ai-input";
  const value = () => page(`document.querySelector(${q(input)})?.value ?? null`);
  const shownId = () => page("sessionStorage.getItem('the-plan:jarvis:open-conversation')");
  const tabs = () => page("[...document.querySelectorAll('.jv-b-tab')].map((t) => ({ title: t.querySelector('.jv-b-tab__title').textContent, active: t.dataset.active === 'true', current: t.querySelector('[aria-current=true]') !== null }))");
  const thread = ".jv-chat__thread";
  const card = (status = "awaiting_confirmation") => `document.querySelector('.jv-draft[data-status=${status}]')`;
  const rows = (selector = card()) => page(`[...(${selector}?.querySelectorAll(':scope > .jv-draft__tree > .jv-draft__node .jv-draft__name') ?? [])].map((e) => e.firstChild.textContent.trim())`);
  const focused = () => page("document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName");
  const chatFront = () => page("document.querySelector('.cc-scene')?.dataset.chatFront === 'true'");
  const open = () => page("document.querySelector('.cc-scene')?.dataset.open === 'true'");

  /** Scrive come un utente (testo inserito nel campo con il fuoco, eventi reali di input). */
  async function type(text) {
    await page(`document.querySelector(${q(input)}).focus()`);
    await cdp("Input.insertText", { text });
  }
  async function clearComposer() {
    await page(`(() => { const e = document.querySelector(${q(input)}); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(e, ''); e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  }
  async function reload(hashOrNull = null) {
    if (hashOrNull) await page(`location.hash = ${q(hashOrNull)}`);
    // Sprint 09.4 · si attende la pagina nuova (il segno sparisce con la ricarica), non il pulsante della pagina che sta uscendo.
    await page("window.__reloading = true; location.reload()");
    await waitFor("!window.__reloading && document.readyState === 'complete' && !!document.querySelector('.reactor-toggle')", "Ricarica non riuscita");
  }
  async function openReactor() {
    await page("document.querySelector('.reactor-toggle').click()");
    await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true' && !!document.querySelector('#jarvis-ai-input')", "Reattore non aperto");
  }
  async function closeReactor() {
    await page("document.querySelector('.cc-topbar__close').click()");
    await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'false'", "Reattore non chiuso");
  }
  async function selectTab(title, index = 0) {
    await page(`[...document.querySelectorAll('.jv-b-tab__select')].filter((b) => b.querySelector('.jv-b-tab__title').textContent === ${q(title)})[${index}].click()`);
  }
  async function chooseAccount(label) {
    await page("document.querySelector('.jv-b-account-btn').click()");
    await waitFor("!!document.querySelector('#jarvis-account-popover')", "Selettore account non aperto");
    await page(`[...document.querySelectorAll('.jv-b-popover__option')].find((b) => b.textContent.includes(${q(label)})).click()`);
    await waitFor(`document.querySelector('.jv-b-account-btn')?.textContent.includes(${q(label)}) && !document.querySelector('#jarvis-ai-input').disabled`, "Account non cambiato: " + label);
    await press("Escape", 27);
    await waitFor("!document.querySelector('#jarvis-account-popover')", "Il selettore non si chiude con Escape");
    assert.equal(await open(), true, "Escape sul selettore account non deve chiudere il Reattore");
  }
  /**
   * Sprint 09.4 · Invio dal composer come un utente: prima che parta l'Invio, nessun menu o selettore resta aperto e il
   * fuoco è davvero nel campo (prima l'Invio poteva finire su un'opzione del menu appena chiuso).
   */
  async function submit() {
    await waitFor("!document.querySelector('#jarvis-account-popover, #jarvis-history-popover, [data-jv-popover=open], .cc-dock-menu')", "Un menu è ancora aperto prima dell'invio");
    if (await page(`document.activeElement?.id !== ${q(input.slice(1))}`)) await page(`document.querySelector(${q(input)}).focus()`);
    await waitFor(`document.activeElement?.id === ${q(input.slice(1))} && !document.activeElement.disabled`, "Il fuoco non è nel composer prima dell'invio");
    await press("Enter", 13);
  }
  async function dockTool(label) {
    await page("document.querySelector('[data-dock-module=tools]').click()");
    await waitFor("!!document.querySelector('.cc-dock-menu')", "Menu Strumenti non aperto");
    await page(`[...document.querySelectorAll('.cc-dock-menu button')].find((b) => b.textContent.includes(${q(label)})).click()`);
    await waitFor("!document.querySelector('.cc-dock-menu')", "Il menu Strumenti non si chiude dopo la scelta");
  }
  /** Sprint 09.4 · un Dossier dal Dock: la sua pillola se è l'unico, altrimenti il menu «Dossier · N». */
  async function dockDossier(taskId) {
    if (await page(`!!document.querySelector('[data-dock-module="mission:${taskId}"]')`)) {
      await page(`document.querySelector('[data-dock-module="mission:${taskId}"]').click()`);
      return;
    }
    await page("document.querySelector('[data-dock-module=dossiers]').click()");
    await waitFor(`!!document.querySelector('.cc-dock-menu [data-menu-item="${taskId}"]')`, "Dossier assente dal menu del Dock");
    await page(`document.querySelector('.cc-dock-menu [data-menu-item="${taskId}"]').click()`);
  }
  async function waitIdle(label) {
    await waitFor("!document.querySelector('.jv-chat__stop') && !document.querySelector('.jv-ai__message[aria-busy=true]')", "Risposta non conclusa: " + label);
  }
  async function serverMessages(conversationId) {
    return (await api(`/ai/conversations/${conversationId}?limit=40`)).body.messages;
  }

  // Preparazione: ambiente di test, tre account simulati (uno sarà da ricollegare), conversazioni sintetiche.
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: testUrl });
  await waitFor("!!document.querySelector('.reactor-toggle')", "Home non disponibile");
  const environment = await api("/environment");
  assert.equal(environment.body.mode, "test");
  assert.equal(environment.body.ai.realProviders, false, "Il collaudo automatico non usa provider reali");
  const account = async (label) => {
    const created = await api("/ai/connections", json("POST", { provider: "mock", label }));
    assert.equal(created.status, 201);
    await api(`/ai/connections/${created.body.id}`, json("PATCH", { modes: { bilanciata: { model: "mock-bilanciato" } } }));
    return created.body;
  };
  const alfa = await account("Alfa " + suite);
  const beta = await account("Beta, account sintetico con un nome lungo per il selettore " + suite);
  const gamma = await account("Gamma da ricollegare " + suite);
  const seeded = async (title, text) => {
    const created = (await api("/ai/conversations", json("POST", { title }))).body;
    await api(`/ai/conversations/${created.id}/messages`, json("POST", { content: text, idempotencyKey: key(), connectionId: alfa.id, mode: "bilanciata", model: "mock-bilanciato" }));
    return created.id;
  };
  await api(`/ai/connections/${alfa.id}/activate`, json("POST", {}));
  // Sprint 09.4 · almeno una missione aperta per i passi «Missioni → Dossier» (il database di prova può non averne).
  const seededMission = await api("/tasks", json("POST", { title: "Missione del collaudo " + suite }));
  assert.equal(seededMission.status, 201, "Missione di prova non creata");
  report.ids.mission = seededMission.body.id;
  const same = "Titolo uguale " + suite;
  const longTitle = "Una conversazione dal titolo molto lungo che deve restare riconoscibile nella striscia " + suite;
  const chatLong = await seeded(longTitle, "Sto pensando a come organizzare lo studio");
  const chatB = await seeded(same, "Sto pensando a come tenere il ritmo");
  const chatA = await seeded(same, "Sto pensando a come dividere le giornate");
  report.ids.conversations = { chatA, chatB, chatLong };
  await page("sessionStorage.clear(); localStorage.removeItem('the-plan.workspace-layout.v1')");
  await reload();

  // A1 · stato degli account lento: nessun lampo «Collega un account», poi il composer è pronto da tastiera.
  await page(`(() => {
    const original = window.fetch.bind(window);
    window.__slowStatus = true;
    window.fetch = async (input, init) => {
      if (window.__slowStatus && String(input).endsWith('/api/ai/status')) await new Promise((resolve) => setTimeout(resolve, 1500));
      return original(input, init);
    };
  })()`);
  const opened = Date.now();
  await openReactor();
  await delay(400);
  const loading = await page("({ connect: !!document.querySelector('.jv-b-empty__connect'), account: document.querySelector('.jv-b-account-btn').textContent, placeholder: document.querySelector('#jarvis-ai-input').placeholder })");
  assert.equal(loading.connect, false, "Durante il caricamento non deve comparire «Collega un account»");
  assert.match(loading.account, /Caricamento account/u);
  await capture("01-caricamento-account", 1440, 900);
  await waitFor("document.activeElement?.id === 'jarvis-ai-input'", "Composer non pronto da tastiera dopo il caricamento lento");
  report.measures.slowStatusToComposerMs = Date.now() - opened;
  step(`Caricamento lento (1,5 s): «${loading.account.trim()}», nessun «Collega un account»; composer pronto da tastiera in ${report.measures.slowStatusToComposerMs} ms`);

  // A2 · cronologia esistente: riprende l'ultima conversazione dell'account, una sola volta e selezionata nella striscia.
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(chatA)}`, "Ultima conversazione non ripresa");
  const firstTabs = await tabs();
  assert.equal(firstTabs.filter((tab) => tab.active).length, 1, "Una sola scheda attiva");
  assert.equal(firstTabs.filter((tab) => tab.title === same).length, 2, "Titoli uguali: due schede distinte per ID");
  assert.ok(firstTabs.some((tab) => tab.title === longTitle), "Titolo lungo presente");
  assert.ok(firstTabs.every((tab) => !tab.title.startsWith("Nuova conversazione")), "Le conversazioni vuote non entrano nella striscia");
  // l'attiva si riconosce anche senza colore: aria-current e stile del bordo
  assert.equal(firstTabs.find((tab) => tab.active).current, true);
  step("Cronologia: ripresa l'ultima conversazione una sola volta; titoli uguali distinti, attiva marcata con aria-current");

  // A3 · «Nuova chat» durante un ripristino lento non viene annullata.
  await closeReactor();
  await page(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).includes(${q("/api/ai/conversations/" + chatA)})) await new Promise((resolve) => setTimeout(resolve, 1200));
      return original(input, init);
    };
  })()`);
  await page("window.__slowStatus = false");
  await reload();
  await page(`(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).includes(${q("/api/ai/conversations/" + chatA)})) await new Promise((resolve) => setTimeout(resolve, 1200));
      return original(input, init);
    };
  })()`);
  await openReactor();
  await waitFor("!!document.querySelector('.jv-b-strip__new:not([disabled])')", "«Nuova chat» non disponibile");
  await page("document.querySelector('.jv-b-strip__new').click()");
  await delay(1800);
  assert.equal(await page("document.querySelectorAll('.jv-ai__message').length"), 0, "Il ripristino ha sostituito la «Nuova chat» scelta");
  step("«Nuova chat» premuta mentre il ripristino è in corso: resta una chat nuova");

  // A4 · account da ricollegare: azione vicino al campo verso Connessioni, il testo scritto resta.
  await chooseAccount("Gamma da ricollegare " + suite);
  await type("#mock:expire prova");
  await submit();
  await waitFor("document.querySelector('.jv-chat__ready')?.textContent.includes('Apri Connessioni')", "Azione di recupero non mostrata");
  report.expectedErrors.push("Credenziali scadute dell'account Gamma (#mock:expire)");
  await type("Testo scritto prima di ricollegare");
  const kept = await value();
  await page("[...document.querySelectorAll('.jv-chat__ready button')].find((b) => b.textContent === 'Apri Connessioni').click()");
  await waitFor("document.querySelector('[data-projection=jarvis]')?.dataset.active === 'true'", "Connessioni non aperta");
  await capture("02-ricollega-connessioni", 1440, 900);
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Escape non riporta alla chat");
  assert.equal(await open(), true);
  assert.equal(await value(), kept, "Il testo scritto prima di andare in Connessioni deve restare");
  await clearComposer();
  step("Account da ricollegare: «Apri Connessioni» accanto al campo; Escape riporta alla chat con il testo intatto");

  // A5 · account pronto senza conversazioni.
  await chooseAccount("Beta, account sintetico");
  assert.equal(await page("document.querySelectorAll('.jv-ai__message').length"), 0);
  assert.equal((await tabs()).length, 0, "Un account senza conversazioni non eredita le chat vuote di altri");
  assert.equal(await page("document.querySelector('#jarvis-ai-input').disabled"), false);
  await capture("03-ingresso-vuoto", 1440, 900);
  step("Account pronto senza conversazioni: ingresso vuoto, striscia vuota, composer attivo");

  // B · composer: crescita con limite, IME, doppio Invio in una chat nuova, invio non confermato.
  await type(Array.from({ length: 14 }, (_, i) => `Riga ${i + 1} di un messaggio lungo`).join("\n"));
  const grown = await page("(() => { const e = document.querySelector('#jarvis-ai-input'); const s = document.querySelector('.jv-chat__send').getBoundingClientRect(); return { height: e.clientHeight, scroll: e.scrollHeight, sendVisible: s.bottom <= innerHeight && s.top >= 0 }; })()");
  assert.ok(grown.height <= 190 && grown.scroll > grown.height && grown.sendVisible, "Il composer cresce fino a un limite e poi scorre: " + q(grown));
  await clearComposer();
  await type("composizione IME");
  await page(`document.querySelector(${q(input)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true }))`);
  await delay(300);
  assert.equal(await value(), "composizione IME", "Invio durante la composizione IME non deve inviare");
  await clearComposer();
  // doppio Invio sincrono in una chat nuova: un solo messaggio, una sola conversazione
  await chooseAccount("Alfa " + suite);
  await page("document.querySelector('.jv-b-strip__new').click()");
  await waitFor("document.querySelectorAll('.jv-ai__message').length === 0", "Chat nuova non pronta");
  // l'elenco è limitato alle più recenti: si contano gli ID nuovi, non la lunghezza
  const before = new Set((await api("/ai/conversations")).body.map((item) => item.id));
  await type("Sto pensando a come preparare la settimana " + suite);
  await page("(() => { const f = document.querySelector('.jv-b-composer'); f.requestSubmit(); f.requestSubmit(); })()");
  await waitFor("!!sessionStorage.getItem('the-plan:jarvis:open-conversation') && document.querySelectorAll('.jv-ai__message[data-role=assistant]').length === 1", "Risposta non arrivata");
  await waitIdle("doppio invio");
  const doubleId = await shownId();
  assert.equal((await api("/ai/conversations")).body.filter((item) => !before.has(item.id)).length, 1, "Doppio invio: una sola conversazione nuova");
  assert.equal((await serverMessages(doubleId)).filter((m) => m.role === "user").length, 1, "Doppio invio: un solo messaggio utente");
  // invio con esito incerto: la richiesta arriva al server ma la risposta si perde → «Riprova» con la stessa chiave
  await page(`(() => {
    window.__sendKeys = []; window.__dropNextSend = true;
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).endsWith('/messages') && init?.method === 'POST') {
        window.__sendKeys.push(JSON.parse(init.body).idempotencyKey);
        if (window.__dropNextSend) { window.__dropNextSend = false; throw new TypeError('Failed to fetch'); }
      }
      return original(input, init);
    };
  })()`);
  await type("Sto pensando a una revisione del mese " + suite);
  await submit();
  await waitFor("document.querySelector('.jv-ai__decision')?.textContent.includes('Invio non confermato')", "Esito incerto non segnalato");
  report.expectedErrors.push("Invio con risposta persa simulata (TypeError: Failed to fetch)");
  assert.equal(await value(), "Sto pensando a una revisione del mese " + suite, "Il testo non accettato torna nel composer");
  await page("[...document.querySelectorAll('.jv-ai__decision button')].find((b) => b.textContent === 'Riprova').click()");
  await waitFor(`document.querySelectorAll('.jv-ai__message[data-role=user]').length === 2`, "Riprova non riuscito");
  await waitIdle("riprova");
  const sendKeys = await page("window.__sendKeys");
  assert.equal(sendKeys.length, 2);
  assert.equal(new Set(sendKeys).size, 1, "Riprova usa la chiave del tentativo originario");
  assert.equal((await serverMessages(doubleId)).filter((m) => m.role === "user").length, 2, "Sul server due messaggi utente, nessun doppione");
  step("Composer: crescita fino a 190 px poi scorrimento; nessun invio durante IME; doppio Invio → 1 conversazione e 1 messaggio; invio incerto → «Riprova» con la stessa chiave, nessun doppione");

  // C · percorso delle chat aperte con due account.
  await reload();
  await openReactor();
  await waitFor("document.querySelectorAll('.jv-b-tab').length >= 3", "Striscia non pronta");
  await selectTab(same, 1);
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(chatA)} || sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(chatB)}`, "Chat A non aperta");
  const idA = await shownId();
  assert.ok((await tabs()).length >= 3, "Selezionare una scheda non chiude le altre");
  await type("#mock:long Creami un piano per riordinare la cantina " + suite);
  await submit();
  await waitFor("!!document.querySelector('.jv-chat__stop')", "Risposta lunga non partita");
  await waitFor(`(() => { const l = document.querySelector(${q(thread)}); return l.scrollHeight - l.clientHeight > 900; })()`, "Risposta lunga troppo corta per la prova di lettura");
  await page(`(() => { const l = document.querySelector(${q(thread)}); l.scrollTop = 320; l.dispatchEvent(new Event('scroll')); })()`);
  await delay(200);
  const readingA = await page(`document.querySelector(${q(thread)}).scrollTop`);
  // B mentre A risponde: due righe non inviate
  const idB = idA === chatA ? chatB : chatA;
  await selectTab(same, (await tabs()).filter((tab) => tab.title === same).findIndex((tab) => !tab.active));
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(idB)}`, "Chat B non aperta");
  assert.equal(await page("!!document.querySelector('.jv-chat__stop')"), false, "In B non c'è Interrompi: la risposta è di A");
  assert.ok((await tabs()).some((tab) => !tab.active && tab.title === same), "A resta nella striscia");
  assert.equal(await page("!!document.querySelector('.jv-b-tab__busy')"), true, "La striscia segnala la risposta in corso in A");
  await type("Prima riga della bozza di B\nSeconda riga della bozza di B");
  const draftB = await value();
  // Missioni e un Dossier sopra la chat, poi ritorno con un gesto
  await page("document.querySelector('[data-dock-module=priorities]').click()");
  await waitFor("document.querySelector('[data-projection=priorities]')?.dataset.active === 'true' && !!document.querySelector('[data-projection=priorities] .cc-mission__task-title')", "Missioni non aperta");
  await page("document.querySelector('[data-projection=priorities] .cc-mission__task-title').click()");
  await waitFor("!!document.querySelector('[data-projection^=\"mission:\"][data-active=true] input[name=title]')", "Dossier non aperto");
  await capture("04-dossier-sopra-la-chat", 1440, 900);
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Escape non riporta alla chat");
  assert.equal(await open(), true, "Un solo Escape: dal modulo alla chat, il Reattore resta aperto");
  assert.equal(await value(), draftB, "Le due righe di B sono ancora lì");
  await waitFor("document.activeElement?.id === 'jarvis-ai-input'", "Il fuoco torna nel composer");
  // ritorno in A: testo, autore, modello, stato finale e posizione di lettura
  await selectTab(same, (await tabs()).filter((tab) => tab.title === same).findIndex((tab) => !tab.active));
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(idA)}`, "Ritorno in A non riuscito");
  await delay(300);
  const backA = await page(`document.querySelector(${q(thread)}).scrollTop`);
  assert.ok(Math.abs(backA - readingA) <= 2, `Posizione di lettura di A non ritrovata (${readingA} → ${backA})`);
  await waitIdle("A");
  await waitFor(`!!${card()}`, "Bozza di A non arrivata");
  await delay(400);
  const endA = await page(`document.querySelector(${q(thread)}).scrollTop`);
  assert.ok(Math.abs(endA - readingA) <= 2, `Fine dello stream e bozza hanno spostato la lettura (${readingA} → ${endA})`);
  const lastA = (await serverMessages(idA)).at(-1);
  assert.equal(lastA.status, "completed");
  assert.equal(lastA.connectionId ?? alfa.id, alfa.id);
  assert.equal(await page("document.querySelector('.jv-b-account-btn').textContent.includes('Mock bilanciato')"), true, "Il modello mostrato è quello effettivo");
  assert.equal(await value(), "", "A non riceve la bozza di B");
  step(`Chat aperte: risposta lunga in A, due righe in B, Missioni e Dossier sopra la chat, Escape → B intatta; ritorno in A alla stessa posizione (${readingA}px) anche a fine stream e con la bozza arrivata`);

  // cambio account: niente di Alfa nella superficie di Beta; ritorno ad Alfa e cronologia senza doppioni nella striscia
  await page("document.querySelector('.jv-b-strip__new').click()");
  await waitFor("document.querySelectorAll('.jv-ai__message').length === 0", "Chat nuova non pronta");
  await type("Testo privato della nuova chat di Alfa");
  await chooseAccount("Beta, account sintetico");
  const betaSurface = await page("({ value: document.querySelector('#jarvis-ai-input').value, cards: document.querySelectorAll('.jv-draft').length, messages: document.querySelectorAll('.jv-ai__message').length, tabs: document.querySelectorAll('.jv-b-tab').length })");
  assert.deepEqual(betaSurface, { value: "", cards: 0, messages: 0, tabs: 0 }, "Bozze, proposte o messaggi di Alfa nella superficie di Beta: " + q(betaSurface));
  await type("Bozza di Beta");
  await chooseAccount("Alfa " + suite);
  await waitFor("document.querySelector('#jarvis-ai-input').value === 'Testo privato della nuova chat di Alfa' || document.querySelectorAll('.jv-ai__message').length > 0", "Superficie di Alfa non ripristinata");
  assert.notEqual(await value(), "Bozza di Beta", "La bozza di Beta non entra in Alfa");
  await page("document.querySelector('.jv-b-strip__history').click()");
  await waitFor("!!document.querySelector('#jarvis-history-popover')", "Cronologia non aperta");
  await page(`[...document.querySelectorAll('#jarvis-history-popover .jv-chat__list button')].find((b) => b.querySelector('span').textContent === ${q(longTitle)}).click()`);
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(chatLong)}`, "Conversazione non riaperta dalla cronologia");
  const reopened = await tabs();
  assert.equal(reopened.filter((tab) => tab.title === longTitle).length, 1, "Riaperta dalla cronologia: una sola scheda");
  assert.equal(reopened.filter((tab) => tab.active).length, 1);
  step("Cambio account: niente di Alfa in Beta (testo, schede, messaggi, bozze); ritorno ad Alfa e riapertura dalla cronologia con una sola scheda selezionata");

  // Interrompi riguarda solo la generazione mostrata; la navigazione non interrompe.
  await page("document.querySelector('.jv-b-strip__new').click()");
  await waitFor("document.querySelectorAll('.jv-ai__message').length === 0", "Chat nuova non pronta");
  await type("#mock:slow una risposta lenta " + suite);
  await submit();
  await waitFor("!!document.querySelector('.jv-chat__stop')", "Risposta lenta non partita");
  const slowId = await shownId();
  await selectTab(longTitle);
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(chatLong)}`, "Cambio chat non riuscito");
  await delay(800);
  await page(`[...document.querySelectorAll('.jv-b-tab__select')].find((b) => b.querySelector('.jv-b-tab__busy')).click()`);
  await waitFor(`sessionStorage.getItem('the-plan:jarvis:open-conversation') === ${q(slowId)} && !!document.querySelector('.jv-chat__stop')`, "La risposta lenta non è più in corso dopo la navigazione");
  await page("document.querySelector('.jv-chat__stop').click()");
  await waitIdle("interrompi");
  assert.equal((await serverMessages(slowId)).at(-1).status, "cancelled", "Interrotta la risposta mostrata");
  assert.equal((await serverMessages(chatLong)).at(-1).status, "completed", "Le altre conversazioni non sono toccate");
  step("Interrompi: la navigazione fra le chat non interrompe; il comando ferma solo la risposta mostrata");

  // chiusura dell'ultima scheda: la conversazione resta nella cronologia
  for (let left = (await tabs()).length; left > 0; left--) {
    await page("document.querySelector('.jv-b-tab__close').click()");
    await delay(250);
  }
  await waitFor("document.querySelectorAll('.jv-b-tab').length === 0 && document.querySelectorAll('.jv-ai__message').length === 0", "Chiusura dell'ultima scheda non riuscita");
  await page("document.querySelector('.jv-b-strip__history').click()");
  await waitFor(`[...document.querySelectorAll('#jarvis-history-popover .jv-chat__list button')].some((b) => b.querySelector('span').textContent === ${q(longTitle)})`, "La conversazione chiusa deve restare in cronologia");
  await press("Escape", 27);
  assert.equal(await open(), true);
  step("Chiusura di tutte le schede: chat vuota pronta, conversazioni ancora nella cronologia");

  // D · dimostrazione finale: risposta lunga con bozza mentre si consulta un modulo; revisione; conferma; Dossier.
  await page("document.querySelector('.jv-b-strip__new').click()");
  await waitFor("document.querySelectorAll('.jv-ai__message').length === 0", "Chat nuova non pronta");
  await page(`(() => {
    window.__dockMutations = 0; window.__chatMutations = 0; window.__shifts = [];
    new MutationObserver((list) => { window.__dockMutations += list.length; }).observe(document.querySelector('.cc-dock'), { subtree: true, childList: true, attributes: true, characterData: true });
    new MutationObserver((list) => { window.__chatMutations += list.length; }).observe(document.querySelector('.jv-b'), { subtree: true, childList: true, characterData: true });
    new PerformanceObserver((entries) => { for (const e of entries.getEntries()) if (!e.hadRecentInput) window.__shifts.push(e.value); }).observe({ type: 'layout-shift', buffered: false });
  })()`);
  const topic = "riordinare il garage " + suite;
  const rootTitle = "Riordinare il garage " + suite;
  await type("#mock:long Creami un piano per " + topic);
  await submit();
  await waitFor("!!document.querySelector('.jv-chat__stop')", "Risposta lunga non partita");
  const demoId = await waitFor("sessionStorage.getItem('the-plan:jarvis:open-conversation')", "Conversazione della dimostrazione sconosciuta");
  await delay(1500);
  await page("document.querySelector('[data-dock-module=priorities]').click()");
  await waitFor("document.querySelector('[data-projection=priorities]')?.dataset.active === 'true'", "Missioni non aperta durante la risposta");
  await page("document.querySelector('[data-projection=priorities] .cc-mission__task-title').click()");
  await waitFor("!!document.querySelector('[data-projection^=\"mission:\"][data-active=true] input[name=title]')", "Dossier non aperto durante la risposta");
  await delay(1500);
  await page("document.querySelector('[data-dock-module=chat]').click()");
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Ritorno alla chat non riuscito");
  await waitFor(`(() => { const l = document.querySelector(${q(thread)}); return l.scrollHeight - l.clientHeight > 900; })()`, "Risposta lunga troppo corta per la prova di lettura");
  await page(`(() => { const l = document.querySelector(${q(thread)}); l.scrollTop = 400; l.dispatchEvent(new Event('scroll')); })()`);
  await delay(200);
  const readingDemo = await page(`document.querySelector(${q(thread)}).scrollTop`);
  await waitIdle("dimostrazione");
  await waitFor(`!!${card()}`, "Bozza della dimostrazione non arrivata");
  await delay(400);
  assert.ok(Math.abs(await page(`document.querySelector(${q(thread)}).scrollTop`) - readingDemo) <= 2, "La bozza ha spostato chi sta leggendo");
  report.measures.longReply = { dockMutations: await page("window.__dockMutations"), chatMutations: await page("window.__chatMutations"), layoutShift: await page("window.__shifts.reduce((a, b) => a + b, 0)") };
  assert.deepEqual(await rows(), ["Definire l'obiettivo", "Realizzare il lavoro", "Verificare il risultato"]);
  // «Ultima risposta» libera i comandi della scheda
  await page(`${card()}.querySelector('.jv-draft__actions').scrollIntoView({ block: 'end' })`);
  await delay(250);
  await page(`${card()}.querySelector('.jv-draft__actions').scrollIntoView({ block: 'end' })`);
  await delay(250);
  assert.equal(await page("!!document.querySelector('.jv-latest')"), true, "«Ultima risposta» deve restare raggiungibile");
  const free = await page(`[...${card()}.querySelectorAll('.jv-draft__actions button')].map((b) => { const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === b || b.contains(e); })`);
  assert.ok(free.every(Boolean), "«Ultima risposta» copre i comandi della scheda: " + q(free));
  await capture("05-conversazione-e-proposta", 1440, 900);
  await page("document.querySelector('.jv-latest').click()");
  await type("unisci le ultime due");
  await submit();
  await waitFor(`${card()}?.dataset.revision === '2'`, "Revisione 2 non mostrata");
  const shownTree = await rows();
  assert.deepEqual(shownTree, ["Definire l'obiettivo", "Realizzare il lavoro e verificare il risultato"]);
  const shownDraft = (await api(`/ai/proposals?conversationId=${demoId}`)).body.find((item) => item.kind === "missions" && item.status === "awaiting_confirmation");
  assert.equal(shownDraft.revision, 2, "Il server conferma la revisione mostrata");
  await page(`${card()}.querySelector('.jv-draft__create').click()`);
  await waitFor(`!!${card("applied")}?.querySelector('button[data-task-id]')`, "Conferma non riuscita");
  const rootId = await page(`${card("applied")}.querySelector('button[data-task-id]').dataset.taskId`);
  const applied = (await api(`/ai/proposals?conversationId=${demoId}`)).body.find((item) => item.id === shownDraft.id);
  assert.equal(applied.status, "applied");
  assert.equal(applied.revision, 2, "Confermata esattamente la revisione mostrata");
  const root = (await api(`/tasks/${rootId}`)).body;
  const children = (await api(`/tasks?parentId=${rootId}`)).body;
  const childTitles = (Array.isArray(children) ? children : children.items ?? []).map((task) => task.title).sort();
  assert.equal(root.title, rootTitle);
  assert.deepEqual(childTitles, [...shownTree].sort(), "Le figlie sul server sono quelle mostrate");
  await page(`${card("applied")}.querySelector('button[data-task-id]').click()`);
  await waitFor(`!!document.querySelector('[data-projection="mission:${rootId}"][data-active=true] input[name=title]')`, "Dossier della missione creata non aperto");
  await waitFor(`document.querySelector('[data-projection="mission:${rootId}"] input[name=title]').value === ${q(rootTitle)}`, "Il Dossier non mostra la missione creata");
  const dossierText = await page(`document.querySelector('[data-projection="mission:${rootId}"]').innerText`);
  for (const title of shownTree) assert.ok(dossierText.includes(title), "Il Dossier non contiene la figlia " + title);
  await capture("06-modulo-davanti", 1440, 900);
  report.ids.demo = { conversationId: demoId, proposalId: shownDraft.id, revision: 2, rootId };
  step(`Dimostrazione: risposta lunga con bozza mentre un Dossier è aperto; lettura ferma; «unisci le ultime due» → revisione 2 mostrata e confermata; Dossier ${rootId} con le stesse figlie`);

  // E · Dossier con modifiche pendenti: annullare la chiusura lascia Dossier e testo al loro posto.
  const dossier = `[data-projection="mission:${rootId}"]`;
  await page(`(() => { const e = document.querySelector('${dossier} input[name=title]'); e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, ${q(rootTitle + ' · in revisione')}); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page(`document.querySelector('${dossier} [aria-label^="Chiudi"]').click()`);
  await waitFor("!!document.querySelector('dialog.draft-dialog[open]')", "Protezione delle modifiche non mostrata");
  await page("document.querySelector('dialog.draft-dialog button[value=cancel]').click()");
  await waitFor("!document.querySelector('dialog.draft-dialog')", "Dialogo non chiuso");
  assert.equal(await page(`document.querySelector('${dossier} input[name=title]')?.value`), rootTitle + " · in revisione", "Annullando la chiusura il testo resta");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Escape dal Dossier non riporta alla chat");
  assert.equal(await page(`document.querySelector('${dossier} input[name=title]')?.value`), rootTitle + " · in revisione", "Tornare alla chat non perde le modifiche del Dossier");
  await dockDossier(rootId);
  await waitFor(`document.querySelector('${dossier}')?.dataset.active === 'true'`, "Dossier non ripristinato dal Dock");
  await page(`document.querySelector('${dossier} [aria-label^="Chiudi"]').click()`);
  await waitFor("!!document.querySelector('dialog.draft-dialog[open]')", "Protezione non mostrata");
  await page("document.querySelector('dialog.draft-dialog button[value=discard]').click()");
  await waitFor(`!document.querySelector('${dossier}')`, "Dossier non chiuso");
  step("Dossier con modifiche: «Annulla» lascia Dossier e testo; Escape torna alla chat senza perdere la modifica; il Dock lo riporta davanti");

  // Focus, minimizzazione, ripristino, affiancamento, Escape a un passo per volta.
  await page("document.querySelector('[data-dock-module=timeline]').click()");
  await waitFor("document.querySelector('[data-projection=timeline]')?.dataset.active === 'true'", "Timeline non aperta");
  await page("document.querySelector('[data-dock-module=priorities]').click()");
  await waitFor("document.querySelector('[data-projection=priorities]')?.dataset.active === 'true'", "Missioni non aperta");
  await dockTool("Ordina le finestre aperte");
  await delay(900);
  const arranged = await page("[...document.querySelectorAll('[data-projection]')].map((e) => e.getBoundingClientRect().toJSON())");
  const apart = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
  assert.ok(arranged.length >= 2 && arranged.every((a, i) => arranged.every((b, j) => i === j || apart(a, b))), "Ordina: moduli affiancati senza sovrapposizioni " + q(arranged.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)])));
  await page("document.querySelector('[data-projection=priorities] [aria-label^=\"Espandi\"]').click()");
  await waitFor("document.querySelector('.cc-scene').dataset.focus === 'priorities'", "Focus non attivo");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.focus === 'overview'", "Escape non esce dal Focus");
  assert.equal(await chatFront(), false, "Uscire dal Focus non porta alla chat");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Secondo Escape: modulo → chat");
  assert.equal(await open(), true);
  await page("document.querySelector('[data-dock-module=timeline]').click()");
  await page("document.querySelector('[data-projection=timeline] [aria-label^=\"Minimizza\"]').click()");
  await waitFor("!document.querySelector('[data-projection=timeline]')", "Timeline non minimizzata");
  await page("document.querySelector('[data-dock-module=timeline]').click()");
  await waitFor("document.querySelector('[data-projection=timeline]')?.dataset.active === 'true'", "Timeline non ripristinata");
  await capture("07-moduli-affiancati", 1440, 900);
  // Sprint 09.4 · «/» fuori da un campo di testo riporta alla chat con il fuoco nel composer.
  await page("document.activeElement?.blur()");
  await press("/", 191);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true' && document.activeElement?.id === 'jarvis-ai-input'", "«/» non riporta alla chat");
  assert.equal(await value(), "", "«/» non deve finire nel composer");
  await page("document.querySelector('[data-dock-module=timeline]').click()");
  await waitFor("document.querySelector('[data-projection=timeline]')?.dataset.active === 'true'", "Timeline non riportata davanti");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Escape: modulo → chat");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene').dataset.open === 'false'", "Escape dalla chat chiude il Reattore");
  step("Moduli: Ordina (dal menu Strumenti) affianca, Focus → Escape → modulo, Escape → chat, «/» → chat, Escape → Reattore chiuso; Minimizza e ripristino dal Dock");

  // Compatibilità: vecchio layout con la finestra «chat» e due moduli dalle geometrie distinte, caricato due volte.
  const legacy = { version: 1, layout: { windows: {
    priorities: { status: "open", rect: { x: 0.05, y: 0.1, width: 0.35, height: 0.5 } },
    timeline: { status: "open", rect: { x: 0.5, y: 0.15, width: 0.4, height: 0.45 } },
    modules: { status: "open", rect: { x: 0.6, y: 0.5, width: 0.3, height: 0.3 } }, jarvis: { status: "minimized", rect: null },
    chat: { status: "open", rect: { x: 0.3, y: 0.1, width: 0.4, height: 0.6 } } },
    missions: {}, order: ["priorities", "timeline", "modules", "jarvis", "chat"], active: "chat", focus: "chat" } };
  await page(`localStorage.setItem('the-plan.workspace-layout.v1', ${q(JSON.stringify(legacy))})`);
  for (const round of [1, 2]) {
    await reload();
    await openReactor();
    assert.equal(await page("document.querySelectorAll('#jarvis-ai-input').length"), 1, "Un solo composer");
    assert.equal(await chatFront(), true, "Ingresso ordinario sulla chat");
    await page("document.querySelector('[data-dock-module=priorities]').click()");
    await page("document.querySelector('[data-dock-module=timeline]').click()");
    await waitFor("document.querySelector('[data-projection=timeline]')?.dataset.active === 'true'", "Moduli del vecchio layout non raggiungibili");
    // geometria logica (offset), indipendente dall'animazione di comparsa: frazioni salvate × 1440
    const geometry = await page("['priorities', 'timeline'].map((id) => { const e = document.querySelector(`[data-projection=${id}]`); return [e.offsetLeft, e.offsetWidth]; })");
    assert.deepEqual(geometry, [[72, 504], [720, 576]], `Geometrie conservate (caricamento ${round}): ` + q(geometry));
    const stored = await page("JSON.parse(localStorage.getItem('the-plan.workspace-layout.v1')).layout");
    assert.ok(!stored.order.includes("chat") && stored.windows.chat.status === "closed", "La vecchia chat non torna nel layout salvato");
    assert.ok(!("modules" in stored.windows) && !stored.order.includes("modules"), "Sprint 09.4 · Moduli 3D ritirato: non torna nel layout salvato");
    await closeReactor();
  }
  step("Vecchio layout con la finestra «chat», due moduli e Moduli 3D aperto: un composer, moduli raggiungibili con le geometrie salvate, Moduli 3D ritirato, conversione stabile al secondo caricamento");

  // Ingresso diretto: un collegamento a una missione apre il suo Dossier, non la chat.
  await page(`location.hash = ${q(`#/?proiezione=${rootId}`)}`);
  await waitFor(`document.querySelector('.cc-scene')?.dataset.open === 'true' && document.querySelector('[data-projection="mission:${rootId}"]')?.dataset.active === 'true'`, "Il collegamento diretto non apre il Dossier");
  assert.equal(await chatFront(), false, "La regola «all'apertura mostra JARVIS» non inghiotte la destinazione esplicita");
  await closeReactor();
  await openReactor();
  assert.equal(await chatFront(), true, "Riapertura ordinaria: di nuovo JARVIS");
  step("Collegamento diretto #/?proiezione=<id>: si apre il Dossier; la riapertura ordinaria torna su JARVIS");

  // Misure dell'ingresso: primo ingresso dopo una ricarica e riapertura.
  await closeReactor();
  await reload();
  const firstEntry = await page(`(async () => { const t = performance.now(); document.querySelector('.reactor-toggle').click();
    while (!(document.activeElement?.id === 'jarvis-ai-input' && !document.activeElement.disabled)) await new Promise((r) => setTimeout(r, 10));
    return Math.round(performance.now() - t); })()`, true);
  await closeReactor();
  const reopen = await page(`(async () => { const t = performance.now(); document.querySelector('.reactor-toggle').click();
    while (!(document.activeElement?.id === 'jarvis-ai-input' && !document.activeElement.disabled)) await new Promise((r) => setTimeout(r, 10));
    return Math.round(performance.now() - t); })()`, true);
  report.measures.entry = { firstMs: firstEntry, reopenMs: reopen };
  step(`Ingresso: composer utilizzabile da tastiera in ${firstEntry} ms al primo ingresso e ${reopen} ms alla riapertura (simulatore, locale)`);

  // Telefono, finestra stretta, altezza ridotta (ridimensionamento della finestra, non tastiera reale).
  for (const [name, width, height, mobile] of [["08-telefono", 390, 844, true], ["09-stretta", 520, 900, false]]) {
    await viewport(width, height, mobile, testUrl);
    await page(`sessionStorage.setItem('the-plan:jarvis:open-conversation', ${q(demoId)})`);
    await reload();
    await openReactor();
    await waitFor(`!!${card("applied")}`, "Scheda non visibile su " + name);
    if (mobile) assert.notEqual(await focused(), "jarvis-ai-input", "Sul telefono l'ingresso non apre la tastiera");
    await page(`${card("applied")}.querySelector('.jv-draft__actions, .jv-draft__result, button[data-task-id]')?.scrollIntoView({ block: 'end' })`);
    await delay(300);
    const overflow = await page(`document.querySelector(${q(thread)}).scrollWidth - document.querySelector(${q(thread)}).clientWidth`);
    assert.ok(overflow <= 1, name + ": scorrimento orizzontale");
    await capture(name + "-proposta", width, height);
    await page("document.querySelector('[data-dock-module=priorities]').click()");
    await waitFor("document.querySelector('[data-projection=priorities]')?.dataset.active === 'true'", "Missioni non aperta su " + name);
    const back = await page("(() => { const b = document.querySelector('[data-dock-module=chat]'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { visible: r.bottom <= innerHeight && r.top >= 0, hit: e === b || b.contains(e), label: b.getAttribute('aria-label'), stageInert: document.querySelector('.cc-jarvis-stage').inert }; })()");
    assert.ok(back.visible && back.hit && back.stageInert, name + ": ritorno a JARVIS non raggiungibile " + q(back));
    await capture(name + "-modulo", width, height);
    await page("document.querySelector('[data-dock-module=chat]').click()");
    await waitFor("document.querySelector('.cc-scene').dataset.chatFront === 'true'", "Ritorno a JARVIS non riuscito su " + name);
    await type("riga uno\nriga due\nriga tre\nriga quattro");
    // altezza ridotta: ultima riga, Invia, selettore account e Dock nella finestra, il composer riceve il tocco
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: Math.round(height * 0.55), deviceScaleFactor: 1, mobile });
    await delay(500);
    const reduced = await page("(() => { const inView = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }; const t = document.querySelector('#jarvis-ai-input').getBoundingClientRect(); const e = document.elementFromPoint(t.left + t.width / 2, t.bottom - 8); return { input: inView('#jarvis-ai-input'), send: inView('.jv-chat__send'), account: inView('.jv-b-account-btn'), dock: inView('.cc-dock'), lastLine: document.querySelector('#jarvis-ai-input').scrollTop + document.querySelector('#jarvis-ai-input').clientHeight >= document.querySelector('#jarvis-ai-input').scrollHeight - 2, tap: e?.id }; })()");
    assert.deepEqual(reduced, { input: true, send: true, account: true, dock: true, lastLine: true, tap: "jarvis-ai-input" }, name + ": altezza ridotta " + q(reduced));
    await capture(name + "-altezza-ridotta-simulata", width, Math.round(height * 0.55));
    await clearComposer();
  }
  step("Telefono 390×844 e finestra 520×900: scheda senza scorrimento orizzontale, nessuna tastiera all'ingresso sul telefono, ritorno a JARVIS visibile dal Dock; altezza ridotta al 55% (simulazione) con ultima riga, Invia, account e Dock raggiungibili");

  await api(`/ai/connections/${alfa.id}/activate`, json("POST", {}));
  for (const id of [beta.id, gamma.id]) report.ids[id === beta.id ? "beta" : "gamma"] = id;
}
