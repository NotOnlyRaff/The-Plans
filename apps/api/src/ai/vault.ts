import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Sprint 05.1 · vault delle credenziali AI.
 * Token OAuth, chiavi API e ID token vengono cifrati con DPAPI dell'utente Windows corrente e salvati fuori dal repository
 * (%APPDATA%\ThePlan\secrets). Nessun segreto passa da PostgreSQL, dal browser, dai log o dai messaggi di errore.
 */
export interface SecretVault {
  readonly kind: "dpapi" | "memory" | "disabled";
  read<T>(id: string): Promise<T | null>;
  write(id: string, value: unknown): Promise<void>;
  remove(id: string): Promise<void>;
  /** ext_agent_host_id stabile per installazione (non è un segreto, ma vive accanto alla registrazione). */
  hostId(): Promise<string>;
}

export class VaultUnavailable extends Error {
  constructor(message = "Il vault delle credenziali non è disponibile in questo ambiente.") { super(message); }
}

const repoRoot = resolve(fileURLToPath(new URL("../../../../", import.meta.url)));
const idPattern = /^[a-z0-9-]{1,64}$/u;

function assertId(id: string) {
  if (!idPattern.test(id)) throw new VaultUnavailable("Identificatore del vault non valido.");
}

export function defaultSecretsDir() {
  if (process.env.THE_PLAN_SECRETS_DIR) return resolve(process.env.THE_PLAN_SECRETS_DIR);
  const appData = process.env.APPDATA;
  if (!appData) throw new VaultUnavailable("APPDATA non è impostata: impossibile individuare la cartella dei segreti.");
  return join(appData, "ThePlan", "secrets");
}

/** La cartella dei segreti non può trovarsi dentro il repository. */
export function assertOutsideRepo(dir: string) {
  const target = resolve(dir).toLowerCase() + sep;
  if (target.startsWith(repoRoot.toLowerCase() + sep) || target === repoRoot.toLowerCase() + sep) {
    throw new VaultUnavailable("La cartella dei segreti deve stare fuori dal repository.");
  }
}

// Entropia applicativa: un altro programma dello stesso utente deve conoscerla per decifrare con DPAPI.
const entropy = "VGhlUGxhbi5BSS5WYXVsdC52MQ=="; // "ThePlan.AI.Vault.v1"

