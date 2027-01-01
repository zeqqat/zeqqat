// Playwright's webServer. Starts a throwaway Postgres, migrates it, signs in
// a test user, then runs the app against it. Everything is created fresh
// per run, so the tests never touch a real database or real credentials.
//
// The app only has Google sign-in, so the test user and session are made
// directly through Better Auth's own adapter (which also runs the signup
// hook that makes the personal account), and the cookie is signed the same way
// Better Auth signs it.

import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { seedBusy } from "./busy";
import { APPS_STATE, BUSY_STATE, E2E_BASE_URL, E2E_PORT, E2E_POSTGRES, FRESH_STATE, HALF_STATE, HARNESS_STATE, HARNESS_TOKEN, NEW_STATES, SCHEDULE_STATE, STORAGE_STATE, TIDY_STATE, TWO_STATE } from "./constants";
import { seedScheduled } from "./scheduled-seed";

const PG_PORT = Number(new URL(E2E_POSTGRES).port);

async function main() {
  // Postgres refuses to run as root, and its own user must reach the folder.
  const dataDir = mkdtempSync(join(tmpdir(), "zeqqat-e2e-pg-"));
  chmodSync(dataDir, 0o777);
  const pg = new EmbeddedPostgres({
    databaseDir: join(dataDir, "data"),
    port: PG_PORT,
    user: "postgres",
    password: "postgres",
    persistent: false,
    onLog: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("zeqqat");

  // Registered before the app exists, so an interrupted run still stops Postgres.
  const running: { app?: ChildProcess } = {};
  const shutdown = async () => {
    running.app?.kill("SIGTERM");
    await pg.stop().catch(() => {});
    rmSync(dataDir, { recursive: true, force: true });
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  const env = {
    DATABASE_URL: E2E_POSTGRES,
    ZEQQAT_PUBLIC_URL: E2E_BASE_URL,
    BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
    ZEQQAT_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    ENABLED_AUTH_PROVIDERS: "google",
    GOOGLE_CLIENT_ID: "e2e",
    GOOGLE_CLIENT_SECRET: "e2e",
    // Test runs are not installs: never ping zeqqat.com from CI.
    ZEQQAT_TELEMETRY: "0",
    // Paying Zeqqat is on, with keys that open nothing and services that
    // aren't there: these tests only look at its pages. The money and the work
    // are tested in studio-flow.ts.
    ZEQQAT_PAID: "1",
    ZEQQAT_PAID_PROVIDER: "vercel",
    ZEQQAT_PAID_VERCEL_KEY: "e2e",
    ZEQQAT_PAID_VERCEL_URL: "http://127.0.0.1:9",
    ZEQQAT_PAID_MARGIN: "25",
    ZEQQAT_PAID_TOPUPS: "5,10",
    ZEQQAT_PAYSTACK_SECRET_KEY: "sk_test_e2e",
    ZEQQAT_PAYSTACK_URL: "http://127.0.0.1:9",
    ZEQQAT_PAYSTACK_CURRENCY: "KES",
    ZEQQAT_PAYSTACK_PER_DOLLAR: "130",
  };
  Object.assign(process.env, env);

  // Imported only now: these modules read the env above when they load.
  const { db } = await import("../../db");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
  await signInTestUser();

  // CI runs the production build the same way the Dockerfile does; locally
  // the dev server avoids a full build on every run.
  const [command, args] = process.env.CI ? standaloneServer() : ["pnpm", ["exec", "next", "dev", "-p", String(E2E_PORT)]];
  const app = spawn(command, args, {
    stdio: "inherit",
    env: { ...process.env, ...env, PORT: String(E2E_PORT), HOSTNAME: "localhost" },
  });
  running.app = app;
  app.on("exit", (code) => {
    void pg.stop().finally(() => process.exit(code ?? 1));
  });
}

// Needs `pnpm build` first. Copies static assets next to the standalone
// server, as the Dockerfile does.
function standaloneServer(): [string, string[]] {
  const root = join(__dirname, "../..");
  const standalone = join(root, ".next/standalone");
  cpSync(join(root, ".next/static"), join(standalone, ".next/static"), { recursive: true });
  cpSync(join(root, "public"), join(standalone, "public"), { recursive: true });
  return ["node", [join(standalone, "server.js")]];
}

async function signInTestUser() {
  const { db } = await import("../../db");
  const { organization, workspace } = await import("../../db/schema");
  const { newId } = await import("../../lib/id");
  const { eq } = await import("drizzle-orm");
  // The main test user has done Setup (one workspace, "production"); the
  // fresh one hasn't, so has no workspace at all.
  const setUp = async (userId: string) => {
    const [own] = await db.update(organization).set({ setupCompletedAt: new Date() }).where(eq(organization.ownerUserId, userId)).returning({ id: organization.id });
    const ws = newId();
    await db.insert(workspace).values({ id: ws, organizationId: own.id, slug: "production", name: "production", setupCompletedAt: new Date() });
    return { orgId: own.id, ws };
  };
  const main = await writeSession("E2E User", "e2e@example.com", STORAGE_STATE);
  const own = await setUp(main);
  await seedLoop(own.orgId, main, own.ws);
  await setUp(await writeSession("Apps User", "apps@example.com", APPS_STATE));
  await seedBusy(await writeSession("Busy User", "busy@example.com", BUSY_STATE));
  await writeSession("Fresh User", "fresh@example.com", FRESH_STATE);
  await writeSession("New Computer", "new-computer@example.com", NEW_STATES.computer);
  await writeSession("New Phone", "new-phone@example.com", NEW_STATES.phone);
  await seedHalf(await writeSession("Half User", "half@example.com", HALF_STATE));
  const tidy = await writeSession("Tidy User", "tidy@example.com", TIDY_STATE);
  await seedThreeApps(tidy, await setUp(tidy));
  const two = await writeSession("Two User", "two@example.com", TWO_STATE);
  await seedSecondWorkspace(two, await setUp(two));
  const harness = await writeSession("Harness User", "harness@example.com", HARNESS_STATE);
  await seedHarness(harness, await setUp(harness));
  const planner = await writeSession("Plan User", "plan@example.com", SCHEDULE_STATE);
  await seedScheduled(planner, await setUp(planner));
}

// T3 Code signed in to an MCP URL that reaches one app, for
// tests/e2e/harness.spec.ts.
async function seedHarness(userId: string, { orgId, ws }: { orgId: string; ws: string }) {
  const { db } = await import("../../db");
  const { instance, integration, oauthClient, oauthGrant, oauthToken, workspaceInstance } = await import("../../db/schema");
  const { addInstanceToPrimaryConnection, primaryConnection } = await import("../../lib/connections");
  const { encryptCredential } = await import("../../lib/crypto");
  const { newId } = await import("../../lib/id");
  const { sha256Hex } = await import("../../lib/oauth-crypto");
  const { and, eq } = await import("drizzle-orm");
  const conn = await primaryConnection({ organizationId: orgId, workspaceId: ws, workspaceSlug: "production" }, userId);
  const [app] = await db.select({ id: integration.id }).from(integration).where(and(eq(integration.slug, "coolify"), eq(integration.official, true)));
  const instanceId = newId();
  await db.insert(instance).values({ id: instanceId, organizationId: orgId, integrationId: app.id, alias: "demo", baseUrl: "https://coolify.invalid", credential: encryptCredential("k"), lastStatus: "ok", createdByUserId: userId });
  await db.insert(workspaceInstance).values({ workspaceId: ws, instanceId });
  await addInstanceToPrimaryConnection(ws, instanceId);
  const oauthClientId = newId();
  await db.insert(oauthClient).values({ id: oauthClientId, clientId: "zq_t3_e2e", clientName: "T3 Code", redirectUris: ["http://127.0.0.1:56683/callback"] });
  const grantId = newId();
  await db.insert(oauthGrant).values({ id: grantId, oauthClientId, userId, organizationId: orgId, workspaceId: ws, connectionId: conn.id, scope: "mcp" });
  const expiresAt = new Date(Date.now() + 86_400_000);
  await db.insert(oauthToken).values([
    { id: newId(), grantId, kind: "refresh", tokenHash: "harness-test", expiresAt },
    { id: newId(), grantId, kind: "access", tokenHash: sha256Hex(HARNESS_TOKEN), expiresAt },
  ]);
}

// A second workspace, Marketing, with a call through its own MCP URL, next to
// one in production, for tests/e2e/deleted-workspace.spec.ts.
async function seedSecondWorkspace(userId: string, { orgId, ws }: { orgId: string; ws: string }) {
  const { db } = await import("../../db");
  const { agentRequest, callLog, connection, workspace } = await import("../../db/schema");
  const { newId } = await import("../../lib/id");
  const marketing = newId();
  await db.insert(workspace).values({ id: marketing, organizationId: orgId, slug: "marketing", name: "Marketing", setupCompletedAt: new Date() });
  const url = newId();
  await db.insert(connection).values({ id: url, organizationId: orgId, workspaceId: marketing, name: "campaigns", shortId: "mk01" });
  for (const [workspaceId, connectionId, reason] of [[ws, null, "Restart My App"], [marketing, url, "Count last week's visitors"]] as const) {
    const at = new Date(Date.now() - 3_600_000);
    const requestId = newId();
    await db.insert(agentRequest).values({ id: requestId, userId, reason, startedAt: at, lastCallAt: at });
    await db.insert(callLog).values({ id: newId(), organizationId: orgId, workspaceId, userId, connectionId, requestId, toolName: "@zeqqat/demo.http.run", outcome: "ok", httpStatus: 200, durationMs: 90, responseBody: { visitors: 42 }, createdAt: at });
  }
}

// Three apps, the one whose server is gone with a call in the log, for
// tests/e2e/apps-list.spec.ts.
async function seedThreeApps(userId: string, { orgId, ws }: { orgId: string; ws: string }) {
  const { db } = await import("../../db");
  const { agentRequest, callLog, instance, integration, workspaceInstance } = await import("../../db/schema");
  const { encryptCredential } = await import("../../lib/crypto");
  const { newId } = await import("../../lib/id");
  const { and, eq } = await import("drizzle-orm");
  const connectedAt = new Date(Date.UTC(2026, 10, 2, 9));
  for (const [slug, lastStatus] of [["dokploy", "unreachable"], ["coolify", "ok"], ["monid", "ok"]]) {
    const [app] = await db.select({ id: integration.id }).from(integration).where(and(eq(integration.slug, slug), eq(integration.official, true)));
    const id = newId();
    await db.insert(instance).values({ id, organizationId: orgId, integrationId: app.id, alias: `my-${slug}`, baseUrl: `https://${slug}.invalid`, credential: encryptCredential("k"), lastStatus, lastValidatedAt: new Date(), createdByUserId: userId, createdAt: connectedAt });
    // The team behind the token, as Coolify said (lib/instance-account.ts).
    const named = (accountName: string, alias: string) => ({ id: newId(), organizationId: orgId, integrationId: app.id, alias, baseUrl: `https://${slug}.invalid`, credential: encryptCredential(alias), lastStatus, accountName, accountAt: new Date(), createdByUserId: userId, createdAt: connectedAt });
    if (slug === "coolify") {
      await db.update(instance).set({ accountName: "Ann's team", accountAt: new Date() }).where(eq(instance.id, id));
      await db.insert(instance).values(named("Shop team", "shop"));
    }
    // More accounts than the list shows at first.
    if (slug === "monid") await db.insert(instance).values(Array.from({ length: 8 }, (_, i) => named(`workspace-${i + 1}`, `m${i + 1}`)));
    const its = await db.select({ id: instance.id }).from(instance).where(and(eq(instance.organizationId, orgId), eq(instance.integrationId, app.id)));
    await db.insert(workspaceInstance).values(its.map((i) => ({ workspaceId: ws, instanceId: i.id })));
    if (slug !== "dokploy") continue;
    const at = new Date(Date.UTC(2026, 10, 9, 9));
    const requestId = newId();
    await db.insert(agentRequest).values({ id: requestId, userId, reason: "Redeploy My App", startedAt: at, lastCallAt: at });
    await db.insert(callLog).values({ id: newId(), organizationId: orgId, workspaceId: ws, userId, requestId, toolName: "@zeqqat/dokploy.http.application_redeploy", instanceId: id, instanceAlias: "my-dokploy", outcome: "ok", httpStatus: 200, durationMs: 90, createdAt: at });
  }
}

// Setup used to connect a Dokploy, then ask for a workspace name. Someone who
// stopped there has an app and no workspace.
async function seedHalf(userId: string) {
  const { db } = await import("../../db");
  const { instance, integration, organization } = await import("../../db/schema");
  const { syncOfficialCatalog } = await import("../../lib/official-catalog");
  const { encryptCredential } = await import("../../lib/crypto");
  const { newId } = await import("../../lib/id");
  const { and, eq } = await import("drizzle-orm");
  await syncOfficialCatalog();
  const [own] = await db.select({ id: organization.id }).from(organization).where(eq(organization.ownerUserId, userId));
  const [app] = await db.select({ id: integration.id }).from(integration).where(and(eq(integration.slug, "dokploy"), eq(integration.official, true)));
  await db.insert(instance).values({ id: newId(), organizationId: own.id, integrationId: app.id, alias: "my-dokploy", baseUrl: "https://dokploy.example.com", credential: encryptCredential("k"), lastStatus: "ok", createdByUserId: userId });
}

// A loop with a few laps behind it, for tests/e2e/loops.spec.ts.
async function seedLoop(organizationId: string, userId: string, workspaceId: string) {
  const { db } = await import("../../db");
  const { apiEndpoint, callLog, loop, loopLap, loopLesson } = await import("../../db/schema");
  const { newId } = await import("../../lib/id");
  const { createLoop, saveVersion } = await import("../../lib/loops/store");
  const { parseDefinition } = await import("../../lib/loops/definition");
  const { eq } = await import("drizzle-orm");
  const definition = (outputs: object) => {
    const r = parseDefinition(
      {
        trigger: { type: "interval", every: "Every Monday 9:00" },
        runsNote: "Google clicks take days to change; daily would judge pages too early.",
        vars: { site: { value: "https://demo.example", about: "Your site in Search Console" } },
        steps: [
          { id: "find", title: "Find weak pages", type: "workflow", about: "Reads the pages Google shows but nobody clicks.", steps: [{ id: "pages", calls: "search_console.searchanalytics.query", inputs: { siteUrl: "{{vars.site}}", startDate: "{{daysAgo 28}}", endDate: "{{today}}" }, outputs }] },
          { id: "rewrite", title: "Rewrite titles", type: "ai", about: "Your AI picks pages and writes new titles.", instructions: "Pick up to 5 pages. Write a title for each that says what the reader gets." },
          { id: "ask", title: "Human check", type: "check", rule: "more than 5 pages would change" },
          { id: "ship", title: "Ship", type: "workflow", about: "Commits the titles and deploys.", steps: [{ id: "deploy", calls: "dokploy.application.deploy", inputs: { applicationId: "demo" } }] },
        ],
        kpi: { name: "Clicks from Google, last 28 days", unit: "clicks", aim: "up", read: { calls: "search_console.searchanalytics.query", inputs: { siteUrl: "{{vars.site}}" }, value: "rows.*.clicks" } },
        apps: ["github", "umami", "google_analytics", "openseo"],
      },
      "growth",
    );
    if (!r.ok) throw new Error(r.errors.join("\n"));
    return r.def;
  };
  const base = { userId, name: "Weekly SEO loop", description: "Find pages Google shows but nobody clicks, rewrite their titles, ship them.", kind: "growth" as const };
  const row = await createLoop({ ...base, organizationId, workspaceId, definition: definition({ rows: "rows" }), whatChanged: "First version: find weak pages, rewrite titles, ship.", why: "Started the loop." });
  const laps = [
    { n: 1, kpi: "998", agent: "claude.ai", status: "done", summary: "Rewrote the titles of 3 pages and shipped them." },
    { n: 2, kpi: "1107", agent: "chatgpt.com", status: "done", summary: "Rewrote 4 titles, adding prices as the lessons suggested." },
    { n: 3, kpi: "1064", agent: "claude.ai", status: "stopped", summary: "Wrote 3 titles but could not ship them: this MCP URL isn't allowed to deploy." },
  ];
  // An app with one tool that saves, and lap 2's save in the log.
  const { importSpec } = await import("../../lib/catalog-import");
  const { mcpToolsToOpenApi } = await import("../../lib/mcp-proxy");
  const tool = { name: "save_report", description: "Save a report.", inputSchema: { type: "object", properties: { title: { type: "string" } } } };
  const app = await db.transaction((tx) =>
    importSpec(tx, { organizationId, orgSlug: "e2e_user", integrationSlug: "reports", integrationName: "Demo Reports", official: false, rawSpec: JSON.stringify(mcpToolsToOpenApi([tool], { title: "Demo Reports", version: "1", mcpPath: "/mcp" })), sourceUrl: "https://reports.example/mcp", release: "1", kinds: { save_report: "edit" }, nameFrom: "operationId" }),
  );
  const [save] = await db.select().from(apiEndpoint).where(eq(apiEndpoint.integrationId, app.integrationId));
  for (const l of laps) {
    const at = new Date(Date.UTC(2026, 10, 23 + l.n * 7, 9, 4));
    const lapId = newId();
    await db.insert(loopLap).values({ id: lapId, loopId: row.id, number: l.n, version: 1, workspaceId, userId, agent: l.agent, model: "Test AI", status: l.status, summary: l.summary, kpiValue: l.kpi, kpiSource: "zeqqat", startedAt: at, finishedAt: at });
    if (l.n === 2) {
      await db.insert(callLog).values({ id: newId(), organizationId, workspaceId, userId, loopLapId: lapId, toolName: "@e2e_user/reports.http.save_report", apiEndpointId: save.id, instanceAlias: "demo", outcome: "ok", httpStatus: 200, durationMs: 120, requestArgs: { title: "Top pages this week", html: "<html></html>", password: "hunter2-hunter2" }, responseBody: { reportId: "report_1" }, createdAt: at });
    }
  }
  await db.insert(loopLesson).values({ id: newId(), loopId: row.id, lapNumber: 2, title: "Titles with a price in them get more clicks", note: "The 4 pages whose new titles named a price gained about a third more clicks than pages without one. Next lap, add the price to the title wherever the page shows one, then check two laps later whether it still holds.", agent: "claude.ai", model: "Test AI" });
  await saveVersion(row.id, { ...base, definition: definition({ rows: "rows", count: "rows.length" }), whatChanged: "Find weak pages now counts them too.", why: "Lap 2 had to count by hand.", model: "Claude", afterLap: 2 });
  await db.update(loop).set({ lapCount: 3, lastLapAt: new Date() }).where(eq(loop.id, row.id));
}

async function writeSession(name: string, email: string, file: string) {
  const { auth } = await import("../../lib/auth");
  const { makeSignature } = await import("better-auth/crypto");
  const ctx = await auth.$context;

  const user = await ctx.internalAdapter.createUser({ name, email, emailVerified: true }, { method: "admin" });
  const session = await ctx.internalAdapter.createSession(user.id);
  const signature = await makeSignature(session.token, ctx.secret);

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    JSON.stringify({
      cookies: [
        {
          name: ctx.authCookies.sessionToken.name,
          value: encodeURIComponent(`${session.token}.${signature}`),
          domain: "localhost",
          path: "/",
          expires: Math.floor(session.expiresAt.getTime() / 1000),
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ],
      origins: [],
    }),
  );
  return user.id;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
