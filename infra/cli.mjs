/* global console, fetch, process, URL */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import {
  checkDockerStatus,
  checkNodeAndDeps,
  describePortConflict,
  isPortOpen,
  probeHttpJson,
  runInfraCheckScript,
  waitForCondition,
} from "./preflight.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const apiDir = resolve(root, "apps/api");
const webDir = resolve(root, "apps/web");

const MODE_CONFIG = {
  personal: {
    label: "Personale (Dev)",
    project: "the-plan",
    envFile: resolve(root, ".env"),
  },
  demo: {
    label: "Demo Universe",
    project: "the-plan-demo",
    envFile: resolve(root, "infra/demo/demo.env"),
  },
  live: {
    label: "Collaudo Live",
    project: "the-plan-live",
    envFile: resolve(root, "infra/live/live.env"),
  },
};

function fail(prefix, message) {
  console.error(`[${prefix}] ${message}`);
  process.exit(1);
}

function buildCleanChildEnv(mode, target) {
  const clean = { ...process.env };
  // Never leak overrides from another environment or shell session into spawned API/Vite children.
  for (const key of [
    "THE_PLAN_ENV",
    "DATABASE_URL",
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_PORT",
    "API_PORT",
    "WEB_PORT",
    "PLAN_ATTACHMENT_DIR",
    "THE_PLAN_SECRETS_DIR",
    "THE_PLAN_AI_MOCK",
  ]) {
    delete clean[key];
  }

  if (mode === "personal") {
    const fileEnv = parseEnv(readFileSync(MODE_CONFIG.personal.envFile, "utf8"));
    Object.assign(clean, fileEnv, { THE_PLAN_ENV: "personal" });
    return clean;
  }

  const fileEnv = parseEnv(readFileSync(MODE_CONFIG[mode].envFile, "utf8"));
  Object.assign(clean, fileEnv);
  if (mode === "demo") {
    clean.PLAN_ATTACHMENT_DIR = resolve(root, ".local/demo/attachments");
  } else if (mode === "live") {
    clean.PLAN_ATTACHMENT_DIR = resolve(root, ".local/live/attachments");
    if (process.env.APPDATA) clean.THE_PLAN_SECRETS_DIR = resolve(process.env.APPDATA, "ThePlan", "live-secrets");
  }
  clean.API_PORT = String(target.apiPort);
  clean.WEB_PORT = String(target.webPort);
  return clean;
}

function compose(mode, args) {
  const cfg = MODE_CONFIG[mode];
  const fileEnv = existsSync(cfg.envFile) ? parseEnv(readFileSync(cfg.envFile, "utf8")) : {};
  const composeEnv = { ...process.env, ...fileEnv };
  return spawnSync(
    "docker",
    ["compose", "-p", cfg.project, "--env-file", cfg.envFile, "-f", "infra/compose.yaml", ...args],
    { cwd: root, env: composeEnv, stdio: "inherit" },
  );
}

function runModeScript(mode, subcommand) {
  const script = mode === "demo" ? "scripts/demo/run.ts" : "scripts/live/run.ts";
  const res = spawnSync(process.execPath, ["--import", "tsx", script, subcommand], { cwd: apiDir, stdio: "inherit" });
  if (res.status !== 0) process.exit(res.status ?? 1);
}

