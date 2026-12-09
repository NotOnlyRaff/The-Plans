import assert from "node:assert/strict";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { testUrl, withChrome } from "./chrome-harness.mjs";

const apiBase = (process.env.THE_PLAN_API_URL || testUrl.replace(/\/$/u, "") + "/api") + "/world/mind";

async function apiJson(path, method = "GET", body) {
  const res = await globalThis.fetch(apiBase + path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  assert.ok(res.ok, `${method} ${path} failed (${res.status}): ${JSON.stringify(data)}`);
  return data;
}

async function seedSyntheticMindData() {
  const existing = await apiJson("/entries?q=Chiarezza%20serale%20sintetica");
  if (existing.items && existing.items.length > 0) return;

  const j1 = await apiJson("/entries", "POST", {
    room: "journal",
    kind: "page",
    title: "Chiarezza serale sintetica",
    body: "Contenuto sintetico di collaudo: una pausa lenta aiuta a distinguere ciò che è urgente da ciò che conta davvero.",
    tags: ["chiarezza", "silenzio"],
    favorite: true,
    inUniverse: true,
    shareWithJarvis: true,
  });

  await apiJson("/entries", "POST", {
    room: "journal",
    kind: "reflection",
    title: "Pagina privata riservata",
    body: "Contenuto strettamente privato sintetico per verificare modalità discreta e isolamento.",
    tags: ["privato"],
    shareWithJarvis: false,
  });

  const s1 = await apiJson("/entries", "POST", {
    room: "thought",
    kind: "star",
    title: "Sottrazione intenzionale",
    body: "Togliere rumore non significa rinunciare: significa lasciare spazio all'attenzione.",
    tags: ["attenzione", "chiarezza"],
    inUniverse: true,
    universeX: 300,
    universeY: 200,
  });

  const s2 = await apiJson("/entries", "POST", {
    room: "thought",
    kind: "star",
    title: "Ritmo sostenibile",
    body: "Osservare i propri cicli di energia senza forzare prestazioni continue.",
    tags: ["ritmo", "equilibrio"],
    inUniverse: true,
    universeX: 540,
    universeY: 220,
  });

  const s3 = await apiJson("/entries", "POST", {
    room: "thought",
    kind: "star",
    title: "Domanda sul tempo lento",
    body: "Cosa resta importante quando sparisce l'urgenza artificiale?",
    tags: ["tempo"],
    inUniverse: true,
    universeX: 430,
    universeY: 360,
  });

  const constellation = await apiJson("/groups", "POST", {
    kind: "constellation",
    name: "Chiarezza interiore",
    description: "Pensieri sintetici collegati sull'attenzione.",
    color: "#9bb8ff",
  });
  await apiJson(`/groups/${constellation.id}/items`, "POST", { entryId: j1.id });
  await apiJson(`/groups/${constellation.id}/items`, "POST", { entryId: s1.id });
  await apiJson(`/groups/${constellation.id}/items`, "POST", { entryId: s2.id });

  const nebula = await apiJson("/groups", "POST", {
    kind: "nebula",
    name: "Tempo aperto",
    description: "Tema ancora in esplorazione.",
    color: "#b794f6",
  });
  await apiJson(`/groups/${nebula.id}/items`, "POST", { entryId: s3.id });

  const orbit = await apiJson("/groups", "POST", {
    kind: "orbit",
    name: "Equilibrio",
    description: "Tema ricorrente definito dall'utente.",
    color: "#93e4d8",
  });
  await apiJson(`/groups/${orbit.id}/items`, "POST", { entryId: s2.id });

  await apiJson("/links", "POST", {
    sourceEntryId: s1.id,
    targetKind: "entry",
    targetEntryId: s2.id,
    relation: "echoes",
  });
  await apiJson("/links", "POST", {
    sourceEntryId: s1.id,
    targetKind: "entry",
    targetEntryId: j1.id,
    relation: "grounds",
  });

  await apiJson("/entries", "POST", {
    room: "mirror",
    kind: "aspiration",
    title: "Proteggere spazi di ascolto",
    body: "Riflessione sintetica nel Mirror su ciò che conta mantenere stabile.",
    tags: ["identità"],
  });

  await apiJson("/entries", "POST", {
    room: "philosophy",
    kind: "quote",
    title: "Attenzione come forma di cura",
    body: "Citazione sintetica di esempio sulla presenza e sulla misura.",
    sourceKind: "book",
    sourceAttribution: "Quaderno Sintetico di Prova",
    tags: ["filosofia"],
  });

  await apiJson("/entries", "POST", {
    room: "memory",
    kind: "memory",
    title: "Passeggiata notturna d'estate",
    body: "Ricordo sintetico con periodo approssimativo.",
    datePrecision: "approximate",
    dateLabel: "Agosto 2022",
    tags: ["estate"],
  });

  await apiJson("/entries", "POST", {
    room: "memory",
    kind: "dream",
    title: "Biblioteca sospesa sul mare",
    body: "Frammento di sogno sintetico archiviato senza interpretazione.",
    datePrecision: "unknown",
    tags: ["sogno"],
  });

  await apiJson("/entries", "POST", {
    room: "connection",
    kind: "boundary",
    personLabel: "M. (pseudonimo)",
    title: "Spazio di dialogo sincero",
    body: "Riflessione relazionale sintetica sui confini chiari e sull'ascolto.",
    tags: ["confini"],
  });

  await apiJson("/checkins", "POST", {
    recordedAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    emotions: ["Calma", "Curiosità"],
    energy: 4,
    stress: 2,
    sleepQuality: 4,
    focus: 4,
    rest: 4,
    mentalLoad: 2,
    motivation: 4,
    contextNote: "Giornata sintetica distesa.",
  });

  await apiJson("/checkins", "POST", {
    recordedAt: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    emotions: ["Calma", "Stanchezza"],
    energy: 3,
    stress: 3,
    sleepQuality: 4,
    focus: 3,
    rest: 3,
    mentalLoad: 3,
    motivation: 3,
    contextNote: "Sera di collaudo tranquilla.",
    entryId: j1.id,
  });
}

await seedSyntheticMindData();

await withChrome("sprint-07-mind-qa", async ({ page, waitFor, capture, viewport }) => {
  const gotoRoom = async (subpath, expectedHeading) => {
    await page(`window.location.hash = "#/mondo/mind${subpath ? "/" + subpath : ""}"`);
    await waitFor(
      `document.body.innerText.includes(${JSON.stringify(expectedHeading)})`,
      `Stanza non caricata: ${expectedHeading}`,
    );
    await delay(260);
    const overflow = await page("document.documentElement.scrollWidth - window.innerWidth");
    assert.ok(overflow <= 2, `Overflow orizzontale (${overflow}px) in ${subpath || "palace"}`);
  };

  // Desktop 1280x800
  await viewport(1280, 800, false, testUrl);
  await gotoRoom("", "The Mind Palace");
  await waitFor(`document.body.innerText.includes("Tracce recenti") && !document.body.innerText.includes("Nessuna pagina ancora registrata")`, "Overview non caricata");
  await capture("01-mind-palace-desktop", 1280, 800);

  // Verify Discreet Mode hides private entry titles immediately
  const beforeDiscreet = await page("document.body.innerText");
  assert.ok(beforeDiscreet.includes("Chiarezza serale sintetica") || beforeDiscreet.includes("Pagina privata riservata") || beforeDiscreet.includes("Spazio di dialogo sincero"));
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Modalità discreta")).click()`);
  await delay(200);
  const afterDiscreet = await page("document.body.innerText");
  assert.ok(!afterDiscreet.includes("Pagina privata riservata") && !afterDiscreet.includes("Spazio di dialogo sincero"), "La modalità discreta deve oscurare i titoli riservati");
  await capture("02-mind-palace-discreet", 1280, 800);
  // Turn discreet mode back off for remaining room captures
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Modalità discreta")).click()`);
  await delay(150);

  // All 8 rooms on desktop
  await gotoRoom("observatory", "The Observatory");
  await capture("03-observatory", 1280, 800);

  await gotoRoom("journal", "The Journal");
  await capture("04-journal", 1280, 800);

  // Enter distraction-free immersive writing mode
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Scrittura immersiva")).click()`);
  await waitFor(`!!document.querySelector(".mind-immersive")`, "Modalità immersiva non aperta");
  await delay(180);
  await capture("05-journal-immersive", 1280, 800);
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Esci da scrittura immersiva")).click()`);
  await delay(150);

  await gotoRoom("universe", "Thought Universe");
  await capture("06-thought-universe", 1280, 800);
  // Verify accessible list-view toggle works cleanly
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === "Vista elenco").click()`);
  await delay(180);
  const listText = await page("document.body.innerText");
  assert.ok(listText.includes("Sottrazione intenzionale"), "La vista elenco del Thought Universe deve mostrare le stelle");

  await gotoRoom("mirror", "The Mirror");
  await capture("07-mirror", 1280, 800);

  await gotoRoom("philosophy", "The Philosophy Room");
  await capture("08-philosophy", 1280, 800);

  await gotoRoom("memory", "The Memory Palace");
  await capture("09-memory-palace", 1280, 800);

  await gotoRoom("quiet", "The Quiet Room");
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("Respirazione guidata")).click()`);
  await delay(180);
  await capture("10-quiet-room", 1280, 800);

  await gotoRoom("connection", "The Connection Room");
  await capture("11-connection-room", 1280, 800);

  // Open Inner Vault drawer and verify honest encryption disclosure
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === "Inner Vault").click()`);
  await waitFor(`document.body.innerText.includes("Trasparenza sui livelli di protezione")`, "Inner Vault non aperto");
  await delay(200);
  await capture("12-inner-vault", 1280, 800);
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === "Chiudi").click()`);
  await delay(150);

  // Open JARVIS Reflective Companion and run a local Listen reflection
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.includes("JARVIS Reflective")).click()`);
  await waitFor(`document.body.innerText.includes("Reflective Companion")`, "Reflective Companion non aperto");
  await delay(200);
  await capture("13-jarvis-companion", 1280, 800);
  await page(`Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === "Chiudi").click()`);

  // Mobile 390x844 responsive check
  await viewport(390, 844, true, testUrl);
  await gotoRoom("", "The Mind Palace");
  await capture("14-mobile-palace", 390, 844);

  await gotoRoom("journal", "The Journal");
  await capture("15-mobile-journal", 390, 844);

  process.stdout.write("THE MIND browser Visual QA passed: 15 screenshots captured, 0 layout overflows.\n");
});
