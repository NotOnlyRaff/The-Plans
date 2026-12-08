// Sprint 07.C · THE BRIEFCASE. Pass the isolated worktree's test database URL
// and THE_PLAN_TEST_URL. Screenshots are saved in .local/sprint-07-briefcase.
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
const web = new URL(testUrl);
assert.equal(db.hostname, "127.0.0.1");
assert.match(db.pathname, /^\/audit_briefcase(?:_[a-z0-9]+)*$/u, "Serve un database isolato audit_briefcase*.");
assert.equal(web.protocol, "http:");
assert.equal(web.hostname, "127.0.0.1");

const environment = await globalThis.fetch(new URL("/api/environment", web), { redirect: "error" });
assert.equal(environment.status, 200);
const runtime = await environment.json();
assert.equal(runtime.mode, "test");
assert.equal(runtime.database, db.pathname.slice(1));
assert.equal(runtime.ai.realProviders, false);

const q = JSON.stringify;
const runId = randomUUID().slice(0, 8);
const worldRoute = "#/mondo/briefcase";
const portal = ".briefcase-portal";
const scene = `${portal}__scene`;
const toggle = `${portal}__toggle`;
const home = '.satellite[data-sector="lavoro"] .satellite__link';

async function findRecord(kind, title) {
  const url = new URL("/api/world/briefcase/records/" + kind, web);
  url.searchParams.set("q", runId);
  const response = await globalThis.fetch(url, { redirect: "error" });
  assert.equal(response.status, 200);
  const records = (await response.json()).items;
  assert.ok(Array.isArray(records), "Risposta inattesa per " + kind);
  const record = records.find((item) => item.title === title);
  assert.ok(record, "Record persistito assente: " + title);
  return record;
}

