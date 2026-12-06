import type { ImportLimits, ImportMessage } from "@the-plan/contracts/bridge";
import { listZip, readZipEntry, ZipError } from "./zip.js";

/**
 * Sprint 05.5 · parser difensivi per testo, Markdown ed esportazioni dati di ChatGPT (conversations.json, anche in ZIP).
 * Nessuna data o autore inventati; strutture non supportate segnalate; credenziali trovate nel contenuto rimosse.
 */
export const importLimits: ImportLimits = {
  maxUploadBytes: 25 * 1024 * 1024,
  maxZipEntries: 5_000,
  maxUncompressedBytes: 300 * 1024 * 1024,
  maxEntryBytes: 150 * 1024 * 1024,
  maxCompressionRatio: 200,
  maxConversations: 5_000,
  maxParseMs: 20_000,
};

export const maxItemChars = 1_000_000;

export interface ParsedItem {
  externalId: string | null;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  messages: ImportMessage[];
  warnings: string[];
}

export class ImportError extends Error {}

const secretPatterns: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gu,
  /\bsk-(?:proj-|admin-|svcacct-)?[A-Za-z0-9_-]{16,}/gu,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gu,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/gu,
  /\bAKIA[0-9A-Z]{16}\b/gu,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/gu,
  /\b(password|passwd|pwd|parola d'ordine|api[_ -]?key|secret|client[_ -]?secret|token)\s*[:=]\s*\S+/giu,
];

/** Rimuove le credenziali riconoscibili: mai importate, mai inviate a un modello. */
export function redactSecrets(text: string) {
  let count = 0;
  let out = text;
  for (const pattern of secretPatterns) out = out.replace(pattern, () => { count++; return "[credenziale rimossa]"; });
  return { text: out, count };
}

function isoFromEpoch(value: unknown): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const ms = value > 1e12 ? value : value * 1000;
  const date = new Date(ms);
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() >= 2000 && date.getUTCFullYear() <= 2100 ? date.toISOString() : null;
}

function cleanTitle(value: unknown, fallback: string) {
  const text = typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
  return (text || fallback).slice(0, 200);
}

function finish(item: ParsedItem): ParsedItem {
  let redacted = 0;
  let chars = 0;
  const messages: ImportMessage[] = [];
  for (const message of item.messages) {
    const { text, count } = redactSecrets(message.text);
    redacted += count;
    if (chars + text.length > maxItemChars) { item.warnings.push("Contenuto troncato oltre 1.000.000 di caratteri."); break; }
    chars += text.length;
    messages.push({ ...message, text });
  }
  if (redacted) item.warnings.push(`${redacted} possibili credenziali rimosse dal contenuto.`);
  const title = redactSecrets(item.title).text;
  return { ...item, title, messages };
}

export function parsePlainText(kind: "text" | "markdown", text: string, title?: string): ParsedItem[] {
  if (!text.trim()) throw new ImportError("Il testo è vuoto.");
  const heading = kind === "markdown" ? /^#{1,6}\s+(.+)$/mu.exec(text)?.[1] : undefined;
  const firstLine = text.trim().split(/\r?\n/u)[0];
  return [finish({ externalId: null, title: cleanTitle(title ?? heading ?? firstLine, "Testo importato"), createdAt: null, updatedAt: null, messages: [{ role: "other", text: text.replace(/\r\n?/gu, "\n"), createdAt: null }], warnings: [] })];
}

type Node = { id?: unknown; parent?: unknown; children?: unknown; message?: Record<string, unknown> | null };

function messageText(message: Record<string, unknown>, warnings: Set<string>): string | null {
  const content = message.content as Record<string, unknown> | undefined;
  if (!content || typeof content !== "object") return null;
  const type = content.content_type;
  if (type === "text" || type === "multimodal_text") {
    const parts = Array.isArray(content.parts) ? content.parts : [];
    const texts = parts.map((part) => typeof part === "string" ? part : (warnings.add("Contenuti non testuali omessi."), "[contenuto non testuale omesso]"));
    const text = texts.join("\n").trim();
    return text || null;
  }
  if (type === "code" && typeof content.text === "string") return content.text;
  if (typeof type === "string") warnings.add(`Struttura non supportata ignorata: ${type.slice(0, 40)}.`);
  return null;
}

