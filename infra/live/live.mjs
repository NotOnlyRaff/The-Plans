/* global process, console, URL */
// Sprint 05.8 · launcher dell'ambiente isolato per il collaudo live con provider reali (Sign in with ChatGPT).
//
//   node infra/live/live.mjs start   avvia il container di prova, prepara il database (solo se vuoto) e apre API + Vite
//   node infra/live/live.mjs check   verifica protezioni e conteggi, senza scrivere
//   node infra/live/live.mjs stop    ferma il container di prova (i dati restano nel volume di prova)
//
// Container, volume, porte, vault e allegati sono separati dal personale e dalla demo. Nessuna richiesta a OpenAI parte
// da qui: il collegamento dell'account e ogni messaggio li fa il proprietario dall'interfaccia.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const envFile = fileURLToPath(new URL("./live.env", import.meta.url));
const apiDir = fileURLToPath(new URL("../../apps/api/", import.meta.url));
const webDir = fileURLToPath(new URL("../../apps/web/", import.meta.url));
const live = parseEnv(readFileSync(envFile, "utf8"));
const project = "the-plan-live";
const command = process.argv[2];

function fail(message) {
  console.error(`[live] ${message}`);
  process.exit(1);
}

if (live.THE_PLAN_ENV !== "live" || live.POSTGRES_DB !== "ThePlanLive") fail("infra/live/live.env non descrive l'ambiente di collaudo live.");
if (!process.version.startsWith("v24.")) fail(`serve Node 24 (trovato ${process.version}). In PowerShell: . .\\.local\\usa-node-24.22.3.ps1`);

const composeEnv = { ...process.env, ...live };
const compose = (...args) => spawnSync("docker", ["compose", "-p", project, "--env-file", envFile, "-f", "infra/compose.yaml", ...args],
  { cwd: root, env: composeEnv, stdio: "inherit" });
const tsx = (script, ...args) => spawnSync(process.execPath, ["--import", "tsx", script, ...args], { cwd: apiDir, stdio: "inherit" });

function up() {
  console.log(`[live] Avvio PostgreSQL di prova (progetto Compose «${project}», 127.0.0.1:${live.POSTGRES_PORT}, database ${live.POSTGRES_DB}).`);
  if (compose("up", "--detach", "--wait", "--wait-timeout", "90", "db").status !== 0) fail("container di prova non avviato. Docker Desktop è acceso?");
}

function run(...args) {
  const result = tsx("scripts/live/run.ts", ...args);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function start() {
  up();
  run("prepare");
  console.log(`[live] API su http://127.0.0.1:${live.API_PORT} · interfaccia su http://127.0.0.1:${live.WEB_PORT}`);
  console.log("[live] Provider reali disponibili SOLO dopo il tuo login. Ctrl+C ferma API e interfaccia; il database resta acceso.");
  const children = [
    spawn(process.execPath, ["--import", "tsx", "scripts/live/api.ts"], { cwd: apiDir, stdio: "inherit" }),
    spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--bypass-lock"], {
      cwd: webDir, stdio: "inherit", env: { ...process.env, API_PORT: live.API_PORT, WEB_PORT: live.WEB_PORT },
    }),
  ];
  const stop = () => { for (const child of children) if (child.exitCode === null) child.kill(); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  for (const child of children) child.on("exit", (code) => { if (code) { console.error("[live] Un processo si è fermato: chiudo anche l'altro."); stop(); process.exitCode = code; } });
}

switch (command) {
  case "start": start(); break;
  case "check": up(); run("check"); break;
  case "stop": compose("stop", "db"); break;
  default: fail("uso: node infra/live/live.mjs <start|check|stop>");
}
