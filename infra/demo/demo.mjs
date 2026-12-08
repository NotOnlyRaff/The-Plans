/* global process */
// Sprint 03.5 + HOTFIX INFRA-01 · Demo Universe launcher delegato al sistema unificato (infra/cli.mjs).
import { runModeCommand } from "../cli.mjs";

await runModeCommand("demo", process.argv[2]);