async function ensurePostgreSqlReady(mode, report) {
  const { target } = report;
  const dbOpen = await isPortOpen(target.port, target.host);

  if (!dbOpen) {
    if (!target.composeManaged) {
      fail(mode, `PostgreSQL non risponde su ${target.host}:${target.port} (${target.database}). Avvia il tuo servizio PostgreSQL e riprova.`);
    }
    const docker = checkDockerStatus(root);
    if (!docker.available) {
      fail(mode, `${docker.reason} (In alternativa usa PostgreSQL nativo impostando DATABASE_URL in .env).`);
    }
    console.log(`[${mode}] Avvio PostgreSQL Compose (${MODE_CONFIG[mode].project}, 127.0.0.1:${target.port}/${target.database})…`);
    const up = compose(mode, ["up", "--detach", "--wait", "--wait-timeout", "90", "db"]);
    if (up.status !== 0) {
      fail(mode, "Avvio del container PostgreSQL non riuscito. Verifica Docker Desktop e le porte locali.");
    }
  } else {
    console.log(`[${mode}] PostgreSQL già attivo su ${target.host}:${target.port}: riutilizzo l'istanza corrente.`);
  }

  // Never consider PostgreSQL ready just because the container/TCP port opened: verify real query + auth + identity.
  const readyCheck = await waitForCondition(async () => {
    const check = runInfraCheckScript(root, mode, true);
    if (check.database.state === "auth_failed" || check.database.state === "database_missing" || check.database.state === "env_mismatch" || check.database.state === "schema_incompatible") {
      return { ok: true, terminal: true, check };
    }
    if (check.database.reachable) {
      return { ok: true, terminal: false, check };
    }
    return { ok: false, check };
  }, { timeoutMs: 20_000, intervalMs: 500 });

  const latest = readyCheck.check;
  if (!latest?.database?.reachable || readyCheck.terminal) {
    if (latest?.database?.state === "migrations_required" && mode !== "personal") {
      return latest;
    }
    fail(mode, latest?.database?.message ?? "PostgreSQL non pronto per ricevere connessioni.");
  }
  return latest;
}

function killChildTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
  } else {
    child.kill("SIGTERM");
  }
}

export async function runDoctor(mode = "personal") {
  const cfg = MODE_CONFIG[mode];
  if (!cfg) fail("doctor", `Ambiente sconosciuto: ${mode}. Usa personal, demo o live.`);

  console.log(`\n=== THE PLAN · Diagnostica (${cfg.label}) ===`);
  const envCheck = checkNodeAndDeps(root);
  for (const w of envCheck.warnings) console.warn(`[avviso] ${w}`);
  if (!envCheck.ok) {
    for (const issue of envCheck.issues) console.error(`[errore] ${issue}`);
    process.exitCode = 1;
    return;
  }
  console.log(`[ok] Node ${process.version} e dipendenze workspace presenti.`);

  const report = runInfraCheckScript(root, mode, true);
  if (report.journal?.error) {
    console.error(`[errore] Journal migrazioni: ${report.journal.error}`);
    process.exitCode = 1;
    return;
  }
  console.log(`[ok] Journal migrazioni integro (${report.journal.count} voci, ultima: ${report.journal.latestTag}).`);

  if (report.inheritedConflicts.length > 0) {
    console.error("[errore] Conflitti con variabili di sessione ereditate:");
    for (const c of report.inheritedConflicts) console.error(`  - ${c}`);
    process.exitCode = 1;
    return;
  }

  if (report.configError) {
    console.error(`[errore] Configurazione: ${report.configError}`);
    process.exitCode = 1;
    return;
  }

  const t = report.target;
  console.log(`[ok] Destinazione configurata: ${t.host}:${t.port}/${t.database} (utente ${t.user}, fonte ${t.source}).`);
  console.log(`[info] Porte previste: API ${t.apiPort}, Web ${t.webPort}.`);

  const apiUp = await isPortOpen(t.apiPort);
  const webUp = await isPortOpen(t.webPort);
  if (apiUp) {
    const ready = await probeHttpJson(`http://127.0.0.1:${t.apiPort}/ready`);
    console.log(`[info] Porta API ${t.apiPort} occupata · /ready HTTP ${ready.status || "n/d"} (${ready.body?.state ?? ready.body?.status ?? "non THE PLAN"})`);
  } else {
    console.log(`[ok] Porta API ${t.apiPort} libera.`);
  }
  if (webUp) {
    console.log(`[info] Porta Web ${t.webPort} occupata.`);
  } else {
    console.log(`[ok] Porta Web ${t.webPort} libera.`);
  }

  if (t.composeManaged) {
    const docker = checkDockerStatus(root);
    console.log(docker.available ? `[ok] Docker Desktop disponibile (v${docker.version}).` : `[avviso] ${docker.reason}`);
  }

  if (report.database.state === "ready") {
    console.log(`[ok] PostgreSQL operativo e schema allineato (ambiente ${report.database.detectedEnvironment}).`);
  } else {
    console.error(`[attenzione] PostgreSQL (${report.database.state}): ${report.database.message}`);
    if (report.database.state === "migrations_required" && mode === "personal") {
      console.log("[suggerimento] Se stai aggiornando un database personale esistente, esegui prima un backup poi: pnpm db:migrate");
    }
    process.exitCode = 1;
  }
}

