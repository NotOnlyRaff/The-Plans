import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { BodyImportPreview, BodyImportResult } from "@the-plan/contracts/world-body";
import { MissionError, type Queryable } from "../../mission/db.js";
import { arrayValue, objectValue, stringValue, uuidValue } from "../../mission/validation.js";
import { worldTransaction } from "../http.js";
import { exercises as catalog } from "./content/index.js";
import { createExercise, updateExercise, writeNotes } from "./exercises.js";
import { storeFile } from "./files.js";
import { history } from "./programs.js";

/**
 * Sprint 07 · Notion export importer (Markdown & CSV export of the owner's workspace, read locally).
 * - Preview first: nothing is written until the owner applies a preview.
 * - Idempotent: `body_external_refs` maps every Notion page to one local record; re-applying an unchanged export changes nothing.
 * - Page bodies are stored only as the owner's private notes; they are never executed or interpreted as instructions.
 * - Temporary Notion/S3 file links are never stored: only files included in the export are copied to local storage.
 * - No real import runs during development or tests: tests use synthetic fixtures (apps/api/test/fixtures).
 */

export interface ImportFile { path: string; content: string; encoding: "utf8" | "base64" }

/** Generic Notion muscle-group labels → taxonomy ids. Unknown labels stay unmapped and are listed in the preview. */
export const muscleGroupMap: Record<string, string[]> = {
  abs: ["abdominals"], adductors: ["adductors"], biceps: ["biceps-brachii"], calf: ["gastrocnemius", "soleus"], calves: ["gastrocnemius", "soleus"],
  "chest high": ["pectoralis-major-clavicular"], "chest middle": ["pectoralis-major-sternocostal"], "chest low": ["pectoralis-major-abdominal"], chest: ["pectoralis-major"],
  "deltoid anterior": ["deltoid-anterior"], "deltoid lateral": ["deltoid-lateral"], "deltoid posterior": ["deltoid-posterior"], deltoid: ["deltoid"], shoulders: ["deltoid"],
  femorals: ["hamstrings"], hamstrings: ["hamstrings"], forearms: ["forearm-flexors", "forearm-extensors"], glutes: ["gluteus-maximus", "gluteus-medius"],
  quadriceps: ["quadriceps"], quads: ["quadriceps"], rhomboid: ["rhomboids"], rhomboids: ["rhomboids"], "rotator cuff": ["rotator-cuff"],
  "tibialis anterior": ["tibialis-anterior"], "trapezoid high": ["trapezius-upper"], "trapezoid middle": ["trapezius-middle"], "trapezoid low": ["trapezius-lower"],
  "trapezius upper": ["trapezius-upper"], "trapezius middle": ["trapezius-middle"], "trapezius lower": ["trapezius-lower"], trapezius: ["trapezius"],
  triceps: ["triceps-brachii"], lats: ["latissimus-dorsi"], back: ["latissimus-dorsi"], "lower back": ["erector-spinae"], obliques: ["external-oblique", "internal-oblique"],
};
const levelMap: Record<string, "base" | "intermedio" | "avanzato"> = { beginner: "base", intermediate: "intermedio", advanced: "avanzato" };
/** Notion "Functionality" tags → catalog purposes ("Definition" has no measurable meaning: mapped to conditioning and reported). */
const purposeMap: Record<string, string> = { power: "power", bulk: "hypertrophy", control: "control", definition: "conditioning", balance: "balance", health: "health", strength: "strength", mobility: "mobility" };

export function parseFiles(raw: unknown): ImportFile[] {
  const body = objectValue(raw);
  const files = arrayValue(body.files, (f) => {
    const o = objectValue(f);
    return { path: stringValue(o.path, "percorso", 400, true), content: stringValue(o.content, "contenuto", 12_000_000), encoding: o.encoding === "base64" ? "base64" as const : "utf8" as const };
  }, 2000);
  if (!files.some((f) => f.path.toLowerCase().endsWith(".csv"))) throw new MissionError(400, "L’esportazione non contiene file CSV: esporta il database da Notion in formato Markdown & CSV.");
  return files;
}

