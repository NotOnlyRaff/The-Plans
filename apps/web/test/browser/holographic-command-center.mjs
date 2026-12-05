import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "./chrome-harness.mjs";

await withChrome("sprint-02b-overview-regression", async ({ cdp, page, waitFor, click, capture, viewport, bounds, press }) => {
  async function openCenter() {
    await click(".reactor-toggle span");
    await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'true'", "Il Command Center non si apre");
    assert.equal(await page("document.activeElement?.classList.contains('cc-scene')"), true, "Il focus non entra nella scena");
    await delay(1450);
  }

  async function assertOverview(width, height) {
    assert.equal(await page("document.documentElement.scrollHeight <= innerHeight"), true, "La scena scorre verticalmente");
    for (const selector of [".reactor", ".cc-console", ".cc-projection--priorities", ".cc-projection--timeline", ".cc-dock"]) {
      const box = await bounds(selector);
      assert.ok(box.left >= -1 && box.right <= width + 1 && box.top >= -1 && box.bottom <= height + 1, selector + " fuori viewport");
    }
    assert.equal(await page("document.querySelectorAll('.cc-dock__item').length"), 6);
    assert.equal(await page("document.querySelectorAll('.cc-dock__item[data-status=open]').length"), 2);
    assert.equal(await page("document.querySelector('.cc-mission__rows').textContent.includes('Nessun dato')"), true);
  }

  await viewport(1440, 900);
  await openCenter();
  await assertOverview(1440, 900);
  await capture("overview-1440x900", 1440, 900);

  await click(".cc-projection--priorities .cc-projection__focus");
  await waitFor("document.querySelector('.cc-scene')?.dataset.focus === 'priorities'", "Focus Priorities assente");
  await delay(760);
  assert.ok((await bounds(".cc-projection--priorities")).width > 650);
  await capture("focus-priorities-1440x900", 1440, 900);

  await page("document.querySelector('.cc-projection--priorities .cc-projection__focus').focus()");
  await press("Escape", 27);
  await waitFor("document.querySelector('.cc-scene')?.dataset.focus === 'overview'", "Escape non torna alla panoramica");
  await delay(760);

  await click(".cc-projection--timeline .cc-projection__focus");
  await waitFor("document.querySelector('.cc-scene')?.dataset.focus === 'timeline'", "Focus Timeline assente");
  await delay(760);
  await capture("focus-timeline-1440x900", 1440, 900);
  await click(".cc-timeline__period button:nth-child(1)");
  assert.equal(await page("document.querySelector('.cc-timeline__period button[aria-pressed=true]').textContent"), "DAY");
  await click(".cc-projection--timeline .cc-projection__focus");
  await delay(760);

  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await page("getComputedStyle(document.querySelector('.cc-console__ring--outer')).animationDuration"), "0s");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });

  await page("document.querySelector('#jarvis-command').focus()");
  await cdp("Input.insertText", { text: "aiuto" });
  await press("Enter", 13);
  await waitFor("document.querySelector('.cc-console__response')?.textContent.includes('Comandi locali')", "Il comando aiuto non risponde");

  await click(".cc-dock__item:first-of-type");
  await waitFor("document.querySelector('.cc-scene')?.dataset.open === 'false'", "La chiusura non funziona");
  await delay(850);
  assert.equal(await page("document.querySelectorAll('.satellite').length"), 6);
  assert.equal(await page("document.querySelector('.reactor-sphere__principle') !== null"), true);

  await viewport(1366, 768);
  await openCenter();
  await assertOverview(1366, 768);
  await capture("overview-1366x768", 1366, 768);

  await viewport(390, 844, true);
  await openCenter();
  await click("[data-dock-module=priorities]");
  await waitFor("document.querySelector('[data-projection=priorities]')?.dataset.compactHidden === 'false'", "Priorities non visibile");
  const reactor = await bounds(".reactor");
  const console = await bounds(".cc-console");
  const projection = await bounds(".cc-projection--priorities");
  assert.ok(reactor.bottom < console.top && console.bottom < projection.top + 10, "Mobile: le aree si sovrappongono");
  assert.ok(projection.left >= 0 && projection.right <= 390 && projection.bottom <= 844);
  await capture("mobile-390x844", 390, 844);
  await click("[data-dock-module=timeline]");
  await waitFor("document.querySelector('[data-projection=timeline]')?.dataset.compactHidden === 'false'", "Switch mobile non disponibile");
  await capture("mobile-timeline-390x844", 390, 844);
  await click(".cc-projection--timeline .cc-projection__focus");
  await waitFor("document.querySelector('.cc-scene')?.dataset.focus === 'timeline'", "Focus mobile non disponibile");
  await delay(760);
  await capture("mobile-focus-390x844", 390, 844);

  globalThis.console.log("Verificati Overview, Focus, ritorno, input locale, dock e layout desktop/laptop/mobile.");
});
