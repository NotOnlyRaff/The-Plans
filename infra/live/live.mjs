/* global process */
// Sprint 05.8 + HOTFIX INFRA-01 · Live test launcher delegato al sistema unificato (infra/cli.mjs).
import { runModeCommand } from "../cli.mjs";

await runModeCommand("live", process.argv[2]);
