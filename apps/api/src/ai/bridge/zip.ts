import { inflateRawSync } from "node:zlib";

/**
 * Sprint 05.5 · lettore ZIP minimale e difensivo (nessuna dipendenza): directory centrale, solo metodi stored/deflate,
 * nessuno ZIP64 né cifratura. Limiti su numero di voci, dimensioni dichiarate e reali, rapporto di compressione e tempo.
 * I nomi con percorsi assoluti, `..` o unità vengono rifiutati; nulla viene scritto su disco.
 */
export interface ZipLimits {
  maxEntries: number;
  maxUncompressedBytes: number;
  maxEntryBytes: number;
  maxCompressionRatio: number;
  maxMs: number;
}

export class ZipError extends Error {}

export interface ZipEntry { name: string; method: number; compressedSize: number; size: number; offset: number; encrypted: boolean }

export function safeEntryName(name: string) {
  if (!name || name.length > 512 || name.includes("\0")) return false;
  if (name.startsWith("/") || name.startsWith("\\") || /^[A-Za-z]:/u.test(name)) return false;
  return !name.split(/[\\/]/u).some((part) => part === "..");
}

export function listZip(buffer: Buffer, limits: ZipLimits): ZipEntry[] {
  const started = Date.now();
  if (buffer.length < 22) throw new ZipError("Archivio troppo piccolo o non ZIP.");
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65_557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipError("Archivio ZIP non valido (fine della directory assente).");
  const total = buffer.readUInt16LE(eocd + 10);
  const cdSize = buffer.readUInt32LE(eocd + 12);
  const cdOffset = buffer.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ZipError("Archivi ZIP64 non supportati.");
  if (total > limits.maxEntries) throw new ZipError(`Troppe voci nell'archivio (${total}, massimo ${limits.maxEntries}).`);
  if (cdOffset + cdSize > buffer.length) throw new ZipError("Directory centrale fuori dall'archivio.");
  const entries: ZipEntry[] = [];
  let declared = 0;
  let cursor = cdOffset;
  for (let index = 0; index < total; index++) {
    if (Date.now() - started > limits.maxMs) throw new ZipError("Tempo massimo di analisi superato.");
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new ZipError("Voce della directory centrale non valida.");
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const size = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const offset = buffer.readUInt32LE(cursor + 42);
    if (cursor + 46 + nameLength > buffer.length) throw new ZipError("Nome di voce fuori dall'archivio.");
    const name = buffer.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    cursor += 46 + nameLength + extraLength + commentLength;
    if (!safeEntryName(name)) throw new ZipError(`Percorso non sicuro nell'archivio: ${name.slice(0, 80)}`);
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) throw new ZipError("Archivi ZIP64 non supportati.");
    declared += size;
    if (declared > limits.maxUncompressedBytes) throw new ZipError("Contenuto decompresso dichiarato oltre il limite.");
    if (size > limits.maxEntryBytes) throw new ZipError(`Voce troppo grande: ${name.slice(0, 80)}`);
    if (compressedSize > 0 && size / compressedSize > limits.maxCompressionRatio) throw new ZipError(`Rapporto di compressione sospetto: ${name.slice(0, 80)}`);
    entries.push({ name, method, compressedSize, size, offset, encrypted: (flags & 1) === 1 });
  }
  return entries;
}

export function readZipEntry(buffer: Buffer, entry: ZipEntry, limits: ZipLimits): Buffer {
  if (entry.encrypted) throw new ZipError("Voci cifrate non supportate.");
  if (entry.offset + 30 > buffer.length || buffer.readUInt32LE(entry.offset) !== 0x04034b50) throw new ZipError("Intestazione locale non valida.");
  const start = entry.offset + 30 + buffer.readUInt16LE(entry.offset + 26) + buffer.readUInt16LE(entry.offset + 28);
  const end = start + entry.compressedSize;
  if (end > buffer.length) throw new ZipError("Dati della voce fuori dall'archivio.");
  const data = buffer.subarray(start, end);
  let output: Buffer;
  if (entry.method === 0) output = Buffer.from(data);
  else if (entry.method === 8) {
    try { output = inflateRawSync(data, { maxOutputLength: Math.min(entry.size, limits.maxEntryBytes) || 1 }); }
    catch { throw new ZipError(`Decompressione rifiutata (dimensione reale oltre quella dichiarata o dati corrotti): ${entry.name.slice(0, 80)}`); }
  } else throw new ZipError(`Metodo di compressione non supportato (${entry.method}).`);
  if (output.length !== entry.size) throw new ZipError("Dimensione decompressa diversa da quella dichiarata.");
  return output;
}
