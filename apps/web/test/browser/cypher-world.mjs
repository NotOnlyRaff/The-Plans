/* global document, window -- callback eseguiti nella pagina */
// Sprint 07.E · THE CYPHER. Percorso browser con dati sintetici scritti per il test (nessun testo personale).
// Richiede API e web avviati su un database isolato audit* (THE_PLAN_TEST_URL, default http://127.0.0.1:5173)
// e Playwright disponibile nell'ambiente (non è una dipendenza del repository: `npx playwright` o installazione globale).
// Il microfono è quello finto di Chromium (--use-fake-device-for-media-stream). Schermate in .local/sprint-07-cypher.
import console from "node:console";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import process from "node:process";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const fetch = globalThis.fetch;
const WEB = (process.env.THE_PLAN_TEST_URL || "http://127.0.0.1:5173").replace(/\/$/u, "");
const API = `${WEB}/api`;
const OUT = process.env.THE_PLAN_SCREENSHOTS || ".local/sprint-07-cypher";
mkdirSync(OUT, { recursive: true });
const env = await (await fetch(`${API}/environment`)).json();
if (env.mode !== "test" || !String(env.database).startsWith("audit")) throw new Error("Serve un database isolato audit*.");
const j = async (path, method = "GET", body) => {
  const r = await fetch(API + path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${t}`); return t ? JSON.parse(t) : null;
};
  // dati sintetici, scritti per il test
  const text = await j("/world/cypher/texts", "POST", { title: "Inchiostro sul cemento (demo)", form: "rap" });
  const saved = await j(`/world/cypher/texts/${text.id}`, "PATCH", { expectedVersion: text.version, patch: {
    theme: "la città di notte", bpm: 88,
    sections: [
      { id: "s1", kind: "strofa", label: "Strofa 1", note: "", lines: ["Scrivo col fiato corto sopra il marciapiede", "la notte mi conosce ma nessuno ci crede", "conto le finestre come fossero monete", "e ogni luce spenta è una storia che non vede"] },
      { id: "s2", kind: "ritornello", label: "Ritornello", note: "", lines: ["Inchiostro sul cemento, voce nel vento", "resto nel momento, lento ma presente", "inchiostro sul cemento, scrivo quel che sento"] },
    ] } });
  for (const [title, type] of [["Il silenzio paga l'affitto", "punchline"], ["Lampioni come fiammiferi stanchi", "immagine"], ["Treno in ritardo, idee in anticipo", "verso"]]) await j("/world/cypher/records/idea", "POST", { title, body: title, details: { type } });
  for (const [w, m] of [["fiammifero", "Bastoncino che si accende per sfregamento."], ["àncora", "Strumento che trattiene una nave."], ["crepuscolo", "Luce tra il tramonto e la notte."]]) await j("/world/cypher/records/lexeme", "POST", { title: w, details: { meaning: m, definitionKind: "personale", stressForm: w } });
  await j("/world/cypher/records/journal", "POST", { title: "Ascoltando la pioggia", body: "Il ritmo della pioggia sul tetto sembra una cassa in levare.", details: { type: "osservazione" } });
  await j("/world/cypher/records/artist", "POST", { title: "Autore di esempio", details: { role: "poeta", techniques: ["enjambement", "anafora"] } });
  await j("/world/cypher/records/analysis", "POST", { title: "Analisi della strofa demo", details: { textOrigin: "originale", excerpt: "Scrivo col fiato corto sopra il marciapiede\nla notte mi conosce ma nessuno ci crede" } });
  const project = await j("/worlds/rap/projects", "POST", { title: "EP di prova", status: "ACTIVE" });
  await j(`/world/cypher/texts/${text.id}`, "PATCH", { expectedVersion: saved.version, patch: { projectId: project.id }, snapshot: { note: "prima stesura" } });
  const flow = await j("/world/cypher/flows", "POST", { textId: text.id, name: "Interpretazione lenta", bpm: 88, cells: [
    { bar: 0, step: 0, syllable: "Scri", lineId: "s1:0", accent: true, pause: false }, { bar: 0, step: 1, syllable: "vo", lineId: "s1:0", accent: false, pause: false },
    { bar: 0, step: 2, syllable: "col", lineId: "s1:0", accent: false, pause: false }, { bar: 0, step: 4, syllable: "fia", lineId: "s1:0", accent: true, pause: false }, { bar: 0, step: 6, syllable: "", lineId: "", accent: false, pause: true } ] });

  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, permissions: ["microphone"] });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${page.url()} :: ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`${page.url()} :: PAGEERROR ${e.message}`));
  const shot = async (name, path, wait) => {
    await page.goto(`${WEB}/#/mondo/cypher${path}`); await page.waitForLoadState("networkidle");
    if (wait) await page.waitForSelector(wait, { timeout: 15000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
    console.log("shot", name);
  };
  await shot("01-portal", "", ".cy-portal");
  await shot("02-dashboard", "/studio", ".cy-grid");
  await shot("03-pen-archive", "/pen", ".cy-texts");
  await shot("04-pen-workshop", `/pen/${text.id}?mode=workshop`, ".cy-workshop");
  await shot("05-pen-analysis", `/pen/${text.id}?mode=analysis`, ".cy-an-line");
  await page.click(".cy-an-line .cy-word"); await page.waitForSelector(".cy-inspector"); await page.screenshot({ path: `${OUT}/06-pen-word-inspector.png` });
  await shot("07-pen-free", `/pen/${text.id}?mode=free`, ".cy-free");
  await shot("08-pen-performance", `/pen/${text.id}?mode=performance`, ".cy-performance__text");
  await page.goto(`${WEB}/#/mondo/cypher/pen/${text.id}?mode=workshop`); await page.waitForSelector(".cy-workshop");
  await page.getByRole("button", { name: "Versioni" }).click(); await page.getByRole("button", { name: "Confronta" }).first().click(); await page.waitForSelector(".cy-diff");
  await page.screenshot({ path: `${OUT}/09-pen-revisions-diff.png` });
  await shot("10-idea-bank", "/pen?mode=ideas", ".cy-cards");
  await shot("11-lexicon", "/lexicon", ".cy-lexicon");
  await shot("12-rhyme-explorer", "/lexicon/rime?q=notte", ".cy-rhymes");
  await shot("13-semantic", "/lexicon/campi", ".cy-inline");
  await shot("14-rhetoric", "/rhetoric", ".cy-cards");
  await shot("15-rhetoric-technique", "/rhetoric/anafora", ".cy-exercise");
  await shot("16-path", "/rhetoric/percorso", ".cy-path");
  await shot("17-flow", `/flow/${flow.id}`, ".cy-flow");
  await shot("18-freestyle-setup", "/freestyle", ".cy-modes");
  await page.getByRole("button", { name: "Inizia la sessione" }).click(); await page.waitForSelector(".cy-live");
  await page.getByRole("button", { name: "Avvia" }).click(); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/19-freestyle-live.png` });
  await page.getByRole("button", { name: "Concludi" }).click(); await page.waitForSelector("text=Sessione conclusa");
  await shot("20-archives", "/archives/analisi", ".cy-cards");
  await shot("21-artist-project", `/artist/projects/${project.id}`, ".cy-grid");
  await shot("22-journal", "/journal", ".cy-journal");
  // THE MIC con microfono finto: consenso esplicito, registrazione, revisione, salvataggio
  await page.goto(`${WEB}/#/mondo/cypher/mic?textId=${text.id}`); await page.waitForSelector(".cy-recorder");
  await page.screenshot({ path: `${OUT}/23-mic-off.png` });
  await page.getByRole("button", { name: "Accendi il microfono" }).click(); await page.waitForSelector(".cy-meter");
  await page.getByRole("button", { name: "● Registra" }).click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/24-mic-recording.png` });
  await page.getByRole("button", { name: "■ Ferma" }).click(); await page.waitForSelector(".cy-stats");
  await page.screenshot({ path: `${OUT}/25-mic-review.png` });
  await page.getByRole("button", { name: "Salva la take" }).click(); await page.waitForSelector("audio[src*='/takes/']", { timeout: 15000 });
  await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/26-mic-take.png` });
  const takes = await j("/world/cypher/takes");
  console.log("takes", takes.items.length, takes.items[0]?.mime, takes.items[0]?.durationMs, takes.items[0]?.peak);
  // tastiera: il primo Tab dal portale raggiunge un elemento interattivo visibile
  await page.goto(`${WEB}/#/mondo/cypher`); await page.waitForSelector(".cy-portal");
  const focused = [];
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); focused.push(await page.evaluate(() => { const e = document.activeElement; return `${e.tagName}:${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 30)}`; })); }
  console.log("TAB", focused.join(" | "));
  // mobile
  const m = await browser.newContext({ ...devices["iPhone 13"] });
  const mp = await m.newPage();
  mp.on("pageerror", (e) => errors.push(`mobile :: ${e.message}`));
  for (const [name, path, sel] of [["27-mobile-portal", "", ".cy-portal"], ["28-mobile-analysis", `/pen/${text.id}?mode=analysis`, ".cy-an-line"], ["29-mobile-freestyle", "/freestyle", ".cy-modes"]]) {
    await mp.goto(`${WEB}/#/mondo/cypher${path}`); await mp.waitForSelector(sel); await mp.waitForTimeout(400);
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log("mobile", name, "overflow", overflow);
    await mp.screenshot({ path: `${OUT}/${name}.png` });
  }
  console.log("ERRORS", errors.length); errors.slice(0, 20).forEach((e) => console.log(" ", e.slice(0, 300)));
  await browser.close();
  if (errors.length) process.exit(1);
