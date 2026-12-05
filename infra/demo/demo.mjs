/* global process, console, URL */
// Sprint 03.5 · Demo Universe — launcher dell'ambiente dimostrativo isolato.
//
//   node infra/demo/demo.mjs start   avvia il container demo, prepara (solo se vuota) e apre API + Vite demo
//   node infra/demo/demo.mjs reset   ripristina SOLO la demo (dati e allegati demo) e la ripopola
//   node infra/demo/demo.mjs check   verifica protezioni e conteggi, senza scrivere
//   node infra/demo/demo.mjs stop    ferma il container demo (i dati restano nel volume demo)
//
// Riusa infra/compose.yaml con un nome di progetto diverso (the-plan-demo): container, volume e porta sono
// separati da quelli personali. Non legge né modifica .env; il database personale non viene mai contattato.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const envFile = fileURLToPath(new URL("./demo.env", import.meta.url));
const apiDir = fileURLToPath(new URL("../../apps/api/", import.meta.url));
const webDir = fileURLToPath(new URL("../../apps/web/", import.meta.url));
const demo = parseEnv(readFileSync(envFile, "utf8"));
const project = "the-plan-demo";
const command = process.argv[2];

function fail(message) {
  console.error(`[demo] ${message}`);
  process.exit(1);
}

if (demo.THE_PLAN_ENV !== "demo" || demo.POSTGRES_DB !== "ThePlanDemo") fail("infra/demo/demo.env non descrive l'ambiente demo.");
if (!process.version.startsWith("v24.")) {
  fail(`serve Node 24 (trovato ${process.version}). In PowerShell: . .\\.local\\usa-node-24.22.3.ps1`);
}

// Only the demo values reach Compose, overriding anything with the same name in the shell.
const composeEnv = { ...process.env, ...demo };
const compose = (...args) => spawnSync("docker", ["compose", "-p", project, "--env-file", envFile, "-f", "infra/compose.yaml", ...args],
  { cwd: root, env: composeEnv, stdio: "inherit" });
const tsx = (script, ...args) => spawnSync(process.execPath, ["--import", "tsx", script, ...args], { cwd: apiDir, stdio: "inherit" });

function up() {
  console.log(`[demo] Avvio PostgreSQL demo (progetto Compose «${project}», 127.0.0.1:${demo.POSTGRES_PORT}, database ${demo.POSTGRES_DB}).`);
  const result = compose("up", "--detach", "--wait", "--wait-timeout", "90", "db");
  if (result.status !== 0) fail("container demo non avviato. Docker Desktop è acceso?");
}

function run(...args) {
  const result = tsx("scripts/demo/run.ts", ...args);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function start() {
  up();
  run("prepare");
  console.log(`[demo] API demo su http://127.0.0.1:${demo.API_PORT} · interfaccia demo su http://127.0.0.1:${demo.WEB_PORT}`);
  console.log("[demo] Ctrl+C ferma API e interfaccia demo; il database demo resta acceso (pnpm demo:stop per fermarlo).");
  const children = [
    spawn(process.execPath, ["--import", "tsx", "scripts/demo/api.ts"], { cwd: apiDir, stdio: "inherit" }),
    spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--bypass-lock"], {
      cwd: webDir, stdio: "inherit", env: { ...process.env, API_PORT: demo.API_PORT, WEB_PORT: demo.WEB_PORT },
    }),
  ];
  const stop = () => { for (const child of children) if (child.exitCode === null) child.kill(); };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  for (const child of children) child.on("exit", (code) => { if (code) { console.error("[demo] Un processo demo si è fermato: chiudo anche l'altro."); stop(); process.exitCode = code; } });
}

switch (command) {
  case "start": start(); break;
  case "reset": up(); run("reset"); console.log("[demo] Demo ripristinata. Se API e interfaccia demo erano aperte, ricarica la pagina."); break;
  case "check": up(); run("check"); break;
  case "stop": compose("stop", "db"); break;
  default: fail("uso: node infra/demo/demo.mjs <start|reset|check|stop>");
}
