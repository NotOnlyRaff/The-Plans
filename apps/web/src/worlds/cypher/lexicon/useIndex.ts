import { useEffect, useState } from "react";
import type { CypherRecord } from "@the-plan/contracts/world-cypher";
import type { WorldPage } from "@the-plan/contracts/world-registry";
import { base, request } from "../api";
import type { RhymeIndex } from "../lang/explorer";

/**
 * Indice delle rime condiviso da Lessico, Freestyle e Flow: corpus di base + Lessico personale.
 * Costruito una volta per sessione della pagina (cache in memoria), invalidato quando il Lessico cambia.
 */
let cached: { stamp: string; index: RhymeIndex } | null = null;

export async function loadIndex(force = false) {
  const lexemes = await request<WorldPage<CypherRecord>>(`${base}/records/lexeme?limit=200`).catch(() => ({ items: [] as CypherRecord[], total: 0, limit: 0, offset: 0 }));
  const stamp = lexemes.items.map((l) => `${l.id}:${l.version}`).join("|");
  if (!force && cached?.stamp === stamp) return cached.index;
  const { buildIndex } = await import("../lang/explorer");
  const index = buildIndex(lexemes.items.map((l) => ({
    word: l.title, stressForm: typeof l.details.stressForm === "string" ? l.details.stressForm : null,
    pos: typeof l.details.pos === "string" ? l.details.pos : null, field: typeof l.details.field === "string" ? l.details.field : null,
  })));
  cached = { stamp, index };
  return index;
}

export function useIndex(reload = 0) {
  const [index, setIndex] = useState<RhymeIndex | null>(cached?.index ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadIndex().then((i) => { if (alive) setIndex(i); }, () => { if (alive) setError("Indice delle rime non disponibile."); });
    return () => { alive = false; };
  }, [reload]);
  return { index, error };
}