function dpapiScript(operation: "Protect" | "Unprotect") {
  return [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$data = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$entropy = [Convert]::FromBase64String('${entropy}')`,
    `$out = [System.Security.Cryptography.ProtectedData]::${operation}($data, $entropy, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)`,
    "[Console]::Out.Write([Convert]::ToBase64String($out))",
  ].join("; ");
}

/** Esegue DPAPI tramite Windows PowerShell; i dati transitano solo su stdin/stdout del processo figlio. */
export function runDpapi(operation: "Protect" | "Unprotect", input: Buffer): Promise<Buffer> {
  if (process.platform !== "win32") return Promise.reject(new VaultUnavailable("DPAPI è disponibile solo su Windows."));
  const encoded = Buffer.from(dpapiScript(operation), "utf16le").toString("base64");
  return new Promise((resolvePromise, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
      windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    // stderr viene scartato: potrebbe contenere frammenti dei dati in caso di errore.
    child.stderr.resume();
    child.on("error", () => reject(new VaultUnavailable("Impossibile avviare DPAPI (powershell.exe).")));
    child.on("close", (code) => {
      if (code !== 0) return reject(new VaultUnavailable(`Operazione DPAPI ${operation === "Protect" ? "di cifratura" : "di decifratura"} non riuscita.`));
      try { resolvePromise(Buffer.from(Buffer.concat(chunks).toString("utf8").trim(), "base64")); } catch { reject(new VaultUnavailable()); }
    });
    child.stdin.end(input.toString("base64"));
  });
}

type Crypter = { protect(data: Buffer): Promise<Buffer>; unprotect(data: Buffer): Promise<Buffer> };

const dpapi: Crypter = { protect: (data) => runDpapi("Protect", data), unprotect: (data) => runDpapi("Unprotect", data) };

/** Vault su file: un file cifrato per connessione, scrittura atomica (file temporaneo + rename). */
export class FileVault implements SecretVault {
  readonly kind = "dpapi" as const;
  private cache = new Map<string, unknown>();
  private queue = new Map<string, Promise<unknown>>();

  constructor(private readonly dir = defaultSecretsDir(), private readonly crypter: Crypter = dpapi) {
    assertOutsideRepo(dir);
  }

  /** Serializza le operazioni sullo stesso file: niente scritture concorrenti sullo stesso record. */
  private serial<T>(id: string, action: () => Promise<T>): Promise<T> {
    const previous = this.queue.get(id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(action);
    this.queue.set(id, next);
    return next;
  }

  private file(id: string) { assertId(id); return join(this.dir, `${id}.dpapi`); }

  read<T>(id: string): Promise<T | null> {
    return this.serial(id, async () => {
      if (this.cache.has(id)) return structuredClone(this.cache.get(id)) as T;
      let raw: Buffer;
      try { raw = await readFile(this.file(id)); } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new VaultUnavailable("Lettura del vault non riuscita.");
      }
      const plain = await this.crypter.unprotect(raw);
      const value = JSON.parse(plain.toString("utf8")) as T;
      this.cache.set(id, value);
      return structuredClone(value);
    });
  }

  write(id: string, value: unknown): Promise<void> {
    return this.serial(id, async () => {
      await mkdir(this.dir, { recursive: true });
      const encrypted = await this.crypter.protect(Buffer.from(JSON.stringify(value), "utf8"));
      const target = this.file(id);
      const temp = `${target}.${randomUUID()}.tmp`;
      await writeFile(temp, encrypted, { mode: 0o600 });
      try { await rename(temp, target); } catch (error) { await rm(temp, { force: true }); throw error; }
      this.cache.set(id, structuredClone(value));
    });
  }

  remove(id: string): Promise<void> {
    return this.serial(id, async () => {
      this.cache.delete(id);
      await rm(this.file(id), { force: true });
    });
  }

  async hostId(): Promise<string> {
    const file = join(this.dir, "installation.json");
    try {
      const parsed = JSON.parse(await readFile(file, "utf8")) as { extAgentHostId?: string };
      if (parsed.extAgentHostId?.startsWith("urn:uuid:")) return parsed.extAgentHostId;
    } catch { /* primo avvio */ }
    await mkdir(this.dir, { recursive: true });
    const id = `urn:uuid:${randomUUID()}`;
    await writeFile(file, JSON.stringify({ extAgentHostId: id, createdAt: new Date().toISOString() }), { flag: "wx" }).catch(async () => undefined);
    const stored = JSON.parse(await readFile(file, "utf8")) as { extAgentHostId: string };
    return stored.extAgentHostId;
  }
}

/** Solo per i test: stessi contratti del vault reale, in memoria. */
export class MemoryVault implements SecretVault {
  readonly kind = "memory" as const;
  readonly data = new Map<string, string>();
  private readonly host = `urn:uuid:${randomUUID()}`;
  async read<T>(id: string) { assertId(id); const raw = this.data.get(id); return raw ? JSON.parse(raw) as T : null; }
  async write(id: string, value: unknown) { assertId(id); this.data.set(id, JSON.stringify(value)); }
  async remove(id: string) { this.data.delete(id); }
  async hostId() { return this.host; }
}

/** Demo Universe: il vault non viene mai aperto. */
export class DisabledVault implements SecretVault {
  readonly kind = "disabled" as const;
  async read<T>(): Promise<T | null> { throw new VaultUnavailable(); }
  async write(): Promise<void> { throw new VaultUnavailable(); }
  async remove(): Promise<void> { throw new VaultUnavailable(); }
  async hostId(): Promise<string> { throw new VaultUnavailable(); }
}
