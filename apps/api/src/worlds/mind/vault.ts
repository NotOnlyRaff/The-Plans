import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { MindQuietDefaults, MindVaultSettings } from "@the-plan/contracts/world-mind";
import { setPermission } from "../../ai/agency/permissions.js";
import type { AiEnvironment } from "../../ai/runtime.js";
import { conflict, expectedVersion, invalid, objectValue, type Queryable } from "./common.js";

/**
 * Sprint 07.F · Inner Vault & Privacy Engine.
 * Clearly distinguishes UI discretion, optional local UI lock (scrypt PIN gate), JARVIS access control,
 * and database-at-rest encryption (honestly not claimed in v1; deferred to Sprint 09).
 */
const DEFAULT_QUIET: MindQuietDefaults = { inhaleSec: 4, holdSec: 2, exhaleSec: 6, ambientSound: false };

const PROTECTIONS_DISCLOSURE: MindVaultSettings["protections"] = {
  uiDiscreetMode: "Attiva: oscura immediatamente titoli, anteprime e testi sensibili sullo schermo (protezione da sguardi accidentali).",
  uiLock: "Facoltativo: blocco visivo locale dell'interfaccia protetto da PIN salvato come hash scrypt. Non cifra le righe nel database.",
  accessControl: "Attivo: tutti i contenuti nascono privati (shareWithJarvis = false) ed esclusi dal contesto globale di JARVIS; servono sia i permessi canonici (read.mind / share.mind / propose.mind) sia il consenso per singola voce.",
  databaseEncryption: "Non implementata a livello applicativo in questa versione: PostgreSQL salva i testi in locale senza cifratura per-colonna né cifratura applicativa dei backup (rinviata allo Sprint 09).",
};

interface SettingsRow {
  discreetModeDefault: boolean;
  hidePreviews: boolean;
  allowCrossWorldSignals: boolean;
  uiLockEnabled: boolean;
  uiLockHash: string | null;
  quietDefaults: MindQuietDefaults;
  version: number;
  updatedAt: string;
}

