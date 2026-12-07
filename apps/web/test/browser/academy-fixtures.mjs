// Sprint 07 · THE ACADEMY synthetic book for the browser test and the screenshots. Every name, course, date and text is
// invented: no personal data, no real exam material. Runs only against a disposable database whose name starts with "audit".
import { Buffer } from "node:buffer";
import { deflateSync } from "node:zlib";

const doc = (...blocks) => ({ format: "academy-blocks/1", blocks: blocks.map((b, i) => ({ id: `b${i}`, ...b })) });
const para = (text) => ({ type: "paragraph", text });

function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const romeToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** A 1-page PDF written by hand (text only), valid enough for the browser's viewer. */
function syntheticPdf(title) {
  const text = `BT /F1 22 Tf 72 720 Td (${title}) Tj 0 -32 Td /F1 12 Tf (Materiale sintetico per il collaudo di THE ACADEMY.) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((o, i) => { offsets.push(body.length); body += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/** A small PNG drawn pixel by pixel: axes and the parabola y = x², ink on ivory. */
function parabolaPng(width = 320, height = 200) {
  const rows = [];
  const ox = width / 2; const oy = height - 24;
  for (let y = 0; y < height; y++) {
    const row = [0];
    for (let x = 0; x < width; x++) {
      const fx = (x - ox) / 48; const curve = oy - fx * fx * 40;
      const ink = Math.abs(y - curve) < 1.6 || Math.abs(x - ox) < 0.6 || Math.abs(y - oy) < 0.6;
      row.push(...(ink ? [64, 51, 46] : [241, 231, 210]));
    }
    rows.push(Buffer.from(row));
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

export async function seedAcademy(base) {
  async function api(method, path, body) {
    const response = await globalThis.fetch(base + path, { method, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${method} ${path} → ${response.status} ${JSON.stringify(json)}`);
    return json;
  }
  async function upload(bytes, name) {
    const response = await globalThis.fetch(base + "/files", { method: "POST", headers: { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(name) }, body: bytes });
    if (!response.ok) throw new Error(`upload ${name} → ${response.status}`);
    return response.json();
  }

  const overview = await api("GET", "/overview");
  if (overview.subjects.some((s) => s.title === "Analisi Matematica I")) return { reused: true, ...(await ids(api)) };
  const today = romeToday();

  const profile = await api("GET", "/profile");
  await api("PUT", "/profile", {
    expectedVersion: profile.version, displayName: "Studente di prova", subtitle: "Appunti, esercizi e ripassi", motto: "Una pagina al giorno, senza fretta.",
    university: "Università sintetica", degreeCourse: "Corso di laurea sintetico in Informatica", degreeClass: "L-00", academicYear: "2026/2027", courseYear: 1, plannedCredits: 180,
  });
  const period = await api("POST", "/periods", { label: "Primo semestre", kind: "semester", academicYear: "2026/2027", startsOn: addDays(today, -70), endsOn: addDays(today, 50) });

  const chapter = (body) => api("POST", "/subjects", { periodId: period.id, ...body });
  const am = await chapter({ title: "Analisi Matematica I", kind: "subject", credits: 9, teacher: "Docente di esempio", color: "#702633", symbol: "∫", bookmarkLabel: "AM1", material: "ribbon", objective: "Capire limiti, derivate e integrali fino a saperli usare negli esercizi d’esame." });
  const pr = await chapter({ title: "Programmazione I", kind: "course", credits: 12, teacher: "Docente di esempio", color: "#2f4a3a", symbol: "{}", bookmarkLabel: "PR1", material: "leather", objective: "Scrivere programmi C corretti e leggibili." });
  await chapter({ title: "Fisica Generale", kind: "subject", credits: 6, color: "#33465a", symbol: "Φ", bookmarkLabel: "FIS", material: "card" });
  await chapter({ title: "Algoritmi e Strutture Dati", kind: "subject", credits: 9, color: "#8a6a2e", symbol: "≺", bookmarkLabel: "ASD", material: "ribbon" });
  const eng = await chapter({ title: "Inglese B2", kind: "language", credits: 3, color: "#5d1e2c", symbol: "✎", bookmarkLabel: "ENG", material: "card" });
  const log = await chapter({ title: "Logica e Insiemi", kind: "topic", color: "#4b1723", symbol: "∀", bookmarkLabel: "LOG", material: "leather" });

  // Topics of Analisi, with a declared state on a few of them.
  const topic = (subjectId, title, parentId) => api("POST", "/topics", { subjectId, title, parentId });
  const reals = await topic(am.id, "Numeri reali");
  const limits = await topic(am.id, "Limiti");
  const sequences = await topic(am.id, "Successioni", limits.id);
  const notable = await topic(am.id, "Limiti notevoli", limits.id);
  const derivatives = await topic(am.id, "Derivate");
  const rolle = await topic(am.id, "Teorema di Rolle", derivatives.id);
  await topic(am.id, "Teorema di Lagrange", derivatives.id);
  await topic(am.id, "Integrali");
  for (const [t, state] of [[reals, "verified"], [limits, "understood"], [sequences, "applied"], [notable, "to_review"], [derivatives, "studying"], [rolle, "to_study"]]) {
    const cur = await api("GET", `/topics/${t.id}`);
    await api("PUT", `/topics/${t.id}`, { expectedVersion: cur.version, learningState: state });
  }
  await api("POST", "/curricula", { subjectId: am.id, title: "Programma ufficiale", academicYear: "2026/2027", sourceLabel: "Pagina del corso (sintetica)", items: "1. Numeri reali\n2. Limiti\n  2.1 Successioni\n  2.2 Limiti notevoli\n3. Derivate\n  3.1 Teoremi del calcolo differenziale\n4. Integrali\n5. Serie numeriche" });

  // Files and library.
  const pdf = await upload(syntheticPdf("Dispensa sintetica: limiti e continuita"), "dispensa-limiti.pdf");
  const png = await upload(parabolaPng(), "parabola.png");
  const handout = await api("POST", "/resources", { title: "Dispensa sui limiti", subjectId: am.id, kind: "handout", author: "Docente di esempio", provenance: "teacher", fileId: pdf.id, topics: [{ topicId: limits.id, pages: "1" }] });
  await api("POST", "/resources", { title: "Analisi uno, manuale di esempio", subjectId: am.id, kind: "book", author: "Autore inventato", year: 2020, provenance: "personal" });
  await api("POST", "/resources", { title: "Prova scritta d’esempio", subjectId: am.id, kind: "past_exam", provenance: "teacher" });

  // A knowledge page with formulas, callouts, a table, a figure and an attachment.
  const limitsPage = await api("POST", "/pages", {
    subjectId: am.id, title: "Limiti notevoli", kind: "notes", topicIds: [limits.id, notable.id],
    document: doc(
      para("Un **limite notevole** è un limite che si usa così spesso da valere la pena ricordarlo a memoria. Il più famoso riguarda il seno: per $x \\to 0$ il rapporto $\\frac{\\sin x}{x}$ tende a $1$. Vedi anche [[topic:" + sequences.id + "|Successioni]]."),
      { type: "callout", variant: "definition", title: "Limite finito", text: "Si dice che $f(x) \\to \\ell$ per $x \\to x_0$ se per ogni $\\varepsilon > 0$ esiste $\\delta > 0$ tale che $0 < |x - x_0| < \\delta$ implica $|f(x) - \\ell| < \\varepsilon$." },
      { type: "math", tex: "\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1 \\qquad \\lim_{x \\to 0} \\frac{1 - \\cos x}{x^2} = \\frac{1}{2} \\qquad \\lim_{x \\to \\infty} \\left(1 + \\frac{1}{x}\\right)^x = e" },
      { type: "heading", level: 2, text: "Come si usano" },
      { type: "list", ordered: true, items: ["Riconoscere la forma indeterminata.", "Ricondursi a un limite notevole con un cambio di variabile.", "Controllare che l’argomento tenda davvero a ==0==."] },
      { type: "callout", variant: "theorem", title: "Teorema del confronto", text: "Se $g(x) \\le f(x) \\le h(x)$ vicino a $x_0$ e $g$, $h$ tendono allo stesso limite $\\ell$, anche $f$ tende a $\\ell$." },
      { type: "table", header: true, rows: [["Limite", "Valore", "Forma"], ["sin x / x", "1", "0/0"], ["(1 − cos x) / x²", "1/2", "0/0"], ["(eˣ − 1) / x", "1", "0/0"]] },
      { type: "image", fileId: png.id, caption: "La parabola y = x² vicino all’origine (grafico sintetico).", alt: "Parabola con vertice nell’origine" },
      { type: "callout", variant: "warning", title: "", text: "Il limite notevole del seno vale solo con l’angolo in radianti." },
      { type: "attachment", resourceId: handout.id, label: "Dispensa sui limiti", pages: "1" },
      { type: "checklist", items: [{ text: "Rifare gli esercizi 3–7", done: true }, { text: "Chiedere al ricevimento il caso con il logaritmo", done: false }] },
    ),
  });
  await api("POST", "/pages", { subjectId: am.id, title: "Teorema di Rolle", kind: "lesson", topicIds: [rolle.id], document: doc({ type: "callout", variant: "theorem", title: "Rolle", text: "Se $f$ è continua in $[a,b]$, derivabile in $(a,b)$ e $f(a) = f(b)$, esiste $c \\in (a,b)$ con $f'(c) = 0$." }, { type: "callout", variant: "proof", title: "", text: "Per il teorema di Weierstrass $f$ ha massimo e minimo; se entrambi sono agli estremi $f$ è costante, altrimenti uno è interno e lì la derivata si annulla (Fermat)." }) });
  const codePage = await api("POST", "/pages", {
    subjectId: pr.id, title: "Puntatori e array", kind: "notes",
    document: doc(para("In C il nome di un array, in quasi tutte le espressioni, *decade* a un puntatore al primo elemento."), { type: "code", language: "c", code: "#include <stdio.h>\n\nint somma(const int *v, size_t n) {\n    int s = 0;\n    for (size_t i = 0; i < n; i++) s += v[i];\n    return s;\n}\n\nint main(void) {\n    int a[] = {1, 2, 3};\n    printf(\"%d\\n\", somma(a, 3));\n    return 0;\n}" }, { type: "callout", variant: "remark", title: "", text: "`sizeof a` vale 12 qui, ma `sizeof v` dentro la funzione vale la dimensione di un puntatore." }),
  });

  // Practice: exercises, attempts, an error, flashcards, questions, a simulation.
  const ex = await api("POST", "/exercises", { subjectId: am.id, topicId: notable.id, title: "Limite con il seno", kind: "math", difficulty: 2, sourceKind: "book", sourceLabel: "Manuale di esempio, es. 4.2", prompt: doc(para("Calcola $\\displaystyle\\lim_{x \\to 0} \\frac{\\sin 3x}{x}$.")), hints: doc(para("Moltiplica e dividi per 3.")), solution: doc(para("Vale $3$: $\\frac{\\sin 3x}{x} = 3 \\cdot \\frac{\\sin 3x}{3x} \\to 3$.")), answerKey: { type: "numeric", value: "3", tolerance: 0.001 } });
  const wrong = await api("POST", `/exercises/${ex.id}/attempts`, { answer: "1" });
  await api("POST", "/errors", { exerciseId: ex.id, attemptId: wrong.id, description: "Ho applicato il limite notevole senza aggiustare l’argomento.", cause: "method", concept: "Limiti notevoli" });
  await api("POST", "/exercises", { subjectId: am.id, topicId: rolle.id, title: "Ipotesi del teorema di Rolle", kind: "theory", difficulty: 3, sourceKind: "personal", prompt: doc(para("Spiega perché la continuità in $[a,b]$ è necessaria, con un controesempio.")) });
  await api("POST", "/exercises", { subjectId: pr.id, title: "Inversione di un array", kind: "programming", difficulty: 2, sourceKind: "teacher", prompt: doc(para("Scrivi una funzione che inverte un array di interi sul posto.")), solution: doc({ type: "code", language: "c", code: "void inverti(int *v, size_t n) {\n    for (size_t i = 0; i < n / 2; i++) {\n        int t = v[i]; v[i] = v[n - 1 - i]; v[n - 1 - i] = t;\n    }\n}" }) });
  for (const [front, back, topicId] of [["Quanto vale lim sin(x)/x per x → 0?", "1", notable.id], ["Enuncia il teorema di Rolle.", "Continua su [a,b], derivabile su (a,b), f(a)=f(b) ⇒ ∃c con f′(c)=0.", rolle.id], ["Che cos’è un estremo superiore?", "Il minimo dei maggioranti.", reals.id]]) await api("POST", "/flashcards", { topicId, front, back });
  await api("POST", "/flashcards", { subjectId: eng.id, front: "to take something for granted", back: "dare qualcosa per scontato" });
  const exam = await api("POST", "/exams", { subjectId: am.id, title: "Analisi Matematica I", mode: "written_oral", credits: 9 });
  const mc = await api("POST", "/questions", { subjectId: am.id, topicId: notable.id, examId: exam.id, format: "multiple_choice", prompt: "Quanto vale $\\lim_{x\\to 0} \\frac{e^x - 1}{x}$?", choices: { options: ["0", "1", "e"], correct: 1 }, provenance: "teacher", provenanceNote: "Esercitazione sintetica" });
  const oral = await api("POST", "/questions", { subjectId: am.id, format: "oral", prompt: "Enuncia e dimostra il teorema di Rolle.", answer: "Vedi la pagina «Teorema di Rolle».", provenance: "user" });
  await api("POST", "/assessments", { subjectId: am.id, examId: exam.id, title: "Simulazione: limiti e derivate", durationMinutes: 45, items: [{ kind: "question", id: mc.id }, { kind: "question", id: oral.id }, { kind: "exercise", id: ex.id }] });

  // Exams and career: one passed (reported), sittings with explicit certainty.
  await api("POST", `/exams/${exam.id}/sittings`, { onDate: addDays(today, 38), certainty: "provisional", location: "Aula sintetica 1" });
  await api("POST", `/exams/${exam.id}/sittings`, { onDate: addDays(today, 66), certainty: "estimated" });
  const prExam = await api("POST", "/exams", { subjectId: pr.id, title: "Programmazione I", mode: "project", credits: 12 });
  await api("POST", `/exams/${prExam.id}/sittings`, { onDate: addDays(today, 24), certainty: "confirmed", location: "Laboratorio sintetico" });
  const engExam = await api("POST", "/exams", { subjectId: eng.id, title: "Idoneità di Inglese B2", grading: "pass_fail", credits: 3 });
  await api("POST", `/exams/${engExam.id}/attempts`, { attemptedOn: addDays(today, -20), outcome: "passed", source: "reported" });
  const logExam = await api("POST", "/exams", { subjectId: log.id, title: "Logica e Insiemi", mode: "written", credits: 6 });
  await api("POST", `/exams/${logExam.id}/attempts`, { attemptedOn: addDays(today, -35), outcome: "passed", grade: 27, source: "reported" });

  // Timetable: two weekly series, plus planned and completed study sessions.
  const monday = (() => { const d = new Date(`${today}T12:00:00Z`); const wd = d.getUTCDay() || 7; return addDays(today, 1 - wd); })();
  await api("POST", "/lesson-series", { subjectId: am.id, weekday: 1, startsTime: "09:00", endsTime: "11:00", validFrom: addDays(monday, -21), validTo: addDays(monday, 48), room: "Aula sintetica 1", teacher: "Docente di esempio" });
  await api("POST", "/lesson-series", { subjectId: pr.id, weekday: 3, startsTime: "14:00", endsTime: "17:00", validFrom: addDays(monday, -21), validTo: addDays(monday, 48), room: "Laboratorio sintetico", kind: "lab" });
  await api("POST", "/sessions", { subjectId: am.id, topicId: notable.id, kind: "exercises", goal: "Esercizi sui limiti notevoli", plannedStart: new Date(`${addDays(today, 1)}T15:00:00+01:00`).toISOString(), plannedMinutes: 90 });
  await api("POST", "/sessions", { subjectId: pr.id, kind: "study", goal: "Ripassare i puntatori", plannedDate: addDays(today, 2), plannedMinutes: 60 });
  const done = await api("POST", "/sessions", { subjectId: am.id, topicId: limits.id, kind: "study", goal: "Rileggere la dispensa", plannedMinutes: 45, start: true, materials: [{ kind: "resource", id: handout.id, title: "Dispensa sui limiti" }] });
  await api("POST", `/sessions/${done.id}/transition`, { action: "complete", expectedVersion: done.version, outcome: "Letti i paragrafi 1–3.", nextSteps: "Esercizi 4.1–4.5" });

  return { reused: false, ...(await ids(api)), limitsPage: limitsPage.id, codePage: codePage.id, exercise: ex.id };
}

async function ids(api) {
  const overview = await api("GET", "/overview");
  const by = (title) => overview.subjects.find((s) => s.title === title)?.id;
  const pages = await api("GET", `/pages?subjectId=${by("Analisi Matematica I")}`);
  const exercises = await api("GET", `/exercises?subjectId=${by("Analisi Matematica I")}`);
  return {
    analysis: by("Analisi Matematica I"), programming: by("Programmazione I"), physics: by("Fisica Generale"),
    limitsPage: pages.items.find((p) => p.title === "Limiti notevoli")?.id, exercise: exercises.items.find((e) => e.title === "Limite con il seno")?.id,
  };
}
