import {defineConfig} from "vitest/config";
// Integration suites use one disposable audit database. Calendar/planning read its global constraints:
// run those files serially so a different suite cannot inject a temporary recurrence into a proposal.
export default defineConfig({test:{setupFiles:["./test/auditSetup.ts"],fileParallelism:!process.env.THE_PLAN_TEST_DATABASE_URL,testTimeout:process.env.THE_PLAN_TEST_DATABASE_URL?30_000:5_000}});
