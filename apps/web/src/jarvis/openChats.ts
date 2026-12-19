import type { AiConversationSummary } from "@the-plan/contracts";

const OPEN_CHATS_STORAGE_KEY = "the-plan.jarvis.open-chats.v1";
const INITIAL_OPEN_LIMIT = 4;

export interface OpenChatTab {
  id: string;
  title: string;
  generating: boolean;
}

/** Chiave bozza per conversazione (o nuova chat per account): ogni chat conserva la propria bozza. */
export function draftKeyFor(connectionId: string | null | undefined, conversationId: string | null | undefined): string {
  if (conversationId) return `conv:${conversationId}`;
  return `new:${connectionId ?? "none"}`;
}

export type OpenChatMap = Record<string, string[]>;

/**
 * Sprint 09.0 · chat aperte di partenza per un account che in questa sessione non ha ancora una striscia: le più recenti
 * con almeno un messaggio e di quell'account. Le conversazioni vuote (senza account) restano solo nella cronologia.
 */
export function initialOpenChatIds(conversations: readonly AiConversationSummary[], accountId: string): string[] {
  return conversations.filter((item) => item.messageCount > 0 && item.connectionId === accountId).slice(0, INITIAL_OPEN_LIMIT).map((item) => item.id);
}

/**
 * Aggiunge una conversazione alla striscia dell'account. Senza una striscia salvata parte da quella mostrata
 * (le chat recenti), così selezionare una scheda non fa sparire le altre.
 */
export function openChatIn(map: OpenChatMap, accountId: string, conversationId: string, conversations: readonly AiConversationSummary[]): OpenChatMap {
  const current = map[accountId] ?? initialOpenChatIds(conversations, accountId);
  const next = ensureChatInStrip(current, conversationId);
  if (map[accountId] && next.length === current.length) return map;
  return { ...map, [accountId]: next };
}

export function loadOpenChats(storage?: Pick<Storage, "getItem">): OpenChatMap {
  try {
    const raw = (storage ?? window.sessionStorage).getItem(OPEN_CHATS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: OpenChatMap = {};
    for (const [accountId, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(list)) {
        out[accountId] = list.filter((item): item is string => typeof item === "string" && item.length > 0);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveOpenChats(map: OpenChatMap, storage?: Pick<Storage, "setItem">): void {
  try {
    (storage ?? window.sessionStorage).setItem(OPEN_CHATS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Preferenza di sessione facoltativa.
  }
}

/** Aggiunge una conversazione alla striscia solo se non è già presente (evita duplicati e preserva l'ordine). */
export function ensureChatInStrip(current: readonly string[] | undefined, conversationId: string): string[] {
  const list = current ? [...current] : [];
  if (list.includes(conversationId)) return list;
  return [conversationId, ...list];
}

/** Chiude una scheda dalla striscia (la chat resta nella cronologia) e indica quale chat selezionare dopo. */
export function closeChatInStrip(
  current: readonly string[],
  closingId: string,
  activeId: string | null,
): { nextIds: string[]; nextActiveId: string | null } {
  const index = current.indexOf(closingId);
  const nextIds = current.filter((id) => id !== closingId);
  if (activeId !== closingId) return { nextIds, nextActiveId: activeId };
  if (nextIds.length === 0) return { nextIds, nextActiveId: null };
  const fallbackIndex = index >= 0 ? Math.min(index, nextIds.length - 1) : 0;
  return { nextIds, nextActiveId: nextIds[fallbackIndex] ?? null };
}

/**
 * Risolve le schede visibili nella striscia per l'account corrente mantenendo posizioni stabili
 * durante lo streaming (non riordina mai le schede mentre arrivano i token).
 */
export function resolveOpenTabs(params: {
  storedIds: readonly string[] | undefined;
  accountConversations: readonly AiConversationSummary[];
  activeConversationId: string | null;
  activeConversationTitle?: string | null;
  generatingConversationId: string | null;
}): OpenChatTab[] {
  const { storedIds, accountConversations, activeConversationId, activeConversationTitle, generatingConversationId } = params;
  const byId = new Map(accountConversations.map((item) => [item.id, item]));

  // Se l'account non ha ancora una lista aperta in sessione, inizializza con le ultime chat recenti.
  const baseIds: string[] = storedIds !== undefined
    ? storedIds.filter((id) => byId.has(id) || id === activeConversationId)
    : accountConversations.filter((item) => item.messageCount > 0).slice(0, INITIAL_OPEN_LIMIT).map((item) => item.id);

  const ordered: string[] = [...baseIds];
  if (activeConversationId && !ordered.includes(activeConversationId)) {
    ordered.unshift(activeConversationId);
  }
  if (generatingConversationId && byId.has(generatingConversationId) && !ordered.includes(generatingConversationId)) {
    ordered.unshift(generatingConversationId);
  }

  return ordered.map((id) => {
    const summary = byId.get(id);
    const title = summary?.title || (id === activeConversationId && activeConversationTitle ? activeConversationTitle : "Nuova chat");
    const generating = Boolean(summary?.generating) || generatingConversationId === id;
    return { id, title, generating };
  });
}