function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(pin, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPinHash(pin: string, stored: string | null): boolean {
  if (!stored || !stored.startsWith("scrypt$")) return false;
  const parts = stored.split("$");
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function normalizeQuietDefaults(raw: unknown, fallback: MindQuietDefaults): MindQuietDefaults {
  if (!raw || typeof raw !== "object") return fallback;
  const o = raw as Record<string, unknown>;
  const clamp = (v: unknown, min: number, max: number, def: number) => {
    if (v === undefined || v === null) return def;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) invalid(`Valore respirazione fuori intervallo (${min}–${max}s).`);
    return v;
  };
  return {
    inhaleSec: clamp(o.inhaleSec, 2, 8, fallback.inhaleSec),
    holdSec: clamp(o.holdSec, 0, 6, fallback.holdSec),
    exhaleSec: clamp(o.exhaleSec, 3, 10, fallback.exhaleSec),
    ambientSound: typeof o.ambientSound === "boolean" ? o.ambientSound : fallback.ambientSound,
  };
}

async function ensureSettingsRow(db: Queryable, lock = false): Promise<SettingsRow> {
  await db.query(`insert into the_plan.mind_settings (id) values ('default') on conflict (id) do nothing`);
  const { rows } = await db.query<SettingsRow>(
    `select discreet_mode_default as "discreetModeDefault", hide_previews as "hidePreviews",
      allow_cross_world_signals as "allowCrossWorldSignals", ui_lock_enabled as "uiLockEnabled",
      ui_lock_hash as "uiLockHash", quiet_defaults as "quietDefaults", version, updated_at as "updatedAt"
     from the_plan.mind_settings where id = 'default'${lock ? " for update" : ""}`,
  );
  return rows[0]!;
}

export async function getVaultSummary(db: Queryable) {
  const [settings, counts] = await Promise.all([
    ensureSettingsRow(db),
    db.query<{ total: string; sharedEntries: string; sharedCheckins: string }>(
      `select
         (select count(*) from the_plan.mind_entries where deleted_at is null)::text as total,
         (select count(*) from the_plan.mind_entries where deleted_at is null and share_with_jarvis = true)::text as "sharedEntries",
         (select count(*) from the_plan.mind_checkins where share_with_jarvis = true)::text as "sharedCheckins"`,
    ),
  ]);
  const c = counts.rows[0]!;
  return {
    discreetModeDefault: settings.discreetModeDefault,
    hidePreviews: settings.hidePreviews,
    allowCrossWorldSignals: settings.allowCrossWorldSignals,
    uiLockEnabled: settings.uiLockEnabled,
    hasPin: Boolean(settings.uiLockHash),
    sharedEntryCount: Number(c.sharedEntries),
    sharedCheckinCount: Number(c.sharedCheckins),
    totalEntryCount: Number(c.total),
    quietDefaults: normalizeQuietDefaults(settings.quietDefaults, DEFAULT_QUIET),
    version: settings.version,
    updatedAt: settings.updatedAt,
  };
}

export async function getVaultSettings(db: Queryable): Promise<MindVaultSettings> {
  const summary = await getVaultSummary(db);
  return {
    ...summary,
    protections: PROTECTIONS_DISCLOSURE,
  };
}

export async function updateVaultSettings(db: Queryable, raw: unknown): Promise<MindVaultSettings> {
  const body = objectValue(raw);
  const current = await ensureSettingsRow(db, true);
  if (body.expectedVersion !== undefined && current.version !== expectedVersion(body)) {
    conflict("Le impostazioni dell'Inner Vault sono cambiate.", await getVaultSettings(db));
  }

  const discreetModeDefault = body.discreetModeDefault === undefined ? current.discreetModeDefault : body.discreetModeDefault === true;
  const hidePreviews = body.hidePreviews === undefined ? current.hidePreviews : body.hidePreviews === true;
  const allowCrossWorldSignals = body.allowCrossWorldSignals === undefined ? current.allowCrossWorldSignals : body.allowCrossWorldSignals === true;
  let uiLockEnabled = body.uiLockEnabled === undefined ? current.uiLockEnabled : body.uiLockEnabled === true;
  let uiLockHash = current.uiLockHash;

  if (typeof body.newPin === "string" && body.newPin.length > 0) {
    const trimmed = body.newPin.trim();
    if (!/^[0-9a-zA-Z]{4,16}$/u.test(trimmed)) {
      invalid("Il PIN locale deve contenere da 4 a 16 caratteri alfanumerici.");
    }
    uiLockHash = hashPin(trimmed);
  } else if (body.clearPin === true) {
    uiLockHash = null;
    uiLockEnabled = false;
  }

  if (uiLockEnabled && !uiLockHash) {
    invalid("Imposta un PIN locale prima di attivare il blocco dell'interfaccia.");
  }

  const quietDefaults = body.quietDefaults === undefined
    ? normalizeQuietDefaults(current.quietDefaults, DEFAULT_QUIET)
    : normalizeQuietDefaults(body.quietDefaults, normalizeQuietDefaults(current.quietDefaults, DEFAULT_QUIET));

  await db.query(
    `update the_plan.mind_settings
     set discreet_mode_default=$1, hide_previews=$2, allow_cross_world_signals=$3,
         ui_lock_enabled=$4, ui_lock_hash=$5, quiet_defaults=$6, version=version+1, updated_at=now()
     where id = 'default'`,
    [discreetModeDefault, hidePreviews, allowCrossWorldSignals, uiLockEnabled, uiLockHash, JSON.stringify(quietDefaults)],
  );

  return getVaultSettings(db);
}

export async function verifyUiLockPin(db: Queryable, raw: unknown): Promise<{ unlocked: boolean }> {
  const body = objectValue(raw);
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const settings = await ensureSettingsRow(db);
  if (!settings.uiLockEnabled || !settings.uiLockHash) return { unlocked: true };
  if (!verifyPinHash(pin, settings.uiLockHash)) {
    invalid("PIN locale non corretto.");
  }
  return { unlocked: true };
}

/** Revokes per-entry sharing across THE MIND and optionally revokes canonical JARVIS `mind` permissions. */
export async function revokeAllSharing(db: Queryable, environment: AiEnvironment, revokeJarvisPermissions = true) {
  const [entriesRes, checkinsRes] = await Promise.all([
    db.query("update the_plan.mind_entries set share_with_jarvis = false, private_only = true, updated_at = now() where share_with_jarvis = true"),
    db.query("update the_plan.mind_checkins set share_with_jarvis = false, updated_at = now() where share_with_jarvis = true"),
  ]);
  if (revokeJarvisPermissions) {
    for (const permission of ["read.mind", "share.mind", "propose.mind"] as const) {
      await setPermission(db, environment, { permission, granted: false });
    }
  }
  return {
    revokedEntries: entriesRes.rowCount ?? 0,
    revokedCheckins: checkinsRes.rowCount ?? 0,
    jarvisPermissionsRevoked: revokeJarvisPermissions,
  };
}

export async function exportMindData(db: Queryable, opts: { format: "json" | "markdown"; includeArchived: boolean }) {
  const [entriesRes, groupsRes, linksRes, checkinsRes] = await Promise.all([
    db.query<{
      id: string; room: string; kind: string; title: string; body: string; tags: string[];
      occurredAt: string | null; datePrecision: string; dateLabel: string; sourceKind: string;
      sourceAttribution: string; personLabel: string; favorite: boolean; archivedAt: string | null;
      createdAt: string; updatedAt: string;
    }>(
      `select id, room, kind, title, body, tags, occurred_at as "occurredAt", date_precision as "datePrecision",
        date_label as "dateLabel", source_kind as "sourceKind", source_attribution as "sourceAttribution",
        person_label as "personLabel", favorite, archived_at as "archivedAt", created_at as "createdAt", updated_at as "updatedAt"
       from the_plan.mind_entries
       where deleted_at is null and ($1::boolean or archived_at is null)
       order by room asc, coalesce(occurred_at, created_at) desc`,
      [opts.includeArchived],
    ),
    db.query(`select id, kind, name, description, color from the_plan.mind_groups where ($1::boolean or archived_at is null) order by name asc`, [opts.includeArchived]),
    db.query(`select id, source_entry_id as "sourceEntryId", target_entry_id as "targetEntryId", target_kind as "targetKind", target_external_id as "targetExternalId", relation, note from the_plan.mind_links`),
    db.query(`select id, recorded_at as "recordedAt", emotions, energy, stress, sleep_quality as "sleepQuality", focus, rest, mental_load as "mentalLoad", motivation, context_note as "contextNote" from the_plan.mind_checkins order by recorded_at desc`),
  ]);

  const exportedAt = new Date().toISOString();
  if (opts.format === "json") {
    return {
      mime: "application/json; charset=utf-8",
      filename: `the-mind-export-${exportedAt.slice(0, 10)}.json`,
      content: JSON.stringify({
        world: "THE MIND",
        exportedAt,
        includeArchived: opts.includeArchived,
        notice: "Esportazione personale locale in chiaro. Conserva questo file in uno spazio protetto.",
        entries: entriesRes.rows,
        groups: groupsRes.rows,
        links: linksRes.rows,
        checkins: checkinsRes.rows,
      }, null, 2),
    };
  }

  const lines: string[] = [
    `# THE MIND — Esportazione personale (${exportedAt.slice(0, 10)})`,
    "",
    "> File esportato in chiaro su richiesta esplicita del proprietario.",
    "",
  ];

  const byRoom = new Map<string, typeof entriesRes.rows>();
  for (const e of entriesRes.rows) {
    const arr = byRoom.get(e.room) ?? [];
    arr.push(e);
    byRoom.set(e.room, arr);
  }

  const fmtIso = (v: unknown) => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : "");

  for (const [room, items] of byRoom.entries()) {
    lines.push(`## Stanza: ${room}`, "");
    for (const item of items) {
      const heading = item.title.trim() || "(Senza titolo)";
      lines.push(`### ${heading}`);
      const meta: string[] = [`Tipo: ${item.kind}`];
      const occ = fmtIso(item.occurredAt);
      if (item.datePrecision === "unknown") meta.push("Data: sconosciuta");
      else if (item.datePrecision === "approximate") meta.push(`Periodo: ${item.dateLabel || occ.slice(0, 10) || "approssimativo"}`);
      else if (occ) meta.push(`Data: ${occ.slice(0, 16).replace("T", " ")}`);
      if (item.sourceAttribution) meta.push(`Fonte (${item.sourceKind}): ${item.sourceAttribution}`);
      if (item.personLabel) meta.push(`Persona: ${item.personLabel}`);
      if (item.tags.length) meta.push(`Tag: ${item.tags.map((t) => `#${t}`).join(" ")}`);
      lines.push(`*${meta.join(" · ")}*`, "", item.body.trim() || "_(nessun testo)_", "");
    }
  }

  if (checkinsRes.rows.length > 0) {
    lines.push("## The Observatory — Annotazioni volontarie", "");
    for (const c of checkinsRes.rows as Array<{ recordedAt: unknown; emotions: string[]; contextNote: string }>) {
      const rec = fmtIso(c.recordedAt);
      lines.push(`- **${rec.slice(0, 16).replace("T", " ")}** — Emozioni: ${c.emotions.join(", ") || "—"} ${c.contextNote ? `· ${c.contextNote}` : ""}`);
    }
    lines.push("");
  }

  return {
    mime: "text/markdown; charset=utf-8",
    filename: `the-mind-export-${exportedAt.slice(0, 10)}.md`,
    content: lines.join("\n"),
  };
}
