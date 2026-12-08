// Sprint 07.D · THE BREAK. Writes only disposable data through the isolated UI.
// Run with THE_PLAN_TEST_URL=http://127.0.0.1:5202/ and THE_PLAN_TEST_DATABASE_URL for audit_break.
import assert from "node:assert/strict";
import console from "node:console";
import { randomUUID } from "node:crypto";
import process from "node:process";
import { URL } from "node:url";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const db = new URL(process.env.THE_PLAN_TEST_DATABASE_URL);
const web = new URL(testUrl);
assert.match(db.protocol, /^postgres(?:ql)?:$/u);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.pathname, "/audit_break", "Serve il database temporaneo dedicato audit_break.");
assert.equal(web.origin, "http://127.0.0.1:5202");
assert.equal(web.pathname, "/");
assert.equal(web.username || web.password, "");

for (const address of ["http://127.0.0.1:3032/environment", new URL("/api/environment", web)]) {
  const response = await globalThis.fetch(address, { redirect: "error", signal: globalThis.AbortSignal.timeout(8_000) });
  assert.equal(response.status, 200);
  const environment = await response.json();
  assert.equal(environment.mode, "test");
  assert.equal(environment.database, "audit_break");
  assert.equal(environment.ai.realProviders, false);
}

const q = JSON.stringify;
const world = "#/mondo/break";
const satellite = '.satellite[data-sector="musica"] .satellite__link';
const portal = ".break-portal";
const dial = `${portal}__dial`;
const record = `${portal}__record`;
const worldShell = '[data-world="break"]';
const primary = [
  ["dashboard", "Dashboard"], ["school", "School"], ["roots", "Roots|Hip.Hop Atlas"],
  ["crates", "Crates|Collezione"], ["theory", "Theory|Teoria"], ["studio", "Studio"],
  ["lab", "Lab"], ["workshop", "Workshop"], ["glossary", "Glossario"], ["settings", "Impostazioni"],
];
const desktop = { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false };
const mobile = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const runId = randomUUID().slice(0, 8);