/** RFC 4180 CSV (quotes, escaped quotes, newlines in fields, BOM). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = []; let field = ""; let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i += 1; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows.filter((r) => r.some((v) => v.trim()));
  if (!header) return [];
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Notion relation/multi-select cells: "A (path.md), B" or "A, B". */
const cellList = (value: string | undefined) => (value ?? "").split(/,(?![^(]*\))/).map((v) => v.replace(/\s*\([^)]*\)\s*$/, "").trim()).filter(Boolean);
const notionId = (path: string) => /([0-9a-f]{32})(?:\.md)?$/i.exec(path.replace(/\\/g, "/").split("/").pop()!.replace(/\.md$/i, ""))?.[1]?.toLowerCase() ?? null;
const temporary = (url: string) => /amazonaws\.com|notion-static\.com|file\.notion\.so|X-Amz-/i.test(url);
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Strips Notion property tables and image links from a page body, keeping the owner's text as plain notes. */
function pageNotes(markdown: string) {
  const lines = markdown.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.startsWith("# ")) lines.shift();
  const out = lines.filter((l) => !/^[A-Za-z][\w ]{0,40}:\s/.test(l) || l.length > 120);
  return out.join("\n").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 20000);
}

interface Candidate {
  externalId: string; name: string; groups: string[]; structures: string[]; unmapped: string[]; level: string | null; purposes: string[];
  notes: string; files: string[]; temporaryLinks: number; matchedCatalog: string | null;
}

function candidates(files: ImportFile[]) {
  const csvs = files.filter((f) => f.path.toLowerCase().endsWith(".csv") && !/_all\.csv$/i.test(f.path)).map((f) => ({ f, rows: parseCsv(f.encoding === "base64" ? Buffer.from(f.content, "base64").toString("utf8") : f.content) }));
  const workoutCsv = csvs.find((c) => c.rows[0] && ("Workout Name" in c.rows[0] || "Exercise" in c.rows[0] || "Esercizio" in c.rows[0]));
  const warnings: string[] = [];
  if (!workoutCsv) throw new MissionError(400, "Nessun database di esercizi riconosciuto (colonna «Workout Name», «Exercise» o «Esercizio»).");
  const pages = files.filter((f) => f.path.toLowerCase().endsWith(".md"));
  const groupCsv = csvs.find((c) => c !== workoutCsv && c.rows[0] && "Name" in c.rows[0] && "Group" in c.rows[0]);
  const groups = new Map<string, string[]>();
  for (const g of groupCsv?.rows ?? []) groups.set(g.Name!, muscleGroupMap[norm(g.Name!)] ?? []);
  const catalogByName = new Map<string, string>();
  for (const e of catalog) for (const n of [e.nameIt, e.nameEn, ...e.aliases]) catalogByName.set(norm(n), e.id);
  let temporaryLinks = 0;
  const list: Candidate[] = [];
  const seen = new Set<string>();
  for (const row of workoutCsv.rows) {
    const name = (row["Workout Name"] ?? row.Exercise ?? row.Esercizio ?? "").trim();
    if (!name) continue;
    const page = pages.find((p) => norm(p.path.split("/").pop()!.replace(/\s*[0-9a-f]{32}\.md$/i, "").replace(/\.md$/i, "")) === norm(name));
    const externalId = (page && notionId(page.path)) ?? `name:${norm(name)}`;
    if (seen.has(externalId)) { warnings.push(`Riga duplicata ignorata: «${name}».`); continue; }
    seen.add(externalId);
    const groupNames = cellList(row["Muscle Group"] ?? row.Muscles ?? row.Muscoli);
    const mapped = new Set<string>(); const unmapped: string[] = [];
    for (const g of groupNames) {
      const ids = groups.get(g) ?? muscleGroupMap[norm(g)] ?? [];
      if (ids.length) ids.forEach((id) => mapped.add(id)); else unmapped.push(g);
    }
    const fileCell = cellList(row.URL ?? row.Files ?? row.File ?? "");
    const linked = fileCell.filter((v) => /^https?:/i.test(v));
    temporaryLinks += linked.filter(temporary).length;
    const local = fileCell.filter((v) => !/^https?:/i.test(v)).map((v) => decodeURIComponent(v));
    const bodyText = page ? (page.encoding === "base64" ? Buffer.from(page.content, "base64").toString("utf8") : page.content) : "";
    const embedded = [...bodyText.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => decodeURIComponent(m[1]!));
    temporaryLinks += embedded.filter((u) => /^https?:/i.test(u) && temporary(u)).length;
    const localFiles = [...local, ...embedded.filter((u) => !/^https?:/i.test(u))]
      .map((rel) => files.find((f) => f.encoding === "base64" && f.path.replace(/\\/g, "/").endsWith(rel.replace(/^(?:\.\.?\/)+/, "")))?.path).filter((p): p is string => !!p);
    list.push({
      externalId, name, groups: groupNames, structures: [...mapped], unmapped, level: levelMap[norm(row.Difficulty ?? "")] ?? null,
      purposes: [...new Set(cellList(row.Functionality).map((f) => purposeMap[norm(f)]).filter((p): p is string => !!p))],
      notes: pageNotes(bodyText), files: [...new Set(localFiles)], temporaryLinks: 0, matchedCatalog: catalogByName.get(norm(name)) ?? null,
    });
  }
  if (temporaryLinks) warnings.push(`${temporaryLinks} collegamenti temporanei di Notion ignorati: scadono dopo pochi minuti. Includi i file nell’esportazione per importarli.`);
  if (list.some((c) => c.unmapped.length)) warnings.push("Alcuni gruppi muscolari non hanno corrispondenza nella tassonomia: l’esercizio verrà importato con i soli muscoli riconosciuti.");
  if (list.some((c) => !c.structures.length && !c.matchedCatalog)) warnings.push("Gli esercizi senza muscoli riconosciuti restano in anteprima e non vengono importati.");
  warnings.push("Lo schema di movimento non esiste in Notion: gli esercizi nuovi risultano «non classificato» finché non lo indichi tu.");
  return { list, groups: [...groups].map(([name, mappedTo]) => ({ name, mappedTo })), warnings, temporaryLinks };
}

