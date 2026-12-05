import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { withChrome } from "./chrome-harness.mjs";

await withChrome("sprint-01.3", async ({ cdp, page, waitFor, bounds, viewport, capture, focus, press, tap }) => {
  const node = (id) => `[data-sector="${id}"]`;
  const orb = (id) => `${node(id)} .satellite__core`;
  const center = (rect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
  const move = (point) => cdp("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  const expanded = (id) => `(document.querySelector('${node(id)}').dataset.expanded === 'true')`;

  async function stable(id) {
    await waitFor(`Number(getComputedStyle(document.querySelector('${node(id)} .satellite__content')).opacity) === 1`, "Contenuto non visibile");
    await delay(65);
  }

  async function checkLayout(id, width, height) {
    const box = await bounds(orb(id));
    const reactor = await bounds(".reactor-rings");
    assert.ok(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height);
    const a = center(box);
    const b = center(reactor);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (box.width + reactor.width) / 2);
    for (const part of ["title", "stats", "action"]) {
      const rect = await bounds(`${node(id)} .satellite__${part}`);
      for (const x of [rect.left, rect.right]) {
        for (const y of [rect.top, rect.bottom]) {
          assert.ok(Math.hypot(x - a.x, y - a.y) <= box.width / 2, part + " fuori dalla sfera");
        }
      }
    }
    return box;
  }

  await viewport(1440, 900);
  await waitFor("document.querySelector('.reactor-sphere__principle')?.dataset.phase === 'reading'", "Reattore non pronto");
  assert.equal(await page("document.querySelectorAll('.satellite[data-expanded=true], .satellite__panel, .satellite__label, [role=tooltip]').length"), 0);
  const initial = await bounds(orb("lavoro"));
  assert.ok(initial.width >= 18 && initial.width <= 26);
  await capture("riposo-1440x900", 1440, 900);
  await move(center(initial));
  await waitFor(expanded("lavoro"), "L'hover non espande");
  const transitions = await page(`(() => {
    window.__sphereTransitions = document.querySelector('${node("lavoro")}').getAnimations({ subtree: true })
      .filter((animation) => animation instanceof CSSTransition);
    for (const animation of window.__sphereTransitions) {
      animation.pause();
      animation.currentTime = 175;
    }
    return window.__sphereTransitions.length;
  })()`);
  assert.ok(transitions > 0);
  await delay(45);
  const midpoint = await bounds(orb("lavoro"));
  assert.ok(midpoint.width > 40 && midpoint.width < 150);
  await capture("meta-espansione-1440x900", 1440, 900);
  await page("window.__sphereTransitions.forEach((animation) => animation.play())");
  await stable("lavoro");
  const full = await checkLayout("lavoro", 1440, 900);
  assert.ok(full.width >= 150 && full.width <= 180);
  assert.equal(await page("document.querySelector('[data-sector=lavoro] .satellite__stats').textContent"), "Nessun dato");
  await move({ x: full.right - 10, y: full.y + full.height / 2 });
  await delay(120);
  assert.equal(await page(expanded("lavoro")), true);
  await capture("espansa-1440x900", 1440, 900);

  await move({ x: 700, y: 60 });
  await waitFor("!" + expanded("lavoro"), "L'uscita del cursore non richiude");
  await delay(560);
  assert.ok(Math.abs((await bounds(orb("lavoro"))).width - initial.width) < 1);
  await capture("richiusa-1440x900", 1440, 900);

  await press("Tab", 9);
  await focus(`${node("lavoro")} .satellite__link`);
  await waitFor(expanded("lavoro"), "Il focus non espande");
  await press("Escape", 27);
  await waitFor("!" + expanded("lavoro"), "Escape non richiude");
  await press("Enter", 13);
  await waitFor("location.hash === '#/settori/lavoro'", "Enter non apre il settore");

  for (const width of [390, 320]) {
    await viewport(width, 844, true);
    await waitFor("document.querySelector('.reactor-sphere__principle')?.dataset.phase === 'reading'", "Reattore mobile non pronto");
    await tap(center(await bounds(orb("lavoro-mentale"))));
    await stable("lavoro-mentale");
    await checkLayout("lavoro-mentale", width, 844);
    await capture(width === 390 ? "mobile-390x844" : "bordo-320x844", width, 844);
    assert.equal(await page("location.hash.includes('/settori/')"), false);
    await tap({ x: width / 2, y: 75 });
    await waitFor("!" + expanded("lavoro-mentale"), "Il tap esterno non richiude");
  }

  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await tap(center(await bounds(orb("lavoro-mentale"))));
  await waitFor(expanded("lavoro-mentale"), "Espansione ridotta non disponibile");
  await stable("lavoro-mentale");
  assert.equal(await page("getComputedStyle(document.querySelector('[data-sector=lavoro-mentale] .satellite__core')).transitionDuration"), "0s");
  await tap(center(await bounds(`${node("lavoro-mentale")} .satellite__action`)));
  await waitFor("location.hash === '#/settori/lavoro-mentale'", "Il secondo tocco non apre il settore");
  globalThis.console.log("Verificati riposo, crescita, bordo attivo, contrazione, tastiera, geometria e touch a 390 e 320 px.");
});
