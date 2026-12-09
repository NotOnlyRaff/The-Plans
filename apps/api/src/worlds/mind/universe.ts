import type { MindEntry, MindGroup, MindLink, MindUniversePayload } from "@the-plan/contracts/world-mind";
import {
  conflict,
  expectedVersion,
  invalid,
  MIND_GROUP_KINDS,
  MIND_LINK_RELATIONS,
  MIND_LINK_TARGET_KINDS,
  notFound,
  objectValue,
  oneOf,
  optionalCoordinate,
  optionalId,
  text,
  uuidValue,
  type Queryable,
} from "./common.js";
import { ENTRY_COLUMNS, getEntry } from "./entries.js";

/**
 * Sprint 07.F · The Thought Space — Thought Universe.
 * Non-hierarchical manual links, Constellations (groups), Nebulae (exploring topics), Orbits (user-defined recurring themes).
 * Reuses `mind_entries` without duplicating content. Never assigns psychological importance automatically.
 */
const GROUP_COLUMNS = `id, kind, name, description, color, center_x as "centerX", center_y as "centerY",
  version, archived_at as "archivedAt", created_at as "createdAt", updated_at as "updatedAt"`;

export async function getUniverse(db: Queryable, includeArchived = false): Promise<MindUniversePayload> {
  const [starsRes, groupsRes, itemsRes] = await Promise.all([
    db.query<MindEntry>(
      `select ${ENTRY_COLUMNS}
       from the_plan.mind_entries
       where deleted_at is null and in_universe = true and (archived_at is not null) = $1
       order by updated_at desc
       limit 250`,
      [includeArchived],
    ),
    db.query<Omit<MindGroup, "entryIds">>(
      `select ${GROUP_COLUMNS}
       from the_plan.mind_groups
       where (archived_at is not null) = $1
       order by kind asc, name asc
       limit 80`,
      [includeArchived],
    ),
    db.query<{ groupId: string; entryId: string }>(
      `select gi.group_id as "groupId", gi.entry_id as "entryId"
       from the_plan.mind_group_items gi
       join the_plan.mind_entries e on e.id = gi.entry_id and e.deleted_at is null and e.in_universe = true`,
    ),
  ]);

  const starIds = starsRes.rows.map((s) => s.id);
  let links: MindLink[] = [];
  if (starIds.length > 0) {
    const linksRes = await db.query<MindLink>(
      `select l.id, l.source_entry_id as "sourceEntryId", l.target_entry_id as "targetEntryId",
        l.target_kind as "targetKind", l.target_external_id as "targetExternalId", l.relation, l.note, l.created_at as "createdAt",
        case
          when l.target_kind = 'entry' then coalesce(nullif(te.title, ''), left(te.body, 60), 'Senza titolo')
          when l.target_kind = 'task' then coalesce(tk.title, 'Missione collegata')
          when l.target_kind = 'decision' then coalesce(sr.title, 'Decisione strategica')
          when l.target_kind = 'goal' then coalesce(gl.title, 'Obiettivo strategico')
          else ''
        end as "targetLabel",
        te.room as "targetRoom"
       from the_plan.mind_links l
       left join the_plan.mind_entries te on te.id = l.target_entry_id and te.deleted_at is null
       left join the_plan.tasks tk on l.target_kind = 'task' and tk.id = l.target_external_id and tk.deleted_at is null
       left join the_plan.strategic_records sr on l.target_kind = 'decision' and sr.id = l.target_external_id
       left join the_plan.goals gl on l.target_kind = 'goal' and gl.id = l.target_external_id
       where l.source_entry_id = any($1::uuid[]) or l.target_entry_id = any($1::uuid[])
       order by l.created_at desc`,
      [starIds],
    );
    links = linksRes.rows;
  }

  const byGroup = new Map<string, string[]>();
  for (const row of itemsRes.rows) {
    const list = byGroup.get(row.groupId) ?? [];
    list.push(row.entryId);
    byGroup.set(row.groupId, list);
  }

  const groups: MindGroup[] = groupsRes.rows.map((g) => ({
    ...g,
    entryIds: byGroup.get(g.id) ?? [],
  }));

  return { stars: starsRes.rows, links, groups };
}