const contentHash = (c: Candidate) => hash({ name: c.name, structures: c.structures, level: c.level, purposes: c.purposes, notes: c.notes, files: c.files });

export async function previewImport(pool: Pool, files: ImportFile[]): Promise<BodyImportPreview> {
  const { list, groups, warnings, temporaryLinks } = candidates(files);
  return worldTransaction(pool, async (db) => {
    const refs = (await db.query<{ external_id: string; entity_id: string; content_hash: string }>("select external_id,entity_id,content_hash from the_plan.body_external_refs where source='notion-export'")).rows;
    const exercises = list.map((c) => {
      const ref = refs.find((r) => r.external_id === c.externalId);
      const action: BodyImportPreview["exercises"][number]["action"] = ref ? (ref.content_hash === contentHash(c) ? "unchanged" : "update") : c.matchedCatalog ? "duplicate" : "create";
      return { externalId: c.externalId, name: c.name, action, matchedId: ref?.entity_id ?? c.matchedCatalog, muscleGroups: c.groups, mappedStructures: c.structures, unmapped: c.unmapped, level: c.level, purposes: c.purposes, hasPrivateNotes: c.notes.length > 0, files: c.files.map((f) => f.split("/").pop()!) };
    });
    const preview = { exercises, muscleGroups: groups, warnings, temporaryLinks };
    // The preview stores only what is needed to apply it; file bytes are re-sent at apply time and never kept in the run.
    const run = (await db.query<{ id: string }>("insert into the_plan.body_import_runs(source,status,preview) values('notion-export','preview',$1) returning id", [{ ...preview, candidates: list }])).rows[0]!;
    return { runId: run.id, ...preview };
  });
}

