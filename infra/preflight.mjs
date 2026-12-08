/* global AbortController, clearTimeout, fetch, process, setTimeout */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export function checkNodeAndDeps(root) {
  const issues = [];
  const warnings = [];
  if (!process.version.startsWith("v24.")) {
    const helper = resolve(root, ".local/usa-node-24.22.3.ps1");
    const hint = existsSync(helper) ? " In PowerShell esegui: . .\\.local\\usa-node-24.22.3.ps1" : "";
    warnings.push(`Versione Node.js consigliata 24.x (trovata ${process.version}).${hint}`);
  }

  const requiredPaths = [
    resolve(root, "node_modules"),
    resolve(root, "apps/api/node_modules/pg"),
    resolve(root, "apps/api/node_modules/tsx"),
    resolve(root, "apps/web/node_modules/vite/bin/vite.js"),
  ];
  const missing = requiredPaths.filter((p) => !existsSync(p));
  if (missing.length > 0) {
    issues.push("Dipendenze mancanti nel workspace. Esegui: pnpm install --frozen-lockfile");
  }

  return { ok: issues.length === 0, issues, warnings };
}

export function isPortOpen(port, host = "127.0.0.1", timeoutMs = 450) {
  return new Promise((resolvePromise) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolvePromise(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

export function findWindowsPortOwner(port) {
  if (process.platform !== "win32") return null;
  const res = spawnSync(
    "powershell",
    ["-NoProfile", "-Command", `(Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`],
    { encoding: "utf8", windowsHide: true },
  );
  const pid = Number(res.stdout?.trim());
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

export async function probeHttpJson(url, timeoutMs = 1_500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    const body = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, body };
  } catch {
    return { ok: false, status: 0, body: null };
  } finally {
    clearTimeout(timer);
  }
}

export function checkDockerStatus(root) {
  const cli = spawnSync("docker", ["--version"], { cwd: root, encoding: "utf8", windowsHide: true });
  if (cli.status !== 0) {
    return { available: false, reason: "Docker CLI non trovato nel PATH. Installa o avvia Docker Desktop." };
  }
  const info = spawnSync("docker", ["info", "--format", "{{.ServerVersion}}"], { cwd: root, encoding: "utf8", windowsHide: true });
  if (info.status !== 0) {
    const detail = (info.stderr || info.stdout || "").trim();
    const hint = /dockerDesktopLinuxEngine|pipe|daemon/i.test(detail)
      ? "Docker Desktop non è avviato o i container Linux non sono attivi. Apri Docker Desktop, seleziona container Linux e riprova."
      : "Docker non risponde. Verifica che Docker Desktop sia aperto e in esecuzione.";
    return { available: false, reason: hint };
  }
  return { available: true, version: info.stdout.trim() };
}

export async function waitForCondition(check, options = {}) {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const intervalMs = options.intervalMs ?? 350;
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await check();
    if (last?.ok) return last;
    await delay(intervalMs);
  }
  return last ?? { ok: false };
}

export function describePortConflict(label, port) {
  const pid = findWindowsPortOwner(port);
  const pidSuffix = pid ? ` (PID ${pid})` : "";
  return `La porta ${label} (${port}) è già occupata${pidSuffix}. Chiudi l'istanza precedente o cambia porta prima di avviare.`;
}

export function runInfraCheckScript(root, mode, connect = true) {
  const apiDir = resolve(root, "apps/api");
  const args = ["--import", "tsx", "scripts/infra-check.ts", mode, ...(connect ? [] : ["--no-connect"])];
  const res = spawnSync(process.execPath, args, { cwd: apiDir, encoding: "utf8", windowsHide: true });
  if (res.status !== 0 && !res.stdout?.trim()) {
    throw new Error((res.stderr || "Impossibile eseguire la verifica infrastrutturale.").trim());
  }
  const lines = res.stdout.trim().split(/\r?\n/u);
  return JSON.parse(lines.at(-1));
}