await withChrome("sprint-07-break", async ({ page, waitFor, cdp, capture, focus, press, bounds, tap }) => {
  const el = (selector) => `document.querySelector(${q(selector)})`;
  const all = (selector) => `[...document.querySelectorAll(${q(selector)})]`;
  const has = (selector) => waitFor(`!!${el(selector)}`, "Elemento assente: " + selector);
  const text = (value) => waitFor(`document.body.innerText.includes(${q(value)})`, "Testo assente: " + value);
  const href = (path = "") => path ? world + "/" + path : world;
  const section = async (path) => waitFor(
    `location.hash.split("?")[0].replace(/\\/$/u, "") === ${q(href(path))}`, "Percorso assente: " + href(path),
  );
  const route = async (path = "") => {
    const url = new URL(web);
    url.hash = href(path);
    await cdp("Page.navigate", { url: url.href });
    await section(path);
    await has(worldShell);
  };
  const isHeading = (pattern) => waitFor(
    `new RegExp(${q(pattern)}, "iu").test(${el(worldShell + " #page-title")}?.textContent ?? "")`,
    "Titolo della sezione assente: " + pattern,
  );
  const click = async (selector) => {
    await has(selector);
    await page(`${el(selector)}.click()`);
  };
  const btn = (label, selector = "button") => `${all(selector)}.find((button) =>
    !button.disabled && button.getClientRects().length > 0 &&
      (button.getAttribute("aria-label") || button.textContent.trim()) === ${q(label)})`;
  const clickButton = async (label, selector) => {
    const target = btn(label, selector);
    await waitFor(`!!${target}`, "Pulsante assente: " + label);
    await page(`${target}.click()`);
  };
  const enterButton = async (label) => {
    const target = btn(label);
    await waitFor(`!!${target}`, "Pulsante assente: " + label);
    await page(`${target}.focus()`);
    await press("Enter", 13);
  };
  const fill = async (selector, value) => {
    await has(selector);
    await page(`(() => {
      const field = ${el(selector)};
      const prototype = field.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, ${q(value)});
      field.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
  };
  const images = () => page(
    `Promise.all(${all(portal + "__deck img")}.map((image) => image.decode())).then(() => true)`, true,
  );
  const reload = async () => {
    await page("window.__breakBeforeReload = true");
    await cdp("Page.reload");
    await waitFor("document.readyState === 'complete' && !window.__breakBeforeReload", "Ricarica non completata.");
    await has(worldShell);
  };
  const shot = async (name, viewport = desktop) => {
    await page("window.scrollTo({ top: 0, behavior: 'instant' })");
    await page("document.fonts.ready.then(() => true)", true);
    await page(`Promise.allSettled((${el(record)}?.getAnimations() ?? [])
      .map((animation) => animation.finished)).then(() => true)`, true);
    await page("new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))", true);
    await capture(name, viewport.width, viewport.height);
  };
  const track = (expected) => waitFor(
    `${el(dial)}?.getAttribute("aria-valuenow") === ${q(String(expected))}`, "Traccia inattesa: " + expected,
  );
  const dialKey = async (key, code) => {
    await focus(dial);
    await press(key, code);
  };
  const dialPoint = (rect, angle) => {
    const radians = angle * Math.PI / 180;
    return {
      x: Math.round(rect.left + rect.width * (0.5 + 0.39 * Math.sin(radians))),
      y: Math.round(rect.top + rect.height * (0.5 - 0.39 * Math.cos(radians))),
    };
  };
  const drag = async (angles, touch = false, finish = "release") => {
    const rect = await bounds(dial);
    assert.ok(rect.width > 0);
    if (touch) {
      await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [dialPoint(rect, angles[0])] });
      for (const angle of angles.slice(1)) {
        await cdp("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [dialPoint(rect, angle)] });
      }
      await cdp("Input.dispatchTouchEvent", { type: finish === "cancel" ? "touchCancel" : "touchEnd", touchPoints: [] });
    } else {
      const start = dialPoint(rect, angles[0]);
      await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...start, buttons: 0 });
      await cdp("Input.dispatchMouseEvent", { type: "mousePressed", ...start, button: "left", buttons: 1, clickCount: 1 });
      for (const angle of angles.slice(1)) {
        await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...dialPoint(rect, angle), buttons: 1 });
      }
      await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", ...dialPoint(rect, angles.at(-1)), button: "left", buttons: 0, clickCount: 1 });
    }
  };

  await cdp("Emulation.setDeviceMetricsOverride", desktop);
  await cdp("Page.navigate", { url: new URL("/#/", web).href });
  await has(satellite);
  assert.equal(await page(`${el(satellite)}.getAttribute("href")`), world);
  assert.equal(await page("performance.getEntriesByType('resource').some((entry) => /(?:turntable|record)\\.webp/.test(entry.name))"), false);
  await focus(satellite);
  await press("Enter", 13);
  await section("");
  await has(dial);
  await has(".deep-space");
  await track(1);
  await images();
  await shot("break-turntable");

  await dialKey("ArrowRight", 39);
  await track(2);
  await dialKey("End", 35);
  await track(8);
  await clickButton("Traccia successiva");
  await track(1);
  await drag([170, 179, 187, 200, 219, 239, 260]);
  await track(7);
  await shot("break-vinyl-selection");
  await dialKey("Enter", 13);
  await section("lab");
  await isHeading("Lab");
  await waitFor(`!${el(dial)}`, "Il giradischi è rimasto montato nel laboratorio.");
  await click(".world-shell__brand");
  await section("");
  await track(7);
  await reload();
  await track(7);
  await fill(`${portal}__index input[type="search"]`, "xyz " + runId);
  await text("Nessuna traccia corrisponde alla ricerca.");
  await clickButton("Vista compatta");
  await waitFor(`!${el(dial)}`, "Il giradischi è rimasto montato in vista compatta.");
  await has(`${portal}__open[href="${href("lab")}"]`);
  await clickButton("Vista compatta");
  await track(7);

  for (const [path, title] of primary) {
    await route(path);
    await isHeading(title);
    await waitFor(`!${el(dial)}`, "Il giradischi è rimasto montato su " + path);
    await shot("break-" + path);
  }
  console.log("THE BREAK: ingresso dall’universo, otto tracce e due utilità raggiungibili, gesto, tastiera e ripresa verificati.");

  await route("school");
  const firstModule = '.brk-list a[href^="' + href("school") + '/"]';
  await click(firstModule);
  const firstWeek = '.brk-list a[href^="' + href("school") + '/"]';
  await waitFor(`new RegExp("^#/mondo/break/school/[^/]+$").test(location.hash)
    && ${all(firstWeek)}.some((node) => node.getAttribute("href").split("/").length === 6)`, "Prima settimana originale assente.");
  await page(`${all(firstWeek)}.find((node) => node.getAttribute("href").split("/").length === 6).click()`);
  const checkbox = ".brk-panel .brk-list .brk-check input[type=checkbox]";
  await waitFor(`Boolean(${el(checkbox)}) && !${el(checkbox)}.disabled`, "Attività originale non disponibile.");
  const checked = await page(`${el(checkbox)}.checked`);
  await click(checkbox);
  await waitFor(`${el(checkbox)}?.checked === ${q(!checked)} && !${el(checkbox)}.disabled`, "Completamento dell’attività assente.");
  await reload();
  await waitFor(`${el(checkbox)}?.checked === ${q(!checked)} && !${el(checkbox)}.disabled`, "Completamento perso dopo la ricarica.");
  await shot("break-school-week");

  await route("workshop");
  await clickButton("Nuovo progetto musicale");
  const project = "Progetto sintetico " + runId;
  await fill(".brk-editor input[name=title]", project);
  await fill(".brk-editor textarea[name=description]", "Prova di un arrangiamento strumentale.");
  await fill(".brk-editor input[name=bpm]", "88");
  await clickButton("Salva progetto");
  await isHeading(project);
  const projectRoute = await page("location.hash");
  assert.match(projectRoute, /^#\/mondo\/break\/workshop\/[0-9a-f-]{36}$/u);
  const projectId = projectRoute.split("/").at(-1);
  const canonicalProject = await globalThis.fetch(new URL("/api/worlds/musica/projects/" + projectId, web), { redirect: "error" });
  assert.equal(canonicalProject.status, 200);
  assert.equal((await canonicalProject.json()).title, project);
  await shot("break-musical-project");
  await clickButton("Aggiungi · Nota di diario");
  const note = "Nota sintetica " + runId;
  const noteBody = "Esercizio sintetico: ripetere la battuta a metà velocità.";
  await fill(".brk-editor input[name=title]", note);
  await fill(".brk-editor textarea[name=body]", noteBody);
  await clickButton("Salva", ".brk-editor button");
  await text(note);
  await route("workshop/journal");
  await isHeading("Studio Journal");
  await reload();
  await fill(".brk-panel input[type=search]", runId);
  await clickButton("Cerca", ".brk-panel button");
  const noteLink = `${all(".brk-list a")}.find((link) => link.textContent === ${q(note)})`;
  await waitFor(`!!${noteLink}`, "Annotazione persistente non trovata.");
  await page(`${noteLink}.click()`);
  await isHeading(note);
  await text(noteBody);
  await waitFor(`${all(".brk-actions a")}.some((link) =>
    link.textContent === "Progetto associato" && link.getAttribute("href") === ${q(projectRoute)})`, "La nota non conserva il riferimento al progetto.");
  console.log("THE BREAK: completamento settimana, progetto canonico e nota sintetica associata e ricercabile verificati.");

  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp("Emulation.setDeviceMetricsOverride", mobile);
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true });
  await route("");
  await has(dial);
  await images();
  await waitFor("innerWidth === 390 && matchMedia('(prefers-reduced-motion: reduce)').matches", "Emulazione mobile non applicata.");
  await page(`${el(dial)}.scrollIntoView({ block: "center", behavior: "instant" })`);
  const mobileTrack = Number(await page(`${el(dial)}.getAttribute("aria-valuenow")`));
  await drag([205, 221, 240, 261, 282, 295], true);
  const expected = ((mobileTrack - 3 + 8) % 8) + 1;
  await track(expected);
  await drag([172, 181, 209, 222], true, "cancel");
  await track(expected);
  assert.equal(await page(`getComputedStyle(${el(record)}).transitionDuration`), "0s");
  await waitFor("document.documentElement.scrollWidth <= innerWidth", "Overflow nella vista mobile.");
  await shot("break-mobile", mobile);
  const touchPosition = await page(`(() => {
    const target = ${el(portal + "__open")};
    target.scrollIntoView({ block: "center", behavior: "instant" });
    const rect = target.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await tap(touchPosition);
  await section(primary[expected - 1][0]);
  console.log("THE BREAK: touchscreen, annullamento, navigazione e movimento ridotto verificati a 390 × 844.");

  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
  await cdp("Emulation.setDeviceMetricsOverride", desktop);
  await route("lab/piano");
  await text("Pianoforte virtuale");
  await has(".break-lab-keys button");
  await focus(".break-lab-keys button");
  const key = (type, letter) => cdp("Input.dispatchKeyEvent", {
    type, key: letter.toLowerCase(), code: "Key" + letter,
    nativeVirtualKeyCode: letter.charCodeAt(0), windowsVirtualKeyCode: letter.charCodeAt(0),
  });
  await key("keyDown", "A");
  await key("keyDown", "S");
  await waitFor(`${all('.break-lab-keys button[aria-pressed="true"]')}.length === 2`, "Il piano non riconosce le due note premute.");
  await key("keyUp", "A");
  await key("keyUp", "S");
  await waitFor(`${all('.break-lab-keys button[aria-pressed="true"]')}.length === 0`, "Le note del piano restano premute.");
  await shot("break-piano");

  await route("lab/harmony");
  await clickButton("Accordi");
  await has('.break-lab-tones li');
  await shot("break-chord-explorer");
  await route("lab/rhythm");
  await text("Ritmo e groove");
  await shot("break-rhythm-lab");
  await clickButton("Metronomo");
  await enterButton("Avvia ritmo");
  await waitFor(`!!${btn("Ferma ritmo")}`, "Trasporto del metronomo non attivo.");
  await enterButton("Ferma ritmo");
  await waitFor(`!!${btn("Avvia ritmo")}`, "Il metronomo non torna a riposo.");
  await route("lab/ear");
  await text("Allenamento dell’orecchio");
  await shot("break-ear-training");

  await route("lab/sampling");
  await text("Campionamento");
  const uploader = '.break-lab-card input[type="file"]';
  await has(uploader);
  await page(`(() => {
    const rate = 16000, frames = 8000, bytes = frames * 2;
    const wav = new ArrayBuffer(44 + bytes), data = new DataView(wav);
    const tag = (offset, value) => {
      for (let index = 0; index < value.length; index++) data.setUint8(offset + index, value.charCodeAt(index));
    };
    tag(0, "RIFF"); data.setUint32(4, 36 + bytes, true); tag(8, "WAVE");
    tag(12, "fmt "); data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, 1, true);
    data.setUint32(24, rate, true); data.setUint32(28, rate * 2, true); data.setUint16(32, 2, true); data.setUint16(34, 16, true);
    tag(36, "data"); data.setUint32(40, bytes, true);
    for (let sample = 0; sample < frames; sample++) {
      data.setInt16(44 + sample * 2, Math.sin(sample * 440 * 2 * Math.PI / rate) * 5000, true);
    }
    const transfer = new DataTransfer();
    transfer.items.add(new File([wav], "tono-sintetico.wav", { type: "audio/wav" }));
    const input = ${el(uploader)};
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await has('.break-lab-score svg[aria-label^="Forma d’onda"]');
  await fill('.break-lab-card input[name="chop"]', "Tono sintetico");
  await clickButton("Assegna selezione al prossimo pad");
  await text("Pad 1: Tono sintetico");
  await shot("break-sampling-lab");
  console.log("THE BREAK: due note e rilascio del piano, metronomo avviato e fermato, tono sintetico decodificato e assegnato a un pad.");

  await route("lab/harmony");
  await clickButton("Progressioni");
  await fill('.break-lab-archive input[name="title"]', "Progressione audit " + runId);
  await clickButton("Salva", ".break-lab-archive button");
  await text("Salvato nell’archivio.");
  await reload();
  await clickButton("Progressioni");
  await waitFor(all('.break-lab-archive select option') + ".some((entry) => entry.textContent.includes(" + q(runId) + "))", "Progressione assente dopo ricarica.");
  await enterButton("Ascolta progressione");
  await waitFor("document.body.innerText.includes('Motore audio attivo')", "Progressione senza motore audio.");
  await shot("break-progression");

  await route("lab/rhythm");
  await click('.break-lab-sequencer td button');
  await fill('.break-lab-archive input[name="title"]', "Pattern audit " + runId);
  await clickButton("Salva", ".break-lab-archive button");
  await text("Salvato nell’archivio.");
  await enterButton("Avvia ritmo");
  await enterButton("Ferma tutto");
  await waitFor("!!" + btn("Avvia ritmo"), "Stop generale non ha riarmato il trasporto.");
  await reload();
  await waitFor(all('.break-lab-archive select option') + ".some((entry) => entry.textContent.includes(" + q(runId) + "))", "Pattern assente dopo ricarica.");

  await route("lab/synth");
  await text("Un oscillatore per voce");
  await has(".break-lab-keys button");
  await focus(".break-lab-keys button");
  await key("keyDown", "A");
  await waitFor(all('.break-lab-keys button[aria-pressed="true"]') + ".length === 1", "Il sintetizzatore non riceve la nota.");
  await key("keyUp", "A");
  await shot("break-synth-lab");

  await route("lab/effects");
  await enterButton("B · segnale elaborato");
  await enterButton("A · segnale originale");
  await shot("break-effects-lab");

  await route("lab/analyzer");
  await enterButton("Analizza una sequenza");
  await waitFor("document.body.innerText.includes('Motore audio attivo')", "Analizzatore senza segnale attivo.");
  await clickButton("Spettro FFT");
  await has('canvas[aria-label^="Spettro FFT"]');
  await shot("break-analyzer");
  await route("lab/midi");
  await text("Ingresso MIDI");
  await has(".break-lab-keys button");
  await shot("break-midi");
  console.log("THE BREAK: progressione e pattern persistenti, stop generale, sintetizzatore, effetti A/B, analizzatore e fallback MIDI verificati.");
});