/** Applies a preview. `files` must be the same export (needed only to copy local images). */
export async function applyImport(pool: Pool, runId: string, files: ImportFile[]): Promise<BodyImportResult> {
  const id = uuidValue(runId);
  const result = await worldTransaction(pool, async (db) => {
    const run = (await db.query<{ status: string; preview: { candidates: Candidate[] } }>("select status,preview from the_plan.body_import_runs where id=$1 for update", [id])).rows[0];
    if (!run) throw new MissionError(404, "Anteprima di importazione non trovata.");
    if (run.status !== "preview") throw new MissionError(409, "Questa anteprima è già stata applicata o annullata. Genera una nuova anteprima.");
    const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0 };
    const toCopy: { exerciseId: string; path: string }[] = [];
    for (const c of run.preview.candidates) {
      const ref = (await db.query<{ entity_id: string; content_hash: string }>("select entity_id,content_hash from the_plan.body_external_refs where source='notion-export' and external_id=$1", [c.externalId])).rows[0];
      const digest = contentHash(c);
      if (ref && ref.content_hash === digest) { counts.unchanged += 1; continue; }
      let exerciseId: string;
      if (ref) {
        exerciseId = ref.entity_id;
        await updateLinked(db, exerciseId, c);
        counts.updated += 1;
      } else if (c.matchedCatalog) {
        exerciseId = c.matchedCatalog;
        if (c.notes) await writeNotes(db, exerciseId, c.notes, "import");
        counts.updated += 1;
      } else if (c.structures.length) {
        exerciseId = await createExercise(db, { nameIt: c.name, pattern: "unclassified", level: c.level ?? "base", laterality: "bilateral", purposes: c.purposes, primary: c.structures, personalNotes: c.notes }, "import");
        counts.created += 1;
      } else { counts.skipped += 1; continue; }
      await db.query(`insert into the_plan.body_external_refs(source,external_id,entity_kind,entity_id,content_hash,run_id) values('notion-export',$1,'exercise',$2,$3,$4)
        on conflict(source,external_id) do update set entity_id=excluded.entity_id,content_hash=excluded.content_hash,run_id=excluded.run_id`, [c.externalId, exerciseId, digest, id]);
      for (const path of c.files) toCopy.push({ exerciseId, path });
    }
    await db.query("update the_plan.body_import_runs set status='applied',applied_at=now(),result=$2 where id=$1", [id, counts]);
    await history(db, "import", id, "APPLIED", "import", null, counts);
    return { counts, toCopy };
  });
  // Files are copied after the commit; a failed copy is reported but never rolls back imported records.
  for (const item of result.toCopy) {
    const file = files.find((f) => f.path === item.path && f.encoding === "base64");
    if (!file) continue;
    const already = await pool.query("select 1 from the_plan.body_files where owner_kind='exercise' and owner_id=$1 and filename=$2 and origin='import' and deleted_at is null", [item.exerciseId, item.path.split("/").pop()]);
    if (already.rowCount) continue;
    await storeFile(pool, "exercise", item.exerciseId, Buffer.from(file.content, "base64"), encodeURIComponent(item.path.split("/").pop()!), { title: item.path.split("/").pop(), license: "personale" }, "import").catch(() => undefined);
  }
  return { runId: id, ...result.counts };
}

async function updateLinked(db: Queryable, exerciseId: string, c: Candidate) {
  const row = (await db.query<{ origin: string; data: Record<string, unknown>; pattern: string; laterality: string; version: number }>("select origin,data,pattern,laterality,version from the_plan.body_exercises where id=$1", [exerciseId])).rows[0];
  if (!row) return;
  if (row.origin === "import" && c.structures.length) {
    // Owner edits (pattern, laterality, extra muscles) are kept; only Notion-sourced fields are refreshed.
    await updateExercise(db, exerciseId, { ...row.data, nameIt: c.name, pattern: row.pattern, laterality: row.laterality, level: c.level ?? "base", purposes: c.purposes, primary: c.structures, personalNotes: c.notes }, "import");
  } else if (c.notes) await writeNotes(db, exerciseId, c.notes, "import");
}

export async function cancelImport(db: Queryable, runId: string) {
  const r = await db.query("update the_plan.body_import_runs set status='cancelled' where id=$1 and status='preview' returning id", [uuidValue(runId)]);
  if (!r.rowCount) throw new MissionError(404, "Anteprima non trovata o già chiusa.");
}