export async function startEnvironment(mode = "personal") {
  const cfg = MODE_CONFIG[mode];
  if (!cfg) fail("start", `Ambiente sconosciuto: ${mode}.`);

  if (mode !== "personal" && !process.version.startsWith("v24.")) {
    fail(mode, `serve Node 24 (trovato ${process.version}). In PowerShell: . .\\.local\\usa-node-24.22.3.ps1`);
  }

  const pre = checkNodeAndDeps(root);
  for (const w of pre.warnings) console.warn(`[${mode}] ${w}`);
  if (!pre.ok) fail(mode, pre.issues.join(" "));

  const initial = runInfraCheckScript(root, mode, false);
  if (initial.journal?.error) fail(mode, initial.journal.error);
  if (initial.inheritedConflicts.length > 0) {
    fail(mode, `Variabili di sessione in conflitto con .env:\n - ${initial.inheritedConflicts.join("\n - ")}`);
  }
  if (initial.configError) fail(mode, initial.configError);

  const { target } = initial;
  if (await isPortOpen(target.apiPort)) {
    const existing = await probeHttpJson(`http://127.0.0.1:${target.apiPort}/environment`);
    if (existing.ok && existing.body?.mode) {
      fail(mode, `Un'istanza API di THE PLAN (${existing.body.mode}) è già in ascolto sulla porta ${target.apiPort}. Chiudila prima di riavviare.`);
    }
    fail(mode, describePortConflict("API", target.apiPort));
  }
  if (await isPortOpen(target.webPort)) {
    fail(mode, describePortConflict("Web", target.webPort));
  }

  const dbReport = await ensurePostgreSqlReady(mode, initial);

  if (mode === "personal") {
    if (dbReport.database.state === "migrations_required") {
      fail(
        mode,
        `Database personale su ${target.host}:${target.port}/${target.database} non aggiornato (${dbReport.database.pendingMigrations} migrazioni pendenti). ` +
          `Per sicurezza le migrazioni personali non partono automaticamente: esegui un backup se hai già dati e poi lancia «pnpm db:migrate».`,
      );
    }
  } else {
    runModeScript(mode, "prepare");
  }

  const childEnv = buildCleanChildEnv(mode, target);
  const apiArgs = mode === "personal"
    ? ["--watch", "--import", "tsx", "src/server.ts"]
    : ["--import", "tsx", mode === "demo" ? "scripts/demo/api.ts" : "scripts/live/api.ts"];

  console.log(`[${mode}] Avvio API su http://127.0.0.1:${target.apiPort}…`);
  const apiChild = spawn(process.execPath, apiArgs, { cwd: apiDir, env: childEnv, stdio: "inherit" });
  let webChild = null;
  let shuttingDown = false;

  const stopAll = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    killChildTree(webChild);
    killChildTree(apiChild);
    if (exitCode !== 0) process.exitCode = exitCode;
  };
  process.once("SIGINT", () => stopAll(0));
  process.once("SIGTERM", () => stopAll(0));

  apiChild.once("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[${mode}] L'API si è arrestata (codice ${code ?? "segnale"}). Arresto il frontend.`);
      stopAll(code || 1);
    }
  });

  const apiReady = await waitForCondition(async () => {
    if (apiChild.exitCode !== null) return { ok: true, exited: true };
    const ready = await probeHttpJson(`http://127.0.0.1:${target.apiPort}/ready`, 1_500);
    return { ok: ready.ok && ready.body?.status === "ready", ready };
  }, { timeoutMs: 25_000, intervalMs: 400 });

  if (apiReady.exited || !apiReady.ok) {
    stopAll(1);
    fail(mode, `L'API non ha superato il controllo /ready su http://127.0.0.1:${target.apiPort}/ready (${apiReady.ready?.body?.message ?? "nessuna risposta"}).`);
  }

  console.log(`[${mode}] API pronta. Avvio interfaccia Vite su http://127.0.0.1:${target.webPort}…`);
  webChild = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--bypass-lock"], {
    cwd: webDir,
    env: childEnv,
    stdio: "inherit",
  });

  webChild.once("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[${mode}] Il frontend si è arrestato (codice ${code ?? "segnale"}). Arresto l'API.`);
      stopAll(code || 1);
    }
  });

  const webReady = await waitForCondition(async () => {
    if (webChild.exitCode !== null) return { ok: true, exited: true };
    try {
      const res = await fetch(`http://127.0.0.1:${target.webPort}/`, { cache: "no-store" });
      return { ok: res.ok };
    } catch {
      return { ok: false };
    }
  }, { timeoutMs: 20_000, intervalMs: 350 });

  if (webReady.exited || !webReady.ok) {
    stopAll(1);
    fail(mode, `Il frontend non risponde su http://127.0.0.1:${target.webPort}.`);
  }

  console.log(`\n==================================================`);
  console.log(`THE PLAN READY · ${cfg.label}`);
  console.log(`  Web:       http://127.0.0.1:${target.webPort}`);
  console.log(`  API:       http://127.0.0.1:${target.apiPort} (/health, /ready)`);
  console.log(`  Database:  ${target.host}:${target.port}/${target.database}`);
  console.log(`  Arresto:   Ctrl+C (il DB resta attivo finché non esegui stop)`);
  console.log(`==================================================\n`);
}