await withChrome("sprint-07-briefcase", async ({ page, waitFor, cdp, capture, focus, press, tap }) => {
  const el = (selector) => `document.querySelector(${q(selector)})`;
  const has = (selector) => waitFor(`!!${el(selector)}`, "Elemento assente: " + selector);
  const visibleText = (message) => waitFor(`document.body.innerText.includes(${q(message)})`, "Testo assente: " + message);
  const click = async (selector) => {
    await has(selector);
    await page(`${el(selector)}.click()`);
  };
  const fill = async (expression, value) => {
    await waitFor(`!!${expression}`, "Controllo assente: " + expression);
    await page(`(() => {
      const field = ${expression};
      const select = field.tagName === 'SELECT';
      const proto = select ? HTMLSelectElement.prototype
        : field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, ${q(value)});
      field.dispatchEvent(new Event(select ? 'change' : 'input', { bubbles: true }));
    })()`);
  };
  const button = (label, root = "document") => `[...(${root}?.querySelectorAll('button') ?? [])].find((item) =>
    !item.disabled && item.getClientRects().length && (item.getAttribute('aria-label') || item.textContent.trim()) === ${q(label)})`;
  const clickButton = async (label, root) => {
    const expression = button(label, root);
    await waitFor(`!!${expression}`, "Pulsante assente: " + label);
    await page(`${expression}.click()`);
  };
  const field = (label, root = "document") => `[...${root}.querySelectorAll('label')].find((item) =>
    item.control?.getClientRects().length &&
    [...item.childNodes].filter((node) => !['INPUT','SELECT','TEXTAREA'].includes(node.nodeName))
      .map((node) => node.textContent).join('').trim() === ${q(label)})?.control`;
  const selected = async (label, option, root) => {
    const expression = field(label, root);
    const selectOption = `[...(${expression}?.options ?? [])].find((item) => item.textContent.trim() === ${q(option)} ||
      item.textContent.trim().startsWith(${q(option + " · ")}))`;
    await waitFor(`!!${selectOption}`, "Opzione assente: " + option);
    await fill(expression, await page(`${selectOption}.value`));
  };
  const route = async (path) => {
    const url = new URL(web);
    url.hash = path ? worldRoute + "/" + path : worldRoute;
    await cdp("Page.navigate", { url: url.href });
  };
  const section = async (path) => {
    await waitFor(`location.hash.split('?')[0].replace(/\\/$/u, '') === ${q(path ? worldRoute + "/" + path : worldRoute)}`, "Sezione assente: " + path);
  };
  const desktop = { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false };
  const mobile = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
  const screenshot = async (name, viewport = desktop) => {
    await page("window.scrollTo({ top: 0, behavior: 'instant' })");
    await page("document.fonts.ready.then(() => true)", true);
    await page(`Promise.allSettled((${el(scene)}?.getAnimations({ subtree: true }) ?? [])
      .filter((animation) => Number.isFinite(animation.effect?.getTiming().iterations))
      .map((animation) => animation.finished)).then(() => true)`, true);
    await page("new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))", true);
    await capture(name, viewport.width, viewport.height);
  };
  const waitImage = async (selector) => {
    await waitFor(`Boolean(${el(selector)}?.complete && ${el(selector)}?.naturalWidth)`, "Immagine assente: " + selector);
    await page(`${el(selector)}.decode().then(() => true)`, true);
  };
  const resumePortal = async () => {
    await click(".world-shell__brand");
    await section("");
    await has(portal);
  };
  const reload = async () => {
    await page("window.__briefcaseBeforeReload = true");
    await cdp("Page.reload");
    await waitFor("document.readyState === 'complete' && !window.__briefcaseBeforeReload", "Ricarica non completata.");
  };
  const tapSelector = async (selector) => {
    await has(selector);
    const point = await page(`(() => {
      const target = ${el(selector)};
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
      const { x, y, width, height } = target.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    })()`);
    await tap(point);
  };
  const titled = (name) => name + " " + runId;
  const create = async (label, title, { titleLabel = "Titolo", relations = {}, fields = {} } = {}) => {
    await clickButton(label);
    const root = `(${el("form.bc-editor")})`;
    await fill(field(titleLabel, root), title);
    if (Object.keys(relations).length) await click("form.bc-editor details summary");
    for (const [name, value] of Object.entries(fields)) await fill(field(name, root), value);
    for (const [name, option] of Object.entries(relations)) await selected(name, option, root);
    await clickButton("Salva", root);
    await visibleText(title);
  };
  const finance = ".briefcase-finance";
  const editor = () => `(${el(`${finance} .briefcase-finance-editor`)})`;
  const account = titled("Conto sintetico");
  const financeReady = (heading) => waitFor(
    `Boolean(${el(`${finance}[aria-label="${heading}"]`)}) && Boolean(${el(`${finance} .briefcase-finance-totals`)})`,
    "Riepilogo economico assente: " + heading,
  );
  const money = (amount) => new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(amount).replace(/\s/gu, " ").trim();
  const expectMetric = (label, amount) => waitFor(`[...document.querySelectorAll(${q(finance + " dt")})]
    .some((metric) => metric.textContent === ${q(label)} && metric.nextElementSibling.innerText.replace(/\\s/gu, ' ').trim() === ${q(money(amount))})`,
  "Valore inatteso per " + label + ": atteso " + money(amount));
  const registerMovement = async ({ title, category, amount, kind, target, makeAccount, gross, forecast }) => {
    await clickButton("Registra movimento");
    const root = editor();
    await fill(field("Titolo", root), title);
    await selected("Tipo", kind, root);
    await fill(field("Categoria", root), category);
    await fill(field(gross ? "Netto incassato o atteso in EUR" : "Importo in EUR", root), amount);
    const choice = target.kind === "career" ? "Esperienza" : "Progetto";
    await selected(choice, target.title, root);
    if (forecast) await selected("Stato", "Previsto", root);
    if (gross) {
      await click(`${finance} .briefcase-finance-editor details summary`);
      await fill(field("Retribuzione lorda in EUR", root), gross);
    }
    if (makeAccount) {
      await clickButton("Aggiungi conto", root);
      await fill(field("Nome del conto", root), account);
      await clickButton("Salva conto", root);
      await waitFor(`!${field("Nome del conto", root)}`, "Il conto non è stato creato.");
    } else await selected("Conto", account, root);
    await clickButton("Salva nel registro", root);
    await waitFor(`!${el(`${finance} .briefcase-finance-editor`)}`, "Il movimento non è stato salvato.");
    await visibleText(title);
  };

  await cdp("Emulation.setDeviceMetricsOverride", desktop);
  await cdp("Page.navigate", { url: new URL("/#/", web).href });
  await has(home);
  assert.equal(await page(`${el(home)}.getAttribute('href').replace(/\\/$/u, '')`), worldRoute);
  assert.equal(await page("performance.getEntriesByType('resource').some((entry) => entry.initiatorType === 'img' && /briefcase-(closed|open)\\.webp/.test(entry.name))"), false);
  await focus(home);
  await press("Enter", 13);
  await section("");
  await has('[data-world="briefcase"]');
  await has(".deep-space");
  await waitFor(`${el(toggle)}?.getAttribute('aria-expanded') === 'false'`, "La valigetta deve partire chiusa.");
  await waitImage(`${portal}__closed img`);
  assert.equal(await page("performance.getEntriesByType('resource').some((entry) => entry.initiatorType === 'img' && /briefcase-open\\.webp/.test(entry.name))"), false,
    "L’immagine aperta deve essere caricata su richiesta.");
  await screenshot("briefcase-closed");

  await focus(toggle);
  await press("Enter", 13);
  await waitFor(`${el(toggle)}?.getAttribute('aria-expanded') === 'true'`, "La valigetta non si apre da tastiera.");
  await waitImage(`${portal}__open img`);
  await has(`${portal}__hotspot[data-object="career"]`);
  await has(`${portal}__hotspot[data-object="projects"]`);
  await screenshot("briefcase-open");
  const artwork = await page(`performance.getEntriesByType('resource')
    .filter((entry) => entry.initiatorType === 'img' && /briefcase-(closed|open)\\.webp/.test(entry.name))
    .map(({ name, encodedBodySize, duration }) => ({
      image: name.split('/').pop(), encodedBytes: encodedBodySize, milliseconds: Math.round(duration),
    }))`);
  assert.equal(artwork.length, 2, "Il portale deve aver caricato entrambe le immagini da misurare.");
  console.log("Risorse portale su Chrome headless:", JSON.stringify(artwork));
  await click(`${portal}__hotspot[data-object="career"]`);
  await section("career");
  await visibleText("Career Center");
  await waitFor(`!${el(scene)}`, "Il portale non è stato smontato.");
  await resumePortal();
  await has(`${scene}[data-open="true"]`);
  await click(`${portal}__hotspot[data-object="projects"]`);
  await section("projects");
  await visibleText("Project Workshop");
  await resumePortal();
  await visibleText("Riprendi Project Workshop");

  await fill(el(`${portal}__tools input[type="search"]`), "procedure");
  await has(`${portal}__tools a[href$="/knowledge"]`);
  assert.equal(await page(`Boolean(${el(`${portal}__tools a[href$="/portfolio"]`)})`), false);
  await fill(el(`${portal}__tools input[type="search"]`), "xyz " + runId);
  await visibleText("Nessun modulo corrisponde alla ricerca.");
  await click(`${portal}__view`);
  await waitFor(`!${el(scene)}`, "La vista compatta conserva la scena.");
  await has(`${portal}__destinations a[href$="/career"]`);
  await click(`${portal}__view`);
  await click(toggle);
  await has(`${scene}[data-open="false"]`);

  // Create through the same form that an operator uses, then read the saved entity
  // and reload the page to distinguish a durable write from an optimistic view.
  await route("career");
  await section("career");
  await click('.briefcase-world a[href$="/career/experience"]');
  await section("career/experience");
  const experience = titled("Esperienza sintetica");
  await create("Nuova esperienza", experience);
  const initialExperience = await findRecord("experience", experience);
  const experienceCard = `[...document.querySelectorAll('article,li')].find((item) =>
    item.innerText.includes(${q(experience)}) && !!${button("Modifica", "item")})`;
  await waitFor(`!!${experienceCard}`, "Modifica dell’esperienza non disponibile.");
  await clickButton("Modifica", `(${experienceCard})`);
  const editedExperience = titled("Esperienza sintetica aggiornata");
  await fill(field("Titolo"), editedExperience);
  await clickButton("Salva");
  await visibleText(editedExperience);
  const savedExperience = await findRecord("experience", editedExperience);
  assert.equal(savedExperience.id, initialExperience.id);
  assert.ok(savedExperience.version > initialExperience.version);
  await reload();
  await visibleText(editedExperience);
  await route("career");
  await section("career");
  await has(`a[href="${worldRoute}/career/experience/${savedExperience.id}"]`);

  await route("skills");
  const skill = titled("Competenza sintetica");
  await create("Nuova competenza", skill);
  const savedSkill = await findRecord("skill", skill);
  await reload();
  await visibleText(skill);
  await route("skills");
  await section("skills");
  await click(".bc-tree summary");
  await has(`.bc-tree[open] a[href="${worldRoute}/skills/${savedSkill.id}"]`);
  await screenshot("briefcase-skills");

  await route("career/progress");
  const progress = titled("Progresso sintetico");
  await create("Nuovo progresso", progress, { relations: { Esperienza: editedExperience, Competenza: skill } });
  const savedProgress = await findRecord("progress", progress);
  assert.equal(savedProgress.experienceId, savedExperience.id);
  assert.equal(savedProgress.parentId, savedSkill.id);
  await reload();
  await visibleText(progress);
  await route("career");
  await section("career");
  await visibleText(progress);
  await screenshot("briefcase-career");

  await route("projects");
  const project = titled("Progetto sintetico");
  await create("Nuovo progetto", project, { titleLabel: "Nome del progetto" });
  const dossierSelector = `a[href^="${worldRoute}/projects/"]`;
  const dossier = `[...document.querySelectorAll(${q(dossierSelector)})].find((item) => item.innerText.includes(${q(project)}))`;
  await waitFor(`!!${dossier} || /\\/projects\\/[0-9a-f-]{36}/u.test(location.hash)`, "Dossier del progetto non disponibile.");
  if (!await page("/\\/projects\\/[0-9a-f-]{36}/u.test(location.hash)")) await page(`${dossier}.click()`);
  await waitFor("/\\/projects\\/[0-9a-f-]{36}/u.test(location.hash)", "Dossier non aperto.");
  const projectPath = await page(`location.hash.slice(${worldRoute.length + 1}).split('?')[0].split('/').slice(0, 2).join('/')`);
  await reload();
  await visibleText(project);
  await route(projectPath + "/config");
  await clickButton("Configura progetto");
  const branch = "test/briefcase-" + runId;
  await fill(field("Branch"), branch);
  await fill(field("Percorso locale"), "C:/Workspace/progetto-sintetico");
  await clickButton("Salva");
  await visibleText(branch);
  await reload();
  await visibleText(branch);
  assert.equal((await findRecord("project-profile", project)).details.branch, branch);
  await route(projectPath + "/roadmap");
  const milestone = titled("Traguardo sintetico");
  await fill(field("Nuovo traguardo"), milestone);
  await clickButton("Aggiungi traguardo");
  await visibleText(milestone);
  await reload();
  await visibleText(milestone);
  const linkedMission = `[...document.querySelectorAll('li')].find((item) => item.innerText.includes(${q(milestone)}) &&
    item.querySelector('a[href^="#/mission/new?"]'))?.querySelector('a[href^="#/mission/new?"]')`;
  await waitFor(`!!${linkedMission}`, "Collegamento alla missione canonica assente.");
  assert.equal(
    await page(`new URLSearchParams(${linkedMission}.hash.split('?')[1]).get('project')`),
    projectPath.split("/")[1],
  );
  await route(projectPath);
  await visibleText("Project Dossier");
  await screenshot("briefcase-project-dossier");

  await route("career/finance");
  await financeReady("Career Finance");
  const careerTarget = { kind: "career", title: editedExperience };
  const salary = titled("Stipendio sintetico");
  const travel = titled("Trasporto sintetico");
  await registerMovement({ title: salary, category: "Stipendio", amount: "125,00", kind: "Entrata", target: careerTarget, makeAccount: true, gross: "155,00" });
  await registerMovement({ title: travel, category: "Trasporti", amount: "15,50", kind: "Spesa", target: careerTarget });
  await reload();
  await financeReady("Career Finance");
  await selected("Esperienza", editedExperience, `(${el(`${finance} .briefcase-finance-filters`)})`);
  await visibleText(salary);
  await visibleText(travel);
  await expectMetric("Entrate effettive", 125);
  await expectMetric("Spese effettive", 15.5);
  await expectMetric("Saldo personale attribuito", 109.5);
  await screenshot("briefcase-career-finance");

  await route(projectPath + "/finance");
  await financeReady("Project Finance");
  const projectTarget = { kind: "project", title: project };
  const software = titled("Software sintetico");
  const forecast = titled("Vendita sintetica");
  await registerMovement({ title: software, category: "Software", amount: "20,00", kind: "Spesa", target: projectTarget });
  await registerMovement({ title: forecast, category: "Vendite", amount: "80,00", kind: "Ricavo", target: projectTarget, forecast: true });
  await expectMetric("Entrate previste", 80);
  const forecastItem = `[...document.querySelectorAll(${q(finance + " .briefcase-finance-movements li")})].find((item) => item.innerText.includes(${q(forecast)}))`;
  await clickButton("Riconcilia", `(${forecastItem})`);
  const receipt = titled("Incasso sintetico");
  await fill(field("Titolo", editor()), receipt);
  await clickButton("Salva nel registro", editor());
  await waitFor(`!${el(`${finance} .briefcase-finance-editor`)}`, "La riconciliazione non è stata salvata.");
  await reload();
  await financeReady("Project Finance");
  await visibleText(receipt);
  await visibleText(software);
  await expectMetric("Incassi effettivi", 80);
  await expectMetric("Saldo di cassa attribuito", 60);
  await expectMetric("Entrate previste", 0);
  await screenshot("briefcase-project-finance");

  await route("knowledge");
  const procedure = titled("Procedura sintetica");
  const procedureBody = "Procedura di prova: verificare la versione locale.";
  await create("Nuova procedura", procedure, { fields: { Contenuto: procedureBody } });
  const savedProcedure = await findRecord("knowledge", procedure);
  assert.equal(savedProcedure.body, procedureBody);
  await reload();
  await visibleText(procedure);
  await route("knowledge");
  await section("knowledge");
  await fill(field("Cerca"), runId);
  await clickButton("Cerca");
  await has(`a[href="${worldRoute}/knowledge/${savedProcedure.id}"]`);
  await screenshot("briefcase-knowledge");
  await click(`a[href="${worldRoute}/knowledge/${savedProcedure.id}"]`);
  await visibleText(procedureBody);
  await screenshot("briefcase-procedure");

  await route("toolkit");
  const tool = titled("Strumento sintetico");
  await create("Nuovo strumento", tool);
  const savedTool = await findRecord("tool", tool);
  await reload();
  await visibleText(tool);
  await route("toolkit");
  await section("toolkit");
  await has(`a[href="${worldRoute}/toolkit/${savedTool.id}"]`);
  await screenshot("briefcase-toolkit");

  for (const [path, kind, buttonLabel, item] of [
    ["opportunities", "opportunity", "Nuova opportunità", "Opportunità sintetica"],
    ["portfolio", "portfolio", "Nuovo risultato", "Risultato sintetico"],
    ["enterprise", "idea", "Nuova idea", "Idea sintetica"],
  ]) {
    await route(path);
    await section(path);
    const title = titled(item);
    const relations = kind === "portfolio" ? { Progetto: project, "Progresso documentato": progress } : {};
    await create(buttonLabel, title, { relations });
    const record = await findRecord(kind, title);
    if (kind === "portfolio") assert.equal(record.parentId, savedProgress.id);
    await reload();
    await visibleText(title);
    if (kind === "idea") {
      await clickButton("Avvia un progetto");
      await clickButton("Conferma creazione");
      await waitFor("/\\/projects\\/[0-9a-f-]{36}/u.test(location.hash)", "Idea non convertita in progetto.");
      await visibleText(title);
    }
  }

  for (const [path, heading, title] of [
    ["projects", "Project Workshop", project],
    ["opportunities", "Opportunity Radar", titled("Opportunità sintetica")],
    ["portfolio", "Professional Portfolio", titled("Risultato sintetico")],
    ["enterprise", "Entrepreneurship", titled("Idea sintetica")],
  ]) {
    await route(path);
    await section(path);
    await waitFor(`[...document.querySelectorAll('[data-world="briefcase"] h1,[data-world="briefcase"] h2')].some((item) =>
      item.textContent.trim().includes(${q(heading)}))`, "Titolo assente: " + heading);
    await visibleText(title);
    await screenshot("briefcase-" + path);
  }

  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp("Emulation.setDeviceMetricsOverride", mobile);
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await route("");
  await has(portal);
  await waitFor("innerWidth === 390 && matchMedia('(prefers-reduced-motion: reduce)').matches", "Viewport mobile e movimento ridotto non attivi.");
  await tapSelector(toggle);
  await has(`${scene}[data-open="true"]`);
  await waitImage(`${portal}__open img`);
  assert.equal(await page(`${el(scene)}.getAnimations({ subtree: true }).filter((animation) => animation.animationName?.startsWith('briefcase-')).length`), 0);
  await waitFor(`document.documentElement.scrollWidth <= innerWidth`, "Overflow orizzontale nella vista mobile.");
  await screenshot("briefcase-mobile", mobile);
  await tapSelector(`${portal}__destinations a[href$="/career"]`);
  await section("career");
  await tapSelector('.briefcase-world a[href$="/career/experience"]');
  await section("career/experience");
  const mobileExperience = titled("Esperienza da mobile");
  await create("Nuova esperienza", mobileExperience);
  const mobileRecord = await findRecord("experience", mobileExperience);
  await clickButton("Modifica");
  const mobileEdited = titled("Esperienza aggiornata da mobile");
  await fill(field("Titolo"), mobileEdited);
  await clickButton("Salva");
  await visibleText(mobileEdited);
  await reload();
  await visibleText(mobileEdited);
  assert.equal((await findRecord("experience", mobileEdited)).id, mobileRecord.id);
  await waitFor("document.documentElement.scrollWidth <= innerWidth", "Overflow nella scheda su mobile.");
  await screenshot("briefcase-career-mobile", mobile);
  console.log("THE BRIEFCASE: portale, navigazione, vista mobile e record sintetici persistenti verificati (" + runId + ").");
});