/** Una conversazione dell'esportazione ufficiale: ramo attivo (current_node → radice), solo ruoli utente e assistente. */
export function parseConversation(raw: unknown, index: number): ParsedItem {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ImportError(`Conversazione ${index + 1}: formato non riconosciuto.`);
  const value = raw as Record<string, unknown>;
  const warnings = new Set<string>();
  const mapping = value.mapping && typeof value.mapping === "object" ? value.mapping as Record<string, Node> : null;
  if (!mapping) throw new ImportError(`Conversazione ${index + 1}: messaggi assenti.`);
  let chain: Node[] = [];
  const current = typeof value.current_node === "string" ? mapping[value.current_node] : undefined;
  if (current) {
    const seen = new Set<string>();
    let node: Node | undefined = current;
    while (node && chain.length < 100_000) {
      const id = typeof node.id === "string" ? node.id : "";
      if (seen.has(id)) { warnings.add("Ciclo nella struttura dei messaggi interrotto."); break; }
      seen.add(id);
      chain.push(node);
      node = typeof node.parent === "string" ? mapping[node.parent] : undefined;
    }
    chain.reverse();
  } else {
    warnings.add("Ramo attivo non indicato: messaggi ordinati per data.");
    chain = Object.values(mapping).filter((node) => node && typeof node === "object").sort((a, b) =>
      Number((a.message as Record<string, unknown> | null)?.create_time ?? Infinity) - Number((b.message as Record<string, unknown> | null)?.create_time ?? Infinity));
  }
  const messages: ImportMessage[] = [];
  let missing = 0;
  for (const node of chain) {
    const message = node.message;
    if (!message || typeof message !== "object") { if (node.parent !== null && node.parent !== undefined) missing++; continue; }
    const metadata = message.metadata as Record<string, unknown> | undefined;
    if (metadata?.is_visually_hidden_from_conversation === true) continue;
    const role = (message.author as Record<string, unknown> | undefined)?.role;
    if (role !== "user" && role !== "assistant") continue;
    const text = messageText(message, warnings);
    if (text === null) continue;
    messages.push({ role, text, createdAt: isoFromEpoch(message.create_time) });
  }
  if (missing) warnings.add(`${missing} nodi senza messaggio.`);
  if (!messages.length) warnings.add("Nessun messaggio testuale utente/assistente.");
  return finish({
    externalId: typeof value.id === "string" ? value.id.slice(0, 120) : typeof value.conversation_id === "string" ? value.conversation_id.slice(0, 120) : null,
    title: cleanTitle(value.title, `Conversazione ${index + 1}`),
    createdAt: isoFromEpoch(value.create_time), updatedAt: isoFromEpoch(value.update_time),
    messages, warnings: [...warnings],
  });
}

/** conversations.json (array) oppure archivio ZIP che lo contiene. Errori parziali: le conversazioni valide restano importabili. */
export function parseChatGptExport(data: Buffer, filename: string): { kind: "chatgpt-export-json" | "chatgpt-export-zip"; items: ParsedItem[]; warnings: string[] } {
  const started = Date.now();
  const warnings: string[] = [];
  let json: Buffer;
  let kind: "chatgpt-export-json" | "chatgpt-export-zip" = "chatgpt-export-json";
  if (data.length >= 4 && data.readUInt32LE(0) === 0x04034b50) {
    kind = "chatgpt-export-zip";
    const limits = { maxEntries: importLimits.maxZipEntries, maxUncompressedBytes: importLimits.maxUncompressedBytes, maxEntryBytes: importLimits.maxEntryBytes, maxCompressionRatio: importLimits.maxCompressionRatio, maxMs: importLimits.maxParseMs };
    try {
      const entries = listZip(data, limits);
      const entry = entries.find((item) => item.name === "conversations.json") ?? entries.find((item) => /(^|\/)conversations\.json$/u.test(item.name));
      if (!entry) throw new ImportError("L'archivio non contiene conversations.json.");
      const ignored = entries.length - 1;
      if (ignored) warnings.push(`${ignored} altri file dell'archivio ignorati (solo conversations.json viene letto).`);
      json = readZipEntry(data, entry, limits);
    } catch (error) {
      if (error instanceof ZipError) throw new ImportError(error.message);
      throw error;
    }
  } else json = data;
  let parsed: unknown;
  try { parsed = JSON.parse(json.toString("utf8")); } catch { throw new ImportError(`${filename.slice(0, 80)}: JSON non valido.`); }
  if (!Array.isArray(parsed)) throw new ImportError("Formato non riconosciuto: atteso l'elenco delle conversazioni dell'esportazione ChatGPT.");
  if (parsed.length > importLimits.maxConversations) throw new ImportError(`Troppe conversazioni (${parsed.length}, massimo ${importLimits.maxConversations}).`);
  const items: ParsedItem[] = [];
  parsed.forEach((raw, index) => {
    if (Date.now() - started > importLimits.maxParseMs) { if (!warnings.includes("timeout")) warnings.push("Tempo massimo di analisi superato: conversazioni restanti ignorate."); return; }
    try { items.push(parseConversation(raw, index)); }
    catch (error) { warnings.push(error instanceof Error ? error.message : `Conversazione ${index + 1} non leggibile.`); }
  });
  if (!items.length) throw new ImportError("Nessuna conversazione leggibile nel file.");
  return { kind, items, warnings };
}
