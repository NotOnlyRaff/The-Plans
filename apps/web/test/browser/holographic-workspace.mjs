import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "./chrome-harness.mjs";

await withChrome("sprint-02b", async ({ cdp, page, waitFor, capture, viewport, bounds, focus, press, tap }) => {
  const scene = "#holographic-workspace";
  const frame = (id) => `[data-projection="${id}"]`;
  const dock = (id) => `[data-dock-module="${id}"]`;
  const grip = (id, mode) => `${frame(id)} [data-window-control="${mode}"]`;
  const minimize = (id) => `${frame(id)} [aria-label^="Minimizza"]`;
  const close = (id) => `${frame(id)} [aria-label^="Chiudi"]`;
  const maximize = (id) => `${frame(id)} .cc-projection__focus`;
  const select = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
  const boxCenter = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const hit = async (selector) => boxCenter(await bounds(selector));
  const stack = (id) => page(`Number(getComputedStyle(${select(frame(id))}).zIndex)`);
  const phase = (value) => waitFor(`${select(scene)}.dataset.focus === '${value}'`, `Focus atteso: ${value}`);
  const active = (id) => waitFor(`${select(frame(id))}?.dataset.active === 'true'`, `Proiezione attiva attesa: ${id}`);
  const status = (id, value) => waitFor(`${select(dock(id))}.dataset.status === '${value}'`, `Stato atteso per ${id}: ${value}`);
  const logicalRect = (id) => page(`(() => {
    const node = ${select(frame(id))};
    return { x: node.offsetLeft, y: node.offsetTop, width: node.offsetWidth, height: node.offsetHeight };
  })()`);
  const settleRect = (id, rect) => waitFor(`(() => {
    const node = ${select(frame(id))};
    return node.offsetLeft === ${rect.x} && node.offsetTop === ${rect.y} &&
      node.offsetWidth === ${rect.width} && node.offsetHeight === ${rect.height};
  })()`, `Geometria inattesa per ${id}`);

  async function mouse(type, point) {
    await cdp("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: type === "mouseMoved" ? 0 : 1, buttons: type === "mouseReleased" ? 0 : 1 });
  }

  async function clickAt(selector) {
    const point = await hit(selector);
    await mouse("mousePressed", point);
    await mouse("mouseReleased", point);
  }

  async function drag(id, mode, delta) {
    const start = await hit(grip(id, mode));
    const initial = await logicalRect(id);
    await mouse("mousePressed", start);
    assert.equal(await page(`${select(frame(id))}.dataset.gesture`), mode, "La presa non ha attivato il trascinamento");
    const middle = { x: start.x + delta.x / 2, y: start.y + delta.y / 2 };
    const end = { x: start.x + delta.x, y: start.y + delta.y };
    await mouse("mouseMoved", middle);
    await mouse("mouseMoved", end);
    const preview = await logicalRect(id);
    assert.notDeepEqual(preview, initial, JSON.stringify({ start, end, preview, initial }));
    await mouse("mouseReleased", end);
    assert.equal(await page(`${select(frame(id))}.hasAttribute('data-gesture')`), false);
    await delay(350);
  }

  async function openCenter(mobile = false) {
    if (mobile) await tap(await hit(".reactor-toggle"));
    else await clickAt(".reactor-toggle");
    await waitFor(`${select(scene)}?.dataset.open === 'true'`, "Command Center chiuso");
    await delay(1300);
  }

  async function command(text) {
    await focus("#jarvis-command");
    await cdp("Input.insertText", { text });
    await press("Enter", 13);
  }

  await viewport(1440, 900);
  await openCenter();
  await phase("overview");
  assert.equal(await page("document.querySelectorAll('[data-projection]').length"), 2);
  assert.ok(await page("document.documentElement.scrollHeight <= innerHeight"), "Overview oltre il viewport");
  await capture("overview-1440x900", 1440, 900);

  await page(`(() => {
    const space = document.querySelector('.deep-space');
    window.__workspaceCanvas = space.querySelector('.space-renderer');
    window.__workspaceRendererChanges = 0;
    new MutationObserver((changes) => { window.__workspaceRendererChanges += changes.length; })
      .observe(space, { attributes: true, attributeFilter: ['data-renderer'] });
  })()`);
  const before = await logicalRect("priorities");
  await drag("priorities", "move", { x: 585, y: 20 });
  await active("priorities");
  const moved = await logicalRect("priorities");
  assert.ok(Math.abs(moved.x - before.x - 585) <= 1 && Math.abs(moved.y - before.y - 20) <= 1, JSON.stringify({ before, moved }));
  const timeline = await logicalRect("timeline");
  assert.ok(moved.x < timeline.x + timeline.width && moved.x + moved.width > timeline.x, "Le finestre devono sovrapporsi");
  assert.ok(await stack("priorities") > await stack("timeline"));
  await clickAt(`${frame("timeline")} h2`);
  await active("timeline");
  assert.ok(await stack("timeline") > await stack("priorities"));

  await clickAt(dock("priorities"));
  await delay(350);
  await drag("priorities", "resize", { x: 103, y: 56 });
  const resized = await logicalRect("priorities");
  assert.equal(resized.x, moved.x);
  assert.ok(resized.width >= moved.width + 101, "Resize orizzontale incompleto");
  assert.ok(resized.height >= moved.height + 54, "Resize verticale incompleto");
  const handle = await hit(grip("priorities", "move"));
  await drag("priorities", "move", { x: 2 - handle.x, y: 2 - handle.y });
  const clamped = await logicalRect("priorities");
  assert.ok(clamped.x > 0 && clamped.x <= 17 && clamped.y >= 60 && clamped.y <= 70, "La finestra deve restare recuperabile");
  await focus(grip("priorities", "move"));
  await press("ArrowDown", 40);
  const nudged = { ...clamped, y: clamped.y + 8 };
  await settleRect("priorities", nudged);
  await focus(grip("priorities", "resize"));
  await press("ArrowRight", 39);
  await settleRect("priorities", { ...nudged, width: clamped.width + 8 });
  assert.equal(await page("window.__workspaceCanvas === document.querySelector('.space-renderer') && window.__workspaceRendererChanges === 0"), true, "Il renderer è stato ricreato");

  // Sprint 09.4 · Moduli 3D è ritirato: la terza proiezione è Life Horizon dal menu Strumenti, la quarta Connessioni.
  await clickAt(dock("tools"));
  await waitFor(`!!${select('.cc-dock-menu [data-menu-item="horizon"]')}`, "Menu Strumenti non aperto");
  await clickAt('.cc-dock-menu [data-menu-item="horizon"]');
  await active("horizon");
  await delay(600);
  await clickAt(dock("jarvis"));
  await active("jarvis");
  assert.equal(await page("document.querySelectorAll('[data-projection]').length"), 4);
  await clickAt(dock("priorities"));
  await active("priorities");
  await delay(400);
  await drag("priorities", "move", { x: 16, y: 198 });
  await capture("quattro-proiezioni-1440x900", 1440, 900);

  await clickAt(maximize("priorities"));
  await phase("priorities");
  await delay(650);
  assert.ok((await logicalRect("priorities")).width > 800);
  await capture("focus-priorita-1440x900", 1440, 900);
  await press("Escape", 27);
  await phase("overview");
  await delay(650);

  await command("  FoCuS   CaLeNdArIo ");
  await phase("timeline");
  await command("overview");
  await phase("overview");
  await command("help");
  const help = await page(`${select(".cc-console__response")}.textContent`);
  for (const name of ["apri priorità", "apri calendario", "focus priorità", "focus calendario", "overview", "torna home", "ripristina layout"]) assert.ok(help.includes(name), name);
  await command("mossa inesistente");
  assert.match(await page(`${select(".cc-console__response")}.textContent`), /sconosciuto.*help/i);

  await delay(650);
  await clickAt(minimize("priorities"));
  await status("priorities", "minimized");
  assert.equal(await page(`document.activeElement?.dataset.dockModule`), "priorities");
  await clickAt(dock("priorities"));
  await active("priorities");
  await status("priorities", "open");
  const savedGeometry = await logicalRect("priorities");
  await clickAt(dock("timeline"));
  await delay(400);
  await clickAt(minimize("timeline"));
  await status("timeline", "minimized");
  await clickAt(dock("jarvis"));
  await delay(400);
  await clickAt(close("jarvis"));
  await status("jarvis", "closed");
  await clickAt(dock("priorities"));
  await active("priorities");

  await command("torna home");
  await waitFor(`${select(scene)}.dataset.open === 'false'`, "Il comando non torna alla Home");
  await delay(850);
  await openCenter();
  assert.deepEqual(await logicalRect("priorities"), savedGeometry);
  await cdp("Page.reload");
  await waitFor(`!!${select(".reactor-toggle")}`, "Home indisponibile dopo reload");
  await openCenter();
  await status("timeline", "minimized");
  await status("jarvis", "closed");
  await waitFor(`!!${select(frame("horizon"))}`, "Life Horizon non ripristinato dopo la ricarica");
  await active("priorities");
  assert.ok(await stack("priorities") > await stack("horizon"));
  assert.deepEqual(await logicalRect("priorities"), savedGeometry);
  await command("apri calendario");
  await active("timeline");
  await status("timeline", "open");
  await command("apri priorità");
  await active("priorities");
  await phase("overview");

  await cdp("Emulation.setDeviceMetricsOverride", { width: 1024, height: 700, deviceScaleFactor: 1, mobile: false });
  await waitFor("innerWidth === 1024", "Il viewport non è cambiato");
  await delay(500);
  for (const id of ["priorities", "timeline", "horizon"]) {
    const box = await logicalRect(id);
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1024 && box.y + box.height <= 700, `Proiezione non recuperabile: ${id}`);
  }
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await settleRect("priorities", savedGeometry);

  await command("ripristina layout");
  await waitFor(`${select(".cc-reset")}.open`, "Conferma reset non visibile");
  await press("Escape", 27);
  await waitFor(`!${select(".cc-reset")}.open`, "Escape non ha annullato il reset");
  assert.deepEqual(await logicalRect("priorities"), savedGeometry);
  await clickAt(dock("tools"));
  await waitFor(`!!${select('.cc-dock-menu [data-menu-item="reset"]')}`, "Menu Strumenti non aperto");
  await clickAt('.cc-dock-menu [data-menu-item="reset"]');
  await waitFor(`${select(".cc-reset")}.open`, "Reset dal dock non visibile");
  await clickAt('.cc-reset button[type="submit"]');
  await waitFor(`!${select(frame("horizon"))}`, "Life Horizon ancora aperto dopo il reset");
  await settleRect("priorities", before);

  await viewport(390, 844, true);
  await openCenter(true);
  assert.equal(await page("document.querySelectorAll('[data-projection][data-compact-hidden=false]').length"), 1);
  assert.equal(await page("document.querySelectorAll('[data-window-control]').length"), 0);
  await tap(await hit(dock("more")));
  await waitFor(`!!${select('.cc-dock-menu [data-menu-item="horizon"]')}`, "Menu Altro non aperto");
  await tap(await hit('.cc-dock-menu [data-menu-item="horizon"]'));
  await active("horizon");
  await delay(500);
  await tap(await hit(dock("timeline")));
  await active("timeline");
  assert.equal(await page(`${select(frame("timeline"))}.inert`), false);
  assert.equal(await page("document.querySelectorAll('[data-projection][data-compact-hidden=false]').length"), 1);
  await delay(500);
  await capture("mobile-390x844", 390, 844);

  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await page(`getComputedStyle(${select(frame("timeline"))}).transitionDuration`), "0s");
  globalThis.console.log("Verificati drag e resize reali, ordine, quattro proiezioni, tastiera, persistenza, reset, comandi, renderer stabile e mobile.");
});
