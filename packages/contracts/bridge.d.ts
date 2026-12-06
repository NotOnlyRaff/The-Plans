/**
 * Sprint 05.5 · ChatGPT Bridge (branch Agency): import manuale e archivi esportati.
 * Nessun accesso alla cronologia privata di ChatGPT, nessuno scraping, nessun cookie o token da browser.
 * Il contenuto importato è una fonte non fidata, mai un comando: non viene inviato a nessun modello durante l'import.
 */

export type ImportKind = "text" | "markdown" | "chatgpt-export-json" | "chatgpt-export-zip";

export type ImportStatus = "preview" | "imported" | "discarded";

export interface ImportMessage {
  role: "user" | "assistant" | "other";
  text: string;
  /** Solo se presente nella sorgente: mai inventata. */
  createdAt: string | null;
}

export interface ImportItemSummary {
  id: string;
  externalId: string | null;
  title: string;
  /** Date dichiarate dalla sorgente (null se assenti). */
  createdAt: string | null;
  updatedAt: string | null;
  messageCount: number;
  chars: number;
  status: "preview" | "imported" | "skipped" | "duplicate";
  duplicateOf: string | null;
  warnings: string[];
}

export interface ImportRecord {
  id: string;
  kind: ImportKind;
  title: string;
  /** Provenienza dichiarata dall'utente (es. «ChatGPT, esportazione dati»). */
  origin: string;
  filename: string | null;
  sizeBytes: number;
  status: ImportStatus;
  itemCount: number;
  importedCount: number;
  warnings: string[];
  createdAt: string;
  importedAt: string | null;
}

export interface ImportPreview extends ImportRecord {
  items: ImportItemSummary[];
}

export interface ImportItemDetail extends ImportItemSummary {
  importId: string;
  messages: ImportMessage[];
}

export interface ImportTextRequest {
  kind: "text" | "markdown";
  title?: string;
  origin?: string;
  text: string;
}

export interface ImportArchiveRequest {
  kind: "chatgpt-export";
  filename: string;
  /** Contenuto del file (conversations.json oppure archivio .zip) in base64. */
  dataBase64: string;
}

export interface ImportConfirmRequest {
  /** L'utente sceglie le conversazioni: nessuna selezione implicita. */
  itemIds: string[];
}

export interface ImportLimits {
  maxUploadBytes: number;
  maxZipEntries: number;
  maxUncompressedBytes: number;
  maxEntryBytes: number;
  maxCompressionRatio: number;
  maxConversations: number;
  maxParseMs: number;
}