export async function createLink(db: Queryable, raw: unknown): Promise<MindLink> {
  const body = objectValue(raw);
  const sourceEntryId = uuidValue(body.sourceEntryId);
  await getEntry(db, sourceEntryId);

  const targetKind = oneOf(body.targetKind, MIND_LINK_TARGET_KINDS, "tipo destinazione", "entry");
  const relation = oneOf(body.relation, MIND_LINK_RELATIONS, "relazione", "relates");
  const note = text(body.note, "nota collegamento", 300);

  let targetEntryId: string | null = null;
  let targetExternalId: string | null = null;
  let targetLabel = "";

  if (targetKind === "entry") {
    targetEntryId = uuidValue(body.targetEntryId);
    if (targetEntryId === sourceEntryId) invalid("Non puoi collegare un elemento a se stesso.");
    const target = await getEntry(db, targetEntryId);
    targetLabel = target.title || target.body.slice(0, 60);
  } else {
    targetExternalId = optionalId(body.targetExternalId);
    if (!targetExternalId) invalid("Indica l'elemento canonico da collegare.");
    if (targetKind === "task") {
      const r = await db.query<{ title: string }>("select title from the_plan.tasks where id=$1 and deleted_at is null", [targetExternalId]);
      if (!r.rows[0]) invalid("Missione canonica non trovata.");
      targetLabel = r.rows[0].title;
    } else if (targetKind === "decision") {
      const r = await db.query<{ title: string }>("select title from the_plan.strategic_records where id=$1 and kind='decision'", [targetExternalId]);
      if (!r.rows[0]) invalid("Decisione strategica non trovata.");
      targetLabel = r.rows[0].title;
    } else if (targetKind === "goal") {
      const r = await db.query<{ title: string }>("select title from the_plan.goals where id=$1", [targetExternalId]);
      if (!r.rows[0]) invalid("Obiettivo strategico non trovato.");
      targetLabel = r.rows[0].title;
    }
  }

  const { rows } = await db.query<MindLink>(
    `insert into the_plan.mind_links (source_entry_id, target_entry_id, target_kind, target_external_id, relation, note)
     values ($1, $2, $3, $4, $5, $6)
     returning id, source_entry_id as "sourceEntryId", target_entry_id as "targetEntryId",
       target_kind as "targetKind", target_external_id as "targetExternalId", relation, note, created_at as "createdAt"`,
    [sourceEntryId, targetEntryId, targetKind, targetExternalId, relation, note],
  );
  return { ...rows[0]!, targetLabel };
}

export async function deleteLink(db: Queryable, id: string): Promise<{ deleted: true }> {
  const res = await db.query("delete from the_plan.mind_links where id = $1", [uuidValue(id)]);
  if (!res.rowCount) notFound("Collegamento");
  return { deleted: true };
}

export async function getGroup(db: Queryable, id: string, lock = false): Promise<MindGroup> {
  const { rows } = await db.query<Omit<MindGroup, "entryIds">>(
    `select ${GROUP_COLUMNS} from the_plan.mind_groups where id=$1${lock ? " for update" : ""}`,
    [uuidValue(id)],
  );
  if (!rows[0]) notFound("Gruppo");
  const items = await db.query<{ entryId: string }>(
    `select entry_id as "entryId" from the_plan.mind_group_items where group_id = $1`,
    [rows[0].id],
  );
  return { ...rows[0], entryIds: items.rows.map((r) => r.entryId) };
}

