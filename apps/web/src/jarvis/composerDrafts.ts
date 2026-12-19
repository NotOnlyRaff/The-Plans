/**
 * Sprint 09.4 · F · bozze del composer che sopravvivono alla ricarica. Le chiavi sono quelle di `draftKeyFor`: una per
 * conversazione (`conv:<id>`) e una «nuova chat» per account (`new:<connessione>`). Solo testo scritto dall'utente, nel
 * browser locale; limiti di numero, lunghezza ed età perché lo spazio non cresca senza fine. Un errore di archiviazione
 * (spazio pieno, modalità privata) non blocca mai la scrittura: la bozza resta almeno in memoria.
 */
export const composerDraftsStorageKey = "the-plan.jarvis-drafts.v1";
const maxEntries = 40;
const maxLength = 20_000;
const maxAgeMs = 30 * 24 * 60 * 60 * 1000;

interface Stored { text: string; at: number }

function storage(): Storage | null {
  try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; }
}

export function readStoredDrafts(store: Storage | null = storage(), now = Date.now()): Map<string, string> {
  const result = new Map<string, string>();
  if (!store) return result;
  try {
    const parsed = JSON.parse(store.getItem(composerDraftsStorageKey) ?? "{}") as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      if (!/^(?:conv|new):[\w-]{1,80}$/u.test(key)) continue;
      const entry = value as Partial<Stored> | null;
      if (!entry || typeof entry.text !== "string" || typeof entry.at !== "number" || !entry.text.trim()) continue;
      if (now - entry.at > maxAgeMs) continue;
      result.set(key, entry.text.slice(0, maxLength));
    }
  } catch { /* archivio illeggibile: si riparte vuoti */ }
  return result;
}

/** Mappa delle bozze che salva a ogni modifica (le più recenti vincono se si supera il limite). */
export class ComposerDrafts extends Map<string, string> {
  private readonly times = new Map<string, number>();
  private ready = false;

  constructor(private readonly store: Storage | null = storage(), private readonly now: () => number = Date.now) {
    super();
    for (const [key, text] of readStoredDrafts(store, now())) { super.set(key, text); this.times.set(key, now()); }
    this.ready = true;
  }

  override set(key: string, value: string) {
    super.set(key, value);
    if (this.ready) { this.times.set(key, this.now()); this.save(); }
    return this;
  }

  override delete(key: string) {
    const removed = super.delete(key);
    this.times.delete(key);
    if (removed && this.ready) this.save();
    return removed;
  }

  private save() {
    if (!this.store) return;
    const entries = [...this.entries()].filter(([, text]) => text.trim())
      .sort(([a], [b]) => (this.times.get(b) ?? 0) - (this.times.get(a) ?? 0)).slice(0, maxEntries);
    const payload: Record<string, Stored> = {};
    for (const [key, text] of entries) payload[key] = { text: text.slice(0, maxLength), at: this.times.get(key) ?? this.now() };
    try {
      if (entries.length) this.store.setItem(composerDraftsStorageKey, JSON.stringify(payload));
      else this.store.removeItem(composerDraftsStorageKey);
    } catch { /* spazio esaurito o archivio non disponibile: la bozza resta in memoria */ }
  }
}