export async function runModeCommand(mode, command) {
  switch (command) {
    case "start":
      await startEnvironment(mode);
      break;
    case "doctor":
      await runDoctor(mode);
      break;
    case "check": {
      const initial = runInfraCheckScript(root, mode, false);
      if (initial.configError) fail(mode, initial.configError);
      await ensurePostgreSqlReady(mode, initial);
      runModeScript(mode, "check");
      break;
    }
    case "reset": {
      if (mode !== "demo") fail(mode, "Il reset è consentito solo per l'ambiente demo.");
      const initial = runInfraCheckScript(root, "demo", false);
      if (initial.configError) fail("demo", initial.configError);
      await ensurePostgreSqlReady("demo", initial);
      runModeScript("demo", "reset");
      console.log("[demo] Demo ripristinata. Se API e interfaccia erano aperte, ricarica la pagina.");
      break;
    }
    case "stop":
      compose(mode, ["stop", "db"]);
      break;
    default:
      fail(mode, "Comando non valido. Usa: <start|doctor|check|stop" + (mode === "demo" ? "|reset" : "") + ">");
  }
}

if (import.meta.url === `file://${process.argv[1]?.replaceAll("\\", "/")}` || process.argv[1]?.endsWith("cli.mjs")) {
  const [action, modeArg = "personal"] = process.argv.slice(2);
  if (action === "doctor") {
    await runDoctor(modeArg);
  } else if (action === "start") {
    await startEnvironment(modeArg);
  } else {
    fail("infra", "Uso: node infra/cli.mjs <start|doctor> [personal|demo|live]");
  }
}
