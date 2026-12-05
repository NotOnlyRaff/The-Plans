/* global console, Buffer, URL */
// Sprint 03.5 · Demo Universe — genera i materiali binari dimostrativi (PDF, PNG, MIDI, CSV).
// Nessuna dipendenza esterna: piccoli scrittori PDF/PNG/MIDI scritti qui, output deterministico.
// Uso (dalla radice del repository): node apps/api/scripts/demo/build-materials.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const out = (name) => fileURLToPath(new URL(`./materials/${name}`, import.meta.url));

// ---------------------------------------------------------------- PDF
const winAnsi = { "—": 0x97, "–": 0x96, "’": 0x92, "‘": 0x91, "“": 0x93, "”": 0x94, "•": 0x95, "€": 0x80, "…": 0x85 };
function pdfText(text) {
  let result = "";
  for (const char of text) {
    const code = winAnsi[char] ?? char.charCodeAt(0);
    if (code > 255) throw new Error(`Carattere non rappresentabile nel PDF: ${char}`);
    const c = String.fromCharCode(code);
    result += c === "(" || c === ")" || c === "\\" ? "\\" + c : c;
  }
  return result;
}

/** Very small PDF writer: A4 pages, Helvetica/Helvetica-Bold/Courier, text lines and rules. */
function buildPdf(title, pages) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const catalog = add(null);
  const pagesId = add(null);
  const fonts = {
    F1: add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),
    F2: add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"),
    F3: add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>"),
  };
  const info = add(`<< /Title (${pdfText(title)}) /Author (THE PLAN demo) /Producer (THE PLAN demo materials) /CreationDate (D:20261205090000+01'00') >>`);
  const kids = [];
  pages.forEach((ops, index) => {
    const stream = ops.join("\n") + `\nBT /F1 8 Tf 0.45 g 56 30 Td (${pdfText(`${title} · materiale dimostrativo · pagina ${index + 1} di ${pages.length}`)}) Tj ET`;
    const content = add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Contents ${content} 0 R /Resources << /Font << /F1 ${fonts.F1} 0 R /F2 ${fonts.F2} 0 R /F3 ${fonts.F3} 0 R >> >> >>`));
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let body = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/** Layout helper: wraps paragraphs, adds headings, code and rules, and breaks pages. */
function layout() {
  const pages = [[]];
  let y = 790;
  const page = () => pages.at(-1);
  const need = (h) => { if (y - h < 60) { pages.push([]); y = 790; } };
  const line = (text, font = "F1", size = 10.5, x = 56, color = "0.1 g") => {
    need(size + 4);
    page().push(`BT /${font} ${size} Tf ${color} ${x} ${y} Td (${pdfText(text)}) Tj ET`);
    y -= size + 4.5;
  };
  const wrap = (text, width, size) => {
    const max = Math.floor(width / (size * 0.5));
    const words = text.split(" ");
    const lines = [];
    let current = "";
    for (const word of words) {
      if ((current + " " + word).trim().length > max) { lines.push(current); current = word; }
      else current = (current + " " + word).trim();
    }
    if (current) lines.push(current);
    return lines;
  };
  return {
    pages,
    title(text, subtitle) {
      line(text, "F2", 19, 56, "0.08 0.16 0.36 rg");
      if (subtitle) line(subtitle, "F1", 10, 56, "0.4 g");
      y -= 4;
      page().push(`0.75 0.6 0.2 RG 1.2 w 56 ${y} m 539 ${y} l S`);
      y -= 16;
    },
    h(text) { y -= 6; need(40); line(text, "F2", 13, 56, "0.08 0.16 0.36 rg"); y -= 2; },
    p(text) { for (const l of wrap(text, 483, 10.5)) line(l); y -= 4; },
    bullet(text) { wrap(text, 460, 10.5).forEach((l, i) => line((i ? "   " : "•  ") + l, "F1", 10.5, 64)); },
    code(lines) { y -= 2; for (const l of lines) line(l, "F3", 9.5, 70, "0.15 0.2 0.25 rg"); y -= 6; },
    rule() { y -= 4; page().push(`0.8 g 0.6 w 56 ${y} m 539 ${y} l S`); y -= 10; },
    space(h = 8) { y -= h; },
  };
}

function dispensa() {
  const d = layout();
  d.title("Dispensa · Heap e grafi", "Algoritmi e Strutture Dati · preparazione all'appello di gennaio 2027 · dispensa originale di esempio (demo)");
  d.p("Questa dispensa riassume due argomenti del programma: le code di priorità realizzate con heap binari e le visite dei grafi con il cammino minimo di Dijkstra. È pensata per il ripasso: definizioni, costi e un esercizio per sezione.");
  d.h("1. Heap binario");
  d.p("Un heap binario (min-heap) è un albero binario quasi completo in cui ogni nodo ha chiave minore o uguale a quella dei figli. Si memorizza in un array: il nodo in posizione i ha i figli in 2i+1 e 2i+2 e il padre in floor((i-1)/2).");
  d.bullet("insert: si aggiunge in fondo e si fa risalire (sift-up). Costo O(log n).");
  d.bullet("extract-min: si prende la radice, si sposta l'ultimo elemento in cima e lo si fa scendere (sift-down). Costo O(log n).");
  d.bullet("build-heap: sift-down da floor(n/2)-1 fino a 0. Costo O(n), non O(n log n): la maggior parte dei nodi sta vicino alle foglie.");
  d.bullet("heapsort: build-heap e poi n estrazioni. Costo O(n log n), ordinamento in loco, non stabile.");
  d.code([
    "siftDown(A, i, n):",
    "  loop:",
    "    m = i; l = 2i+1; r = 2i+2",
    "    if l < n and A[l] < A[m]: m = l",
    "    if r < n and A[r] < A[m]: m = r",
    "    if m == i: return",
    "    swap(A[i], A[m]); i = m",
  ]);
  d.p("Esercizio 1. Applica build-heap all'array [9, 4, 7, 1, 8, 2, 6] mostrando l'array dopo ogni chiamata a siftDown. Quanti scambi servono in tutto?");
  d.h("2. Rappresentare un grafo");
  d.p("Con n vertici e m archi: la matrice di adiacenza occupa O(n²) e risponde in O(1) a «esiste l'arco (u, v)?»; le liste di adiacenza occupano O(n + m) e sono la scelta naturale per grafi sparsi e per le visite.");
  d.h("3. Visite BFS e DFS");
  d.bullet("BFS usa una coda, visita per livelli e trova i cammini con il minor numero di archi. Costo O(n + m).");
  d.bullet("DFS usa la ricorsione (o una pila), classifica gli archi e serve per l'ordinamento topologico e le componenti fortemente connesse. Costo O(n + m).");
  d.p("Esercizio 2. Su un grafo orientato aciclico che rappresenta le dipendenze fra missioni, quale visita usi per proporre un ordine di esecuzione? Giustifica con i tempi di fine visita.");
  d.h("4. Cammini minimi: Dijkstra");
  d.p("Con pesi non negativi, Dijkstra estrae ogni volta il vertice non definitivo con distanza minima. Con un min-heap come coda di priorità il costo è O((n + m) log n).");
  d.code([
    "dijkstra(G, s):",
    "  dist[v] = inf per ogni v; dist[s] = 0",
    "  Q = min-heap con (0, s)",
    "  while Q non vuota:",
    "    (d, u) = extractMin(Q)",
    "    if d > dist[u]: continue",
    "    for (u, v, w) in G.adj[u]:",
    "      if dist[u] + w < dist[v]:",
    "        dist[v] = dist[u] + w; insert(Q, (dist[v], v))",
  ]);
  d.p("Perché i pesi negativi rompono l'algoritmo: un vertice reso definitivo potrebbe essere migliorato più tardi passando da un arco negativo. In quel caso si usa Bellman-Ford, O(n·m).");
  d.p("Esercizio 3. Esegui Dijkstra da A sul grafo A–B (4), A–C (1), C–B (2), B–D (5), C–D (8). Scrivi l'ordine di estrazione e le distanze finali.");
  d.rule();
  d.h("Tabella dei costi da ricordare");
  d.code([
    "Struttura / algoritmo      Tempo              Spazio",
    "heap: insert / extractMin  O(log n)           O(n)",
    "build-heap                 O(n)               O(1) extra",
    "heapsort                   O(n log n)         O(1) extra",
    "BFS / DFS (liste)          O(n + m)           O(n)",
    "Dijkstra con heap          O((n + m) log n)   O(n)",
    "Bellman-Ford               O(n · m)           O(n)",
  ]);
  d.p("Soluzioni sintetiche. Es. 1: heap finale [1, 4, 2, 9, 8, 7, 6]. Es. 3: ordine A, C, B, D; distanze A=0, C=1, B=3, D=8.");
  return buildPdf("Dispensa ASD · Heap e grafi", d.pages);
}

// Fictitious sport diary: same rows in the CSV and in the printable PDF.
const sessions = [
  ["2026-11-16", "Lun", "Mobilità generale e cyclette leggera", 60, 55, 4, "Sessione dimostrativa"],
  ["2026-11-19", "Gio", "Cyclette e tecnica di palleggio al muro", 60, 60, 5, "Palleggi controllati, nessun salto"],
  ["2026-11-23", "Lun", "Camminata veloce e mobilità", 60, 50, 4, "Finita prima per impegni"],
  ["2026-11-26", "Gio", "— saltata —", 60, 0, null, "Esame e consegna in ufficio"],
  ["2026-12-01", "Mar", "Cyclette e bagher contro il muro", 60, 65, 5, "Spostata da lunedì 30"],
  ["2026-12-03", "Gio", "Mobilità, cyclette, palleggio in coppia", 60, 60, 6, "Buone sensazioni (dati fittizi)"],
];

function csv() {
  const header = ["data", "giorno", "attivita", "minuti_previsti", "minuti_effettivi", "fatica_percepita_1_10", "note"];
  const quote = (v) => v === null ? "" : /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = sessions.map((r) => r.map(quote).join(";"));
  const total = sessions.reduce((sum, r) => sum + r[4], 0);
  return "﻿" + [
    "# Registro attività sportive — DATI FITTIZI per l'universo demo di THE PLAN (nessuna indicazione medica)",
    header.join(";"), ...rows, `TOTALE;;;${sessions.reduce((s, r) => s + r[3], 0)};${total};;`,
  ].join("\r\n") + "\r\n";
}

function registroPdf() {
  const d = layout();
  d.title("Registro attività sportive", "Diario dimostrativo · dati fittizi · non contiene indicazioni mediche né programmi riabilitativi");
  d.p("Stampa del foglio di calcolo registro-attivita-sportive.csv. Le sessioni seguono la serie ricorrente «Allenamento leggero» (lunedì e giovedì alle 18:00); il programma reale va deciso solo con il fisioterapista.");
  d.code([
    "Data        G.   Attività                                  Prev. Eff. Fatica",
    "----------  ---  ----------------------------------------  ----- ---- ------",
    ...sessions.map((r) => `${r[0]}  ${r[1]}  ${String(r[2]).padEnd(40).slice(0, 40)}  ${String(r[3]).padStart(5)} ${String(r[4]).padStart(4)} ${String(r[5] ?? "-").padStart(6)}`),
    "----------  ---  ----------------------------------------  ----- ---- ------",
    `Totale minuti                                               ${String(sessions.reduce((s, r) => s + r[3], 0)).padStart(5)} ${String(sessions.reduce((s, r) => s + r[4], 0)).padStart(4)}`,
  ]);
  d.h("Note della settimana");
  d.bullet("Una sessione saltata (26 novembre) e una spostata (dal 30 novembre al 1 dicembre): restano visibili nelle occorrenze della serie.");
  d.bullet("Prossimo appuntamento di fisioterapia (fittizio): mercoledì 9 dicembre alle 17:00.");
  return buildPdf("Registro attività sportive (demo)", d.pages);
}

// ---------------------------------------------------------------- MIDI
const PPQ = 480;
function vlq(value) {
  const bytes = [value & 0x7f];
  while ((value >>= 7)) bytes.unshift((value & 0x7f) | 0x80);
  return bytes;
}
function track(events) {
  events.sort((a, b) => a.t - b.t || a.order - b.order);
  const data = [];
  let last = 0;
  for (const e of events) { data.push(...vlq(e.t - last), ...e.bytes); last = e.t; }
  data.push(0, 0xff, 0x2f, 0);
  const header = Buffer.from("MTrk");
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  return Buffer.concat([header, length, Buffer.from(data)]);
}
const metaText = (t, type, text) => { const b = [...Buffer.from(text, "latin1")]; return { t, order: 0, bytes: [0xff, type, ...vlq(b.length), ...b] }; };
const note = (events, channel, t, pitch, length, velocity) => {
  events.push({ t, order: 2, bytes: [0x90 | channel, pitch, velocity] });
  events.push({ t: t + length, order: 1, bytes: [0x80 | channel, pitch, 0] });
};

// «Cortile»: Am9 – Dm9 – Fmaj7 – E7(b9), one chord per bar, 8 bars at 90 BPM, swung 16ths.
const chords = [
  { name: "Am9", notes: [57, 60, 64, 67, 71], bass: 45 },
  { name: "Dm9", notes: [53, 57, 60, 62, 64], bass: 50 },
  { name: "Fmaj7", notes: [53, 57, 60, 64], bass: 41 },
  { name: "E7b9", notes: [52, 56, 59, 62, 65], bass: 40 },
];
const bar = PPQ * 4;
const swing = (step) => step * (PPQ / 4) + (step % 2 ? Math.round((PPQ / 4) * 0.12) : 0);
const pianoNotes = [];
const bassNotes = [];
const drumNotes = [];

function midi() {
  const tempo = [metaText(0, 0x03, "Cortile - boom bap 90 BPM (demo)"), { t: 0, order: 0, bytes: [0xff, 0x51, 0x03, ...[666667 >> 16, (666667 >> 8) & 255, 666667 & 255]] },
    { t: 0, order: 0, bytes: [0xff, 0x58, 0x04, 4, 2, 24, 8] }, metaText(0, 0x01, "Progressione originale per THE PLAN demo")];
  const keys = [metaText(0, 0x03, "Keys (MPK Mini Plus)"), { t: 0, order: 0, bytes: [0xc0, 4] }];
  const bass = [metaText(0, 0x03, "Bass"), { t: 0, order: 0, bytes: [0xc1, 33] }];
  const drums = [metaText(0, 0x03, "Drums")];
  for (let b = 0; b < 8; b++) {
    const chord = chords[b % 4];
    const start = b * bar;
    keys.push(metaText(start, 0x06, chord.name));
    // Chord stab on 1 and a ghost re-hit on the "and" of 2.
    for (const n of chord.notes) {
      note(keys, 0, start, n, PPQ * 2 - 40, 78); pianoNotes.push([start, PPQ * 2 - 40, n]);
      note(keys, 0, start + swing(6), n, PPQ, 54); pianoNotes.push([start + swing(6), PPQ, n]);
    }
    for (const [step, len] of [[0, 5], [7, 2], [10, 4]]) {
      note(bass, 1, start + swing(step), chord.bass, len * (PPQ / 4) - 20, 92); bassNotes.push([start + swing(step), len * (PPQ / 4) - 20, chord.bass]);
    }
    // Kick 36, snare 38, closed hat 42, open hat 46.
    for (const step of [0, 7, 10]) { note(drums, 9, start + swing(step), 36, 100, 110); drumNotes.push([start + swing(step), 100, 36]); }
    for (const step of [4, 12]) { note(drums, 9, start + swing(step), 38, 100, 112); drumNotes.push([start + swing(step), 100, 38]); }
    for (let step = 0; step < 16; step += 2) {
      const open = step === 14 && b % 2 === 1;
      note(drums, 9, start + swing(step), open ? 46 : 42, 80, step % 4 === 0 ? 84 : 62); drumNotes.push([start + swing(step), 80, open ? 46 : 42]);
    }
  }
  const header = Buffer.alloc(14);
  header.write("MThd", 0); header.writeUInt32BE(6, 4); header.writeUInt16BE(1, 8); header.writeUInt16BE(4, 10); header.writeUInt16BE(PPQ, 12);
  return Buffer.concat([header, track(tempo), track(keys), track(bass), track(drums)]);
}

// ---------------------------------------------------------------- PNG piano roll of the MIDI file
function png(width, height, pixels) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    pixels.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function pianoRoll() {
  const W = 1200, H = 520, left = 40, top = 24, right = 16;
  const px = Buffer.alloc(W * H * 3);
  const fill = (x0, y0, w, h, [r, g, b]) => {
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
      const i = (y * W + x) * 3; px[i] = r; px[i + 1] = g; px[i + 2] = b;
    }
  };
  fill(0, 0, W, H, [10, 14, 26]);
  const total = bar * 8;
  const xOf = (t) => left + Math.round((t / total) * (W - left - right));
  // Lanes: keys/bass area (pitch 38..74) on top, drums lane at the bottom.
  const lowPitch = 38, highPitch = 74, rollTop = top, rollHeight = 360, row = rollHeight / (highPitch - lowPitch + 1);
  const yOf = (pitch) => rollTop + Math.round((highPitch - pitch) * row);
  for (let p = lowPitch; p <= highPitch; p++) if ([1, 3, 6, 8, 10].includes(p % 12)) fill(left, yOf(p), W - left - right, Math.ceil(row), [15, 20, 36]);
  for (let s = 0; s <= 8 * 16; s++) {
    const x = xOf(s * (PPQ / 4));
    fill(x, rollTop, 1, H - rollTop - 16, s % 16 === 0 ? [90, 104, 140] : s % 4 === 0 ? [36, 44, 66] : [20, 26, 42]);
  }
  for (const [t, len, p] of pianoNotes) fill(xOf(t) + 1, yOf(p) + 1, Math.max(3, xOf(t + len) - xOf(t) - 1), Math.ceil(row) - 1, [245, 184, 61]);
  for (const [t, len, p] of bassNotes) fill(xOf(t) + 1, yOf(p) + 1, Math.max(3, xOf(t + len) - xOf(t) - 1), Math.ceil(row) - 1, [96, 205, 255]);
  const drumTop = rollTop + rollHeight + 24;
  const lanes = { 46: 0, 42: 1, 38: 2, 36: 3 };
  const laneColor = { 46: [170, 140, 255], 42: [140, 150, 190], 38: [255, 110, 120], 36: [120, 230, 160] };
  for (let l = 0; l < 4; l++) fill(left, drumTop + l * 22, W - left - right, 20, [16, 22, 38]);
  for (const [t, , p] of drumNotes) fill(xOf(t) + 1, drumTop + lanes[p] * 22 + 3, 8, 14, laneColor[p]);
  // Gold frame.
  fill(0, 0, W, 3, [245, 184, 61]); fill(0, H - 3, W, 3, [245, 184, 61]);
  return png(W, H, px);
}

writeFileSync(out("dispensa-asd-heap-grafi.pdf"), dispensa());
writeFileSync(out("registro-attivita-sportive.csv"), csv(), "utf8");
writeFileSync(out("registro-attivita-sportive.pdf"), registroPdf());
writeFileSync(out("cortile-90bpm.mid"), midi());
writeFileSync(out("cortile-piano-roll.png"), pianoRoll());
console.log("Materiali demo generati in apps/api/scripts/demo/materials/.");
