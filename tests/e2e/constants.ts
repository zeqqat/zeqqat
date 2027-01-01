import { join } from "node:path";

export const E2E_PORT = 3100;
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
// The throwaway Postgres server.ts starts.
export const E2E_POSTGRES = "postgresql://postgres:postgres@localhost:54329/zeqqat";
// Signed-in session for the test user, written by server.ts before the app starts.
export const STORAGE_STATE = join(__dirname, ".auth", "state.json");
// A second user who hasn't done Setup yet (tests/e2e/setup.spec.ts).
export const FRESH_STATE = join(__dirname, ".auth", "fresh.json");
// Two people who walk through Setup, and one who left it before it asked for
// a workspace name (tests/e2e/setup.spec.ts).
export const NEW_STATES = { computer: join(__dirname, ".auth", "new-computer.json"), phone: join(__dirname, ".auth", "new-phone.json") };
export const HALF_STATE = join(__dirname, ".auth", "half.json");
// Set up like the main one, for tests that connect apps (the main one has none).
export const APPS_STATE = join(__dirname, ".auth", "apps.json");
// Three apps connected, one of them not answering (tests/e2e/apps-list.spec.ts).
export const TIDY_STATE = join(__dirname, ".auth", "tidy.json");
// T3 Code connected, with a token the test uses as its agents (tests/e2e/harness.spec.ts).
export const HARNESS_STATE = join(__dirname, ".auth", "harness.json");
export const HARNESS_TOKEN = "e2e-t3-code-token";
// Eight workspaces, loops, laps and calls (tests/e2e/busy.ts).
export const BUSY_STATE = join(__dirname, ".auth", "busy.json");
// Two workspaces, one to delete (tests/e2e/deleted-workspace.spec.ts).
export const TWO_STATE = join(__dirname, ".auth", "two.json");
// One loop and an OpenRouter account that is a stand-in
// (tests/e2e/scheduled-seed.ts).
export const SCHEDULE_STATE = join(__dirname, ".auth", "schedule.json");
// The second install, zeqqat.com's edition with open sign-ups (tests/e2e/cloud-server.ts).
export const CLOUD_PORT = 3101;
export const CLOUD_BASE_URL = `http://localhost:${CLOUD_PORT}`;
export const INBOX_PORT = 4611;
