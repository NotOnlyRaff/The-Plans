import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const localEnvPath = fileURLToPath(new URL("../../../.env", import.meta.url));

export function loadLocalEnv() {
  if (existsSync(localEnvPath)) {
    loadEnvFile(localEnvPath);
  }
}

export function readApiPort() {
  const port = Number(process.env.API_PORT || "3001");

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("API_PORT deve essere un numero intero tra 1 e 65535.");
  }

  return port;
}

export function readDatabaseUrl() {
  const { DATABASE_URL, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_PORT } =
    process.env;

  if (DATABASE_URL) {
    const url = URL.parse(DATABASE_URL);

    if (!url || !["postgresql:", "postgres:"].includes(url.protocol) || !url.hostname) {
      throw new Error("DATABASE_URL deve essere un URI PostgreSQL con un host.");
    }

    return DATABASE_URL;
  }

  if (!POSTGRES_PASSWORD) {
    throw new Error("Imposta POSTGRES_PASSWORD oppure DATABASE_URL in .env.");
  }

  const port = Number(POSTGRES_PORT || "5433");

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("POSTGRES_PORT deve essere un numero intero tra 1 e 65535.");
  }

  const user = encodeURIComponent(POSTGRES_USER || "theplan");
  const password = encodeURIComponent(POSTGRES_PASSWORD);
  const database = encodeURIComponent(POSTGRES_DB || "ThePlan");

  return `postgresql://${user}:${password}@127.0.0.1:${port}/${database}`;
}
