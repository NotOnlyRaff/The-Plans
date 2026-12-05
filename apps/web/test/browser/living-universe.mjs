import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";
import { setTimeout as delay } from "node:timers/promises";

const root = process.env.THE_PLAN_TEST_URL || "http://127.0.0.1:5173/";
const fallbackUrl = new globalThis.URL(root);
fallbackUrl.searchParams.set("force-fallback", "1");
const chromePath = process.env.THE_PLAN_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const output = join(process.cwd(), ".local", "sprint-01.2");
const profile = mkdtempSync(join(tmpdir(), "the-plan-living-universe-"));
mkdirSync(output, { recursive: true });

async function until(check, description, timeout = 15_000) {
  const end = Date.now() + timeout;
  let lastError;
  while (Date.now() < end) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await delay(110);
  }
  throw new Error(description, { cause: lastError });
}

const browser = spawn(chromePath, [
  "--headless=new", "--no-first-run", "--no-default-browser-check", "--enable-unsafe-swiftshader",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank",
], { windowsHide: true, stdio: "ignore" });

let socket;
try {
  const port = await until(() => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\r?\n/)[0], "Chrome non risponde");
  const targets = await (await globalThis.fetch("http://127.0.0.1:" + port + "/json/list")).json();
  socket = new globalThis.WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
    browser.once("error", reject);
  });

  let nextId = 0;
  function cdp(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      const finish = ({ data }) => {
        const response = JSON.parse(data);
        if (response.id !== id) return;
        clearTimeout(timeout);
        socket.removeEventListener("message", finish);
        if (response.error) reject(new Error(response.error.message));
        else resolve(response.result);
      };
      const timeout = setTimeout(() => {
        socket.removeEventListener("message", finish);
        reject(new Error("Timeout " + method));
      }, 12_000);
      socket.addEventListener("message", finish);
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function page(expression, awaitPromise = false) {
    const response = await cdp("Runtime.evaluate", { expression, awaitPromise, returnByValue: true });
    if (response.exceptionDetails) throw new Error(response.result.description ?? expression);
    return response.result.value;
  }

  const waitFor = (expression, description) => until(() => page(expression), description);
  const click = (selector) => page("document.querySelector(" + JSON.stringify(selector) + ").click()");
  const focus = (selector) => page("document.querySelector(" + JSON.stringify(selector) + ").focus()");
  const phase = "document.querySelector('.reactor-sphere__principle')?.dataset.phase";
  const quote = "document.querySelector('.principle-quote')?.textContent";

  async function press(key, code) {
    const options = { key, code: key, nativeVirtualKeyCode: code, windowsVirtualKeyCode: code };
    const text = key === "Enter" ? "\r" : undefined;
    await cdp("Input.dispatchKeyEvent", { ...options, type: "keyDown", text, unmodifiedText: text });
    await cdp("Input.dispatchKeyEvent", { ...options, type: "keyUp" });
  }

  async function capture(name, width, height) {
    const { data } = await cdp("Page.captureScreenshot", { format: "png", fromSurface: true });
    const pixels = Buffer.from(data, "base64");
    assert.equal(pixels.readUInt32BE(16), width);
    assert.equal(pixels.readUInt32BE(20), height);
    writeFileSync(join(output, name + ".png"), pixels);
  }

  async function viewport(width, height, mobile = false, url = root) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await cdp("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    await cdp("Page.navigate", { url });
    await waitFor("innerWidth === " + width + " && !!document.querySelector('.deep-space')?.dataset.renderer && document.querySelectorAll('.satellite').length === 6", "Home non disponibile");
  }

  async function geometry(width, height) {
    const data = await page(`(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      return {
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
        core: box(".reactor-sphere"),
        nodes: Array.from(document.querySelectorAll(".satellite"), node => ({
          box: node.getBoundingClientRect().toJSON(),
          orb: node.querySelector(".satellite__core").getBoundingClientRect().toJSON(),
          label: getComputedStyle(node.querySelector(".satellite__content")).visibility,
        })),
        permanentTracks: !!document.querySelector(".orbit-tracks, .reactor-controls"),
        icons: document.querySelectorAll(".satellite svg").length,
      };
    })()`);
    assert.equal(data.width, width);
    assert.equal(data.height, height);
    assert.equal(data.permanentTracks, false);
    assert.equal(data.icons, 0);
    for (const { box, orb, label } of data.nodes) {
      assert.equal(label, "hidden");
      assert.ok(box.width >= 44 && box.height >= 44);
      assert.ok(orb.width >= 14 && orb.width <= 24.5);
      assert.ok(box.left >= 0 && box.top >= 0 && box.right <= width && box.bottom <= height);
      const overlaps = box.left < data.core.right && box.right > data.core.left && box.top < data.core.bottom && box.bottom > data.core.top;
      assert.equal(overlaps, false);
    }
  }

  await cdp("Page.enable");
  await cdp("Page.bringToFront");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    if (location.search.includes("force-fallback")) {
      HTMLCanvasElement.prototype.getContext = function(name, ...args) {
        return name.includes("webgl") ? null : context.call(this, name, ...args);
      };
    }
    const draw = WebGLRenderingContext.prototype.drawArrays;
    window.__drawTimes = [];
    WebGLRenderingContext.prototype.drawArrays = function(...args) {
      window.__drawTimes.push(performance.now());
      return draw.apply(this, args);
    };
  })()` });

  await viewport(1440, 900);
  await geometry(1440, 900);
  await page(`(() => {
    const readings = [];
    const note = () => {
      const state = document.querySelector(".reactor-sphere__principle")?.dataset.phase;
      const text = document.querySelector(".principle-quote")?.textContent;
      if (state !== readings.at(-1)?.state) readings.push({ state, text });
    };
    const observer = new MutationObserver(note);
    observer.observe(document.querySelector(".reactor"), { childList: true, subtree: true, attributes: true, attributeFilter: ["data-phase"] });
    window.__principleReadings = readings;
    note();
  })()`);
  const timeline = [];
  const start = Date.now();
  for (const second of [0, 5, 15, 30]) {
    await delay(Math.max(0, start + second * 1000 - Date.now()));
    await capture(`tempo-${String(second).padStart(2, "0")}s-1440x900`, 1440, 900);
    timeline.push({ seconds: second, phase: await page(phase), quote: await page(quote) });
  }
  const readings = await page("window.__principleReadings");
  assert.ok(["empty", "revealing", "reading", "dissolving"].every((state) => readings.some((sample) => sample.state === state)));
  assert.ok(new Set(readings.filter((sample) => sample.state === "reading").map((sample) => sample.text)).size >= 2);
  const rendering = await page(`(() => {
    const time = performance.now();
    const draws = window.__drawTimes.filter(sample => sample >= time - 5000);
    const gpu = document.querySelector(".space-renderer")?.getContext("webgl");
    const info = gpu?.getExtension("WEBGL_debug_renderer_info");
    const periods = draws.slice(1).map((sample, index) => sample - draws[index]).sort((a, b) => a - b);
    return {
      renderer: document.querySelector(".deep-space").dataset.renderer,
      quality: document.querySelector(".deep-space").dataset.quality,
      gpu: info ? gpu.getParameter(info.UNMASKED_RENDERER_WEBGL) : undefined,
      drawsPerSecond: draws.length / 5,
      drawIntervalMedianMs: periods[Math.floor(periods.length * 0.5)],
      drawIntervalP95Ms: periods[Math.floor(periods.length * 0.95)],
    };
  })()`);
  globalThis.console.log({ timeline, rendering });

  for (const [width, height] of [[1440, 900], [1366, 768], [1000, 876], [832, 574], [390, 844]]) {
    await viewport(width, height, width === 390);
    await waitFor(phase + " === 'reading'", "Il principio non ha completato il fade-in");
    await geometry(width, height);
    await capture(`home-${width}x${height}`, width, height);
  }
  const target = await page("document.querySelector('[data-sector=musica] .satellite__link').getBoundingClientRect().toJSON()");
  const tap = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tap] });
  await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor("Number(getComputedStyle(document.querySelector('[data-sector=musica] .satellite__content')).opacity) === 1", "Il primo tocco non ha mostrato il comando");
  const action = await page("document.querySelector('[data-sector=musica] .satellite__action').getBoundingClientRect().toJSON()");
  const confirm = { x: action.x + action.width / 2, y: action.y + action.height / 2 };
  await cdp("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [confirm] });
  await cdp("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await waitFor("location.hash === '#/settori/musica'", "Il comando touch non ha aperto il settore");

  await viewport(1440, 900);
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await waitFor("getComputedStyle(document.querySelector('.reactor-ring--arcs')).animationName === 'none'", "Preferenza di movimento ridotto non rispettata");
  const anchors = await page("Array.from(document.querySelectorAll('.satellite'), e => e.dataset.sector)");
  for (const id of anchors) {
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: 720, y: 60 });
    await waitFor("!document.querySelector('.satellite__link:hover')", "Il puntatore è ancora su un satellite");
    const rect = await page(`document.querySelector('[data-sector=${id}] .satellite__link').getBoundingClientRect().toJSON()`);
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    await waitFor(`getComputedStyle(document.querySelector('[data-sector=${id}] .satellite__content')).visibility === 'visible'`, "Hover assente su " + id);
    await focus(`[data-sector=${id}] .satellite__link`);
    await press("Enter", 13);
    await waitFor(`location.hash === '#/settori/${id}' && document.activeElement?.id === 'page-title'`, "Invio non apre " + id);
    await click(".sector-page__back");
    await waitFor(`document.querySelector('[data-sector=${id}]')?.dataset.selected === 'true'`, "Selezione persa al ritorno");
  }

  await click(".principle-theme");
  await waitFor("document.querySelector('.principle-dialog')?.open", "Testo integrale non aperto");
  await press("Escape", 27);
  await waitFor("!document.querySelector('.principle-dialog')?.open", "Dialogo non chiuso");
  await click(".principle-pause");
  await waitFor("document.querySelector('.principle-pause')?.getAttribute('aria-pressed') === 'true'", "Pausa non attivata");
  await click(".principle-pause");
  await waitFor("document.querySelector('.principle-pause')?.getAttribute('aria-pressed') === 'false'", "Ripresa non attivata");
  await focus(".reactor-toggle");
  await press("Enter", 13);
  await waitFor("document.activeElement?.id === 'holographic-workspace'", "Apertura Core non riuscita");
  await press("Escape", 27);
  await waitFor("document.activeElement?.classList.contains('reactor-toggle')", "Chiusura o ripristino focus non riusciti");

  await page("(() => {const e=document.querySelector('.graphics-quality select');e.value='eco';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor("document.querySelector('.deep-space').dataset.quality === 'eco'", "Eco non applicato");
  const canLoseContext = await page(`(() => {
    if (document.querySelector(".deep-space").dataset.renderer !== "webgl") return false;
    window.__contextLoss = document.querySelector(".space-renderer").getContext("webgl").getExtension("WEBGL_lose_context");
    return Boolean(window.__contextLoss);
  })()`);
  if (canLoseContext) {
    await page("window.__contextLoss.loseContext()");
    await waitFor("document.querySelector('.deep-space').dataset.renderer === 'canvas'", "Fallback dopo perdita del contesto non inizializzato");
    await page("window.__contextLoss.restoreContext()");
    await waitFor("document.querySelector('.deep-space').dataset.renderer === 'webgl'", "Contesto WebGL non ripristinato");
    globalThis.console.log("Perdita e ripristino del contesto WebGL verificati.");
  }
  await viewport(1440, 900, false, fallbackUrl.href);
  await waitFor("document.querySelector('.deep-space').dataset.renderer === 'canvas' && document.querySelector('.space-fallback').width > 300", "Fallback Canvas 2D non inizializzato");
  await waitFor("document.querySelector('.graphics-quality select').value === 'eco' && " + phase + " === 'reading'", "Qualità o testo non disponibili nel fallback");
  await capture("fallback-1440x900", 1440, 900);
  await click(".reactor-toggle");
  await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Core non utilizzabile nel fallback");
  globalThis.console.log("Verificati 5 viewport, sequenza temporale, touch, 6 hover e rotte da tastiera, principio integrale, pausa, Core, movimento ridotto e fallback.");
} finally {
  socket?.close();
  browser.kill();
}
