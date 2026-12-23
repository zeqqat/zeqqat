// Signing in again on a Google connection whose access was removed: the
// real database, executor and saving code, with Google's own addresses
// answered here (they are fixed in lib/oauth-apps.ts). The browser side is
// tests/e2e/sign-in-again.spec.ts.
//
//   pnpm exec tsx tests/e2e/sign-in-again-flow.ts

import { chmodSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const PG_PORT = 54351;
let failures = 0;
function check(label: string, ok: boolean, extra?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok ? `\n      ${typeof extra === "string" ? extra : JSON.stringify(extra)}` : ""}`);
  if (!ok) failures++;
}

// Google, as far as this needs it: tokens "<person>-<n>", good until revoked.
const good = new Set<string>();
const accountsOf: Record<string, string[]> = { ann: ["accounts/1", "accounts/2"], bob: ["accounts/9"] };
let down = false;
let onRefresh: (() => Promise<void>) | null = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (!url.hostname.endsWith("googleapis.com")) return realFetch(input, init);
  const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  if (url.hostname === "oauth2.googleapis.com") {
    await onRefresh?.();
    if (down) return json(503, { error: "backend_error" });
    const rt = new URLSearchParams(String(init?.body)).get("refresh_token") ?? "";
    if (!good.has(rt)) return json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    const at = `${rt}-r${Math.random().toString(36).slice(2, 6)}`;
    good.add(at);
    return json(200, { access_token: at, expires_in: 3600 });
  }
  const token = new Headers(init?.headers).get("authorization")?.replace("Bearer ", "") ?? "";
  if (!good.has(token)) return json(401, { error: { status: "UNAUTHENTICATED", message: "Invalid Credentials" } });
  return json(200, { accountSummaries: (accountsOf[token.split("-")[0]] ?? []).map((account) => ({ account })) });
};

async function main() {
  const parent = mkdtempSync(join(tmpdir(), "zeqqat-again-pg-"));
  chmodSync(parent, 0o777);
  const pg = new EmbeddedPostgres({ databaseDir: join(parent, "data"), port: PG_PORT, user: "postgres", password: "postgres", persistent: false, onLog: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("again");
  let closePool = async () => {};
  try {
    Object.assign(process.env, {
      DATABASE_URL: `postgresql://postgres:postgres@localhost:${PG_PORT}/again`,
      ZEQQAT_PUBLIC_URL: "https://zeqqat.example",
      ZEQQAT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      ZEQQAT_GOOGLE_APPS_CLIENT_ID: "zeqqat",
      ZEQQAT_GOOGLE_APPS_CLIENT_SECRET: "secret",
      ZEQQAT_TELEMETRY: "0",
      ZEQQAT_TEST_INSTALL: "1",
    });
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const { eq } = await import("drizzle-orm");
    const s = await import("../../db/schema");
    const { db } = await import("../../db");
    closePool = async () => {
      await (db as unknown as { $client: { end(): Promise<void> } }).$client.end().catch(() => {});
    };
    await migrate(db, { migrationsFolder: join(__dirname, "../../db/migrations") });
    const { newId } = await import("../../lib/id");
    const { syncOfficialCatalog } = await import("../../lib/official-catalog");
    const { encryptCredential, decryptCredential } = await import("../../lib/crypto");
    const { encodeOAuthCredential, decodeOAuthCredential, instanceSecret } = await import("../../lib/mcp-oauth");
    const { checkSignIn, saveSignInAgain, signInInstance, signInView } = await import("../../lib/sign-in-again");
    const { giveInstance } = await import("../../lib/instance-ops");
    const { primaryConnection } = await import("../../lib/connections");
    const { runEndpoint } = await import("../../lib/executor");

    const userId = newId();
    await db.insert(s.user).values({ id: userId, name: "Ann", email: "ann@example.com", emailVerified: true } as typeof s.user.$inferInsert);
    const orgId = newId();
    await db.insert(s.organization).values({ id: orgId, slug: "ann", displayName: "Ann", kind: "personal", ownerUserId: userId } as typeof s.organization.$inferInsert);
    await db.insert(s.membership).values({ id: newId(), organizationId: orgId, userId, role: "owner" } as typeof s.membership.$inferInsert);
    const wsId = newId();
    await db.insert(s.workspace).values({ id: wsId, organizationId: orgId, slug: "main", name: "main" });
    await syncOfficialCatalog();
    const ga = (await db.query.integration.findFirst({ where: eq(s.integration.slug, "google_analytics") }))!;

    const token = (name: string, over: object = {}) => {
      good.add(name);
      return { accessToken: name, refreshToken: name, expiresAt: Date.now() + 3600_000, tokenEndpoint: "https://oauth2.googleapis.com/token", clientId: "zeqqat", clientSecret: null, resource: "", provider: "google" as const, ...over };
    };
    const id = newId();
    // Connected before Zeqqat remembered accounts, and its token just ran out.
    await db.insert(s.instance).values({ id, organizationId: orgId, integrationId: ga.id, alias: "site", baseUrl: "https://analyticsdata.googleapis.com", credential: encryptCredential(encodeOAuthCredential(token("ann-1", { expiresAt: 1 }))), lastStatus: "ok", createdByUserId: userId });
    await giveInstance(db, wsId, id);
    const ws = { workspaceId: wsId, organizationId: orgId, organizationSlug: "ann", workspaceSlug: "main" } as Parameters<typeof primaryConnection>[0];
    await primaryConnection(ws, userId);
    const row = async () => (await db.query.instance.findFirst({ where: eq(s.instance.id, id) }))!;
    const cred = async () => decodeOAuthCredential(decryptCredential((await row()).credential))!;
    const grants = async () => JSON.stringify(await db.select().from(s.connectionGrant).where(eq(s.connectionGrant.instanceId, id)));
    const [conn] = await db.select().from(s.connection).where(eq(s.connection.workspaceId, wsId));
    const ctx = { organizationId: orgId, organizationSlug: "ann", organizationKind: "personal", workspaceId: wsId, oauthClientId: null, userId, connectionId: conn.id, callerRole: "admin", reason: "test", requestId: null, loopLapId: null } as unknown as Parameters<typeof runEndpoint>[0];
    const run = (c = ctx) => runEndpoint(c, { endpointName: "admin.accountSummaries.list", instanceAlias: "site", inputs: {}, kind: "read" });
    const before = { row: await row(), grants: await grants() };

    let r = await run();
    check("a working sign-in renews itself and runs", r.ok, r);
    check("and Zeqqat now knows its account", (await cred()).account?.join() === "accounts/1,accounts/2", await cred());

    // Access removed at Google, while the token still had an hour to go.
    good.clear();
    r = await run();
    const link = `https://zeqqat.example/ann/main/apps/${id}?tab=manage`;
    check("a removed sign-in: the agent is told who signs in again, and where", !r.ok && r.text.includes("the owner, @ann") && r.text.includes(link), r);
    check("and the instance says so", (await row()).lastStatus === "signed_out", await row());
    r = await run({ ...ctx, callerRole: "public" });
    check("a public MCP URL doesn't give out the page's address", !r.ok && !r.text.includes("/apps/"), r);

    // Google being down is not a sign-in that ended.
    await db.update(s.instance).set({ lastStatus: "ok", credential: encryptCredential(encodeOAuthCredential(token("ann-2", { expiresAt: 1, account: ["accounts/1"] }))) }).where(eq(s.instance.id, id));
    down = true;
    r = await run();
    check("Google down: try later, not sign in again", !r.ok && /Try again in a minute/.test(r.text) && !r.text.includes("Sign in again") && (await row()).lastStatus === "ok", r);
    down = false;
    good.clear();

    const inst = (await signInInstance(orgId, id))!;
    check("Check now sees it", (await checkSignIn(inst, (await row()).credential)) === "signed_out");
    check("another account's owner can't reach it", (await signInInstance(newId(), id)) === null);
    check("Manage shows Google, and no key", JSON.stringify(signInView((await row()).credential, "google_analytics", "Google Analytics")) === '{"with":"Google","takesKey":false}');

    const old = (await row()).credential.iv;
    check("a different Google account changes nothing", (await saveSignInAgain(inst, token("bob-1"), { anyAccount: false })) === "other" && (await row()).credential.iv === old);
    check("a token Google refuses changes nothing", (await saveSignInAgain(inst, { ...token("x"), accessToken: "nope" }, { anyAccount: false })) === "failed" && (await row()).credential.iv === old);

    check("the same account is saved", (await saveSignInAgain(inst, token("ann-3"), { anyAccount: false })) === "again");
    const now = await row();
    const same = (["id", "alias", "integrationId", "organizationId", "baseUrl", "createdByUserId"] as const).every((k) => now[k] === before.row[k]);
    check("on the same instance, with the same MCP URLs and rules", same && (await grants()) === before.grants && now.lastStatus === "ok", now);
    r = await run();
    check("and the agent's next call works", r.ok, r);

    check("the other account, when the person says so", (await saveSignInAgain(inst, token("bob-2"), { anyAccount: true })) === "again" && (await cred()).account?.join() === "accounts/9");

    // Someone signs in again while a renewal of the old sign-in is under way.
    for (const [label, ended] of [["succeeds", false], ["is refused", true]] as const) {
      await db.update(s.instance).set({ credential: encryptCredential(encodeOAuthCredential(token("ann-4", { expiresAt: 1, account: ["accounts/1"] }))) }).where(eq(s.instance.id, id));
      if (ended) good.clear();
      onRefresh = async () => {
        onRefresh = null;
        await saveSignInAgain(inst, token("ann-5"), { anyAccount: false });
      };
      await instanceSecret(await row()).catch(() => null);
      check(`a late renewal that ${label} never undoes the new sign-in`, (await cred()).refreshToken === "ann-5" && (await row()).lastStatus === "ok", await row());
    }
  } finally {
    await closePool();
    await pg.stop().catch(() => {});
  }
  console.log(failures ? `\n${failures} failed` : "\nall passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