export async function createGroup(db: Queryable, raw: unknown): Promise<MindGroup> {
  const body = objectValue(raw);
  const kind = oneOf(body.kind, MIND_GROUP_KINDS, "tipo gruppo", "constellation");
  const name = text(body.name, "nome gruppo", 120).trim();
  if (!name) invalid("Inserisci un nome per il gruppo.");
  const description = text(body.description, "descrizione", 1000);
  const color = text(body.color, "colore", 32, kind === "constellation" ? "#9bb8ff" : kind === "nebula" ? "#b794f6" : "#9be4d8");
  if (!/^#[0-9a-fA-F]{3,8}$/u.test(color)) invalid("Usa un colore esadecimale valido.");
  const centerX = optionalCoordinate(body.centerX, "centro X");
  const centerY = optionalCoordinate(body.centerY, "centro Y");

  const { rows } = await db.query<Omit<MindGroup, "entryIds">>(
    `insert into the_plan.mind_groups (kind, name, description, color, center_x, center_y)
     values ($1, $2, $3, $4, $5, $6)
     returning ${GROUP_COLUMNS}`,
    [kind, name, description, color, centerX, centerY],
  );
  return { ...rows[0]!, entryIds: [] };
}

export async function updateGroup(db: Queryable, id: string, raw: unknown): Promise<MindGroup> {
  const body = objectValue(raw);
  const current = await getGroup(db, id, true);
  if (current.version !== expectedVersion(body)) {
    conflict("Questo gruppo è cambiato altrove.", current);
  }
  const kind = body.kind === undefined ? current.kind : oneOf(body.kind, MIND_GROUP_KINDS, "tipo gruppo");
  const name = body.name === undefined ? current.name : text(body.name, "nome gruppo", 120).trim();
  if (!name) invalid("Il nome del gruppo non può essere vuoto.");
  const description = body.description === undefined ? current.description : text(body.description, "descrizione", 1000);
  const color = body.color === undefined ? current.color : text(body.color, "colore", 32);
  if (!/^#[0-9a-fA-F]{3,8}$/u.test(color)) invalid("Usa un colore esadecimale valido.");
  const centerX = body.centerX === undefined ? current.centerX : optionalCoordinate(body.centerX, "centro X");
  const centerY = body.centerY === undefined ? current.centerY : optionalCoordinate(body.centerY, "centro Y");
  const archivedFlag = typeof body.archived === "boolean" ? body.archived : null;

  const { rows } = await db.query<Omit<MindGroup, "entryIds">>(
    `update the_plan.mind_groups
     set kind=$2, name=$3, description=$4, color=$5, center_x=$6, center_y=$7,
         archived_at = case when $8::boolean is null then archived_at when $8 then coalesce(archived_at, now()) else null end,
         version = version + 1, updated_at = now()
     where id=$1
     returning ${GROUP_COLUMNS}`,
    [id, kind, name, description, color, centerX, centerY, archivedFlag],
  );
  return { ...rows[0]!, entryIds: current.entryIds };
}

export async function deleteGroup(db: Queryable, id: string): Promise<{ deleted: true }> {
  const res = await db.query("delete from the_plan.mind_groups where id=$1", [uuidValue(id)]);
  if (!res.rowCount) notFound("Gruppo");
  return { deleted: true };
}

export async function addGroupItem(db: Queryable, groupId: string, entryId: string): Promise<{ added: true }> {
  const gId = uuidValue(groupId);
  const eId = uuidValue(entryId);
  await getGroup(db, gId);
  const entry = await getEntry(db, eId);
  await db.query(
    `insert into the_plan.mind_group_items (group_id, entry_id) values ($1, $2) on conflict do nothing`,
    [gId, eId],
  );
  if (!entry.inUniverse) {
    await db.query("update the_plan.mind_entries set in_universe = true, updated_at = now() where id = $1", [eId]);
  }
  return { added: true };
}

export async function removeGroupItem(db: Queryable, groupId: string, entryId: string): Promise<{ removed: true }> {
  await db.query("delete from the_plan.mind_group_items where group_id = $1 and entry_id = $2", [uuidValue(groupId), uuidValue(entryId)]);
  return { removed: true };
}
